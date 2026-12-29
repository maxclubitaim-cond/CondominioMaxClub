-- ==================================================
-- FASE 21: Aviso de encomenda por e-mail
-- ==================================================
-- Rodar depois da fase 20 e ANTES de publicar a tela.
--
-- Cada unidade pode ter vários e-mails. O morador cadastra os dele no portal.
-- Encomenda nova, da portaria ou de um vizinho, põe um aviso na fila para cada e-mail
-- da unidade. Quem envia é api/avisar-encomendas.js, que se identifica com um segredo;
-- o banco guarda só o hash dele.
--
-- Depois de rodar este arquivo, gere o segredo em uma consulta separada:
--     SELECT public.avisos_email_gerar_segredo();
-- Ele aparece uma única vez. Rodar de novo cria outro e cancela o anterior.
--
-- Pode rodar este arquivo de novo sem problema: não apaga e-mails nem o segredo.

BEGIN;

-- 0. Travas
DO $$
BEGIN
    IF to_regprocedure('public.morador_da_sessao(uuid)') IS NULL
       OR to_regprocedure('public.morador_registrar_encomenda(uuid, text, boolean, text, text)') IS NULL THEN
        RAISE EXCEPTION 'Rode antes o arquivo fase20_encomendas_vizinhos.sql. Nada foi alterado.';
    END IF;
END;
$$;

-- 1. Tabelas. Sem nenhuma permissão para o app: só as funções abaixo acessam.
CREATE TABLE IF NOT EXISTS public.moradores_emails (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    unidade_chave TEXT NOT NULL CHECK (unidade_chave <> ''),
    email TEXT NOT NULL CHECK (
        length(email) <= 254 AND email ~ '^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)+$'),
    criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (unidade_chave, email)
);

CREATE TABLE IF NOT EXISTS public.encomendas_avisos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    encomenda_id UUID NOT NULL REFERENCES public.encomendas(id) ON DELETE CASCADE,
    -- Apagar o e-mail do cadastro também tira da fila o que ainda não saiu
    email_id UUID NOT NULL REFERENCES public.moradores_emails(id) ON DELETE CASCADE,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    proxima_tentativa TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    tentativas INTEGER NOT NULL DEFAULT 0,
    enviado_em TIMESTAMPTZ, -- vazio = pendente
    ultimo_erro TEXT,
    UNIQUE (encomenda_id, email_id)
);
CREATE INDEX IF NOT EXISTS encomendas_avisos_pendentes
    ON public.encomendas_avisos (proxima_tentativa) WHERE enviado_em IS NULL;

CREATE TABLE IF NOT EXISTS public.avisos_email_config (
    id BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (id),
    segredo_hash TEXT
);
INSERT INTO public.avisos_email_config DEFAULT VALUES ON CONFLICT DO NOTHING;

ALTER TABLE public.moradores_emails ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.encomendas_avisos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.avisos_email_config ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.moradores_emails, public.encomendas_avisos, public.avisos_email_config
FROM PUBLIC, anon, authenticated;

-- 2. Portal do morador: ver, incluir e excluir os e-mails da própria unidade
CREATE OR REPLACE FUNCTION public.morador_emails_listar(p_token UUID)
RETURNS TABLE (id UUID, email TEXT) AS $$
DECLARE
    v_chave TEXT := public.conferencia_unidade(public.morador_da_sessao(p_token));
BEGIN
    RETURN QUERY
    SELECT m.id, m.email FROM public.moradores_emails m
    WHERE m.unidade_chave = v_chave ORDER BY m.criado_em, m.email;
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '';

CREATE OR REPLACE FUNCTION public.morador_email_incluir(p_token UUID, p_email TEXT)
RETURNS VOID AS $$
DECLARE
    v_chave TEXT := public.conferencia_unidade(public.morador_da_sessao(p_token));
    v_email TEXT := lower(trim(COALESCE(p_email, '')));
BEGIN
    IF length(v_email) > 254 OR v_email !~ '^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)+$' THEN
        RAISE EXCEPTION 'Esse e-mail não é válido. Confira se está completo.' USING ERRCODE = 'P0001';
    END IF;
    PERFORM pg_advisory_xact_lock(2101, hashtext(v_chave));
    IF EXISTS (SELECT 1 FROM public.moradores_emails m WHERE m.unidade_chave = v_chave AND m.email = v_email) THEN
        RAISE EXCEPTION 'Esse e-mail já está cadastrado.' USING ERRCODE = 'P0001';
    END IF;
    -- Só para evitar abuso; nenhuma família deve chegar perto disso
    IF (SELECT count(*) FROM public.moradores_emails m WHERE m.unidade_chave = v_chave) >= 20 THEN
        RAISE EXCEPTION 'A unidade já tem 20 e-mails. Exclua um para incluir outro.' USING ERRCODE = 'P0001';
    END IF;
    INSERT INTO public.moradores_emails (unidade_chave, email) VALUES (v_chave, v_email);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

CREATE OR REPLACE FUNCTION public.morador_email_excluir(p_token UUID, p_id UUID)
RETURNS VOID AS $$
DECLARE
    v_chave TEXT := public.conferencia_unidade(public.morador_da_sessao(p_token));
BEGIN
    DELETE FROM public.moradores_emails m WHERE m.id = p_id AND m.unidade_chave = v_chave;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

-- 3. Encomenda nova entra na fila. Um erro aqui nunca impede o registro da encomenda.
CREATE OR REPLACE FUNCTION public.encomendas_avisos_enfileirar() RETURNS TRIGGER AS $$
BEGIN
    INSERT INTO public.encomendas_avisos (encomenda_id, email_id)
    SELECT NEW.id, m.id FROM public.moradores_emails m
    WHERE m.unidade_chave = public.conferencia_unidade(NEW.unidade);
    RETURN NULL;
EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'Aviso por e-mail não entrou na fila: %', SQLERRM;
    RETURN NULL;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

DROP TRIGGER IF EXISTS encomendas_avisos_enfileirar ON public.encomendas;
CREATE TRIGGER encomendas_avisos_enfileirar
AFTER INSERT ON public.encomendas
FOR EACH ROW EXECUTE FUNCTION public.encomendas_avisos_enfileirar();

-- 4. Segredo de quem envia. Só dá para gerar pelo SQL Editor.
CREATE OR REPLACE FUNCTION public.avisos_email_gerar_segredo() RETURNS TEXT AS $$
DECLARE
    s TEXT := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
BEGIN
    UPDATE public.avisos_email_config
    SET segredo_hash = encode(sha256(convert_to(s, 'UTF8')), 'hex') WHERE id;
    RETURN s;
END;
$$ LANGUAGE plpgsql SET search_path = '';

CREATE OR REPLACE FUNCTION public.avisos_email_conferir_segredo(p_segredo TEXT) RETURNS VOID AS $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM public.avisos_email_config
                   WHERE segredo_hash = encode(sha256(convert_to(p_segredo, 'UTF8')), 'hex')) THEN
        RAISE EXCEPTION 'Segredo dos avisos inválido' USING ERRCODE = '28000';
    END IF;
END;
$$ LANGUAGE plpgsql SET search_path = '';

-- 5. Envio: pega até 20 avisos. Cada um fica reservado por 10 minutos; se o envio cair
-- no meio, volta à fila. Desiste depois de 5 tentativas ou de 2 dias, e não avisa
-- encomenda já retirada.
CREATE OR REPLACE FUNCTION public.avisos_email_pegar(p_segredo TEXT)
RETURNS TABLE (id UUID, email TEXT, unidade TEXT, descricao TEXT, data TEXT, hora TEXT,
               recebida_por_unidade TEXT, observacao TEXT, tem_foto BOOLEAN) AS $$
BEGIN
    PERFORM public.avisos_email_conferir_segredo(p_segredo);
    RETURN QUERY
    WITH lote AS (
        SELECT f.id FROM public.encomendas_avisos f
        JOIN public.encomendas e ON e.id = f.encomenda_id AND e.status = 'PENDENTE'
        WHERE f.enviado_em IS NULL AND f.tentativas < 5
          AND f.proxima_tentativa <= NOW() AND f.criado_em > NOW() - INTERVAL '2 days'
        ORDER BY f.criado_em
        LIMIT 20
        FOR UPDATE OF f SKIP LOCKED
    ), reservados AS (
        UPDATE public.encomendas_avisos f
        SET tentativas = f.tentativas + 1, proxima_tentativa = NOW() + INTERVAL '10 minutes'
        FROM lote WHERE f.id = lote.id
        RETURNING f.id, f.encomenda_id, f.email_id
    )
    SELECT r.id, m.email, e.unidade, e.descricao,
           to_char(e.data_recebimento AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY'),
           to_char(e.data_recebimento AT TIME ZONE 'America/Sao_Paulo', 'HH24:MI'),
           v.recebida_por_unidade, v.observacao, COALESCE(v.tem_foto, FALSE)
    FROM reservados r
    JOIN public.encomendas e ON e.id = r.encomenda_id
    JOIN public.moradores_emails m ON m.id = r.email_id
    LEFT JOIN public.encomendas_vizinhos v ON v.encomenda_id = r.encomenda_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

-- 6. Envio: informa o resultado. Sem p_erro = enviado.
CREATE OR REPLACE FUNCTION public.avisos_email_concluir(p_segredo TEXT, p_id UUID, p_erro TEXT DEFAULT NULL)
RETURNS VOID AS $$
BEGIN
    PERFORM public.avisos_email_conferir_segredo(p_segredo);
    UPDATE public.encomendas_avisos
    SET enviado_em = CASE WHEN p_erro IS NULL THEN NOW() END, ultimo_erro = left(p_erro, 300)
    WHERE id = p_id AND enviado_em IS NULL;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

-- 7. Quem pode chamar cada função
REVOKE EXECUTE ON FUNCTION
    public.morador_emails_listar(UUID),
    public.morador_email_incluir(UUID, TEXT),
    public.morador_email_excluir(UUID, UUID),
    public.encomendas_avisos_enfileirar(),
    public.avisos_email_gerar_segredo(),
    public.avisos_email_conferir_segredo(TEXT),
    public.avisos_email_pegar(TEXT),
    public.avisos_email_concluir(TEXT, UUID, TEXT)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
    public.morador_emails_listar(UUID),
    public.morador_email_incluir(UUID, TEXT),
    public.morador_email_excluir(UUID, UUID)
TO anon, authenticated;

-- O envio entra como "anon"; quem protege estas duas é o segredo.
GRANT EXECUTE ON FUNCTION
    public.avisos_email_pegar(TEXT),
    public.avisos_email_concluir(TEXT, UUID, TEXT)
TO anon;

NOTIFY pgrst, 'reload schema';

COMMIT;

-- Conferência: deve aparecer "pronto"
SELECT CASE WHEN to_regprocedure('public.avisos_email_pegar(text)') IS NOT NULL
            THEN 'pronto' ELSE 'faltou algo' END AS situacao;
