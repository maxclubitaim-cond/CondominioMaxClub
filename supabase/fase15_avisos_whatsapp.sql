-- ==================================================
-- FASE 15: Avisos de advertência por WhatsApp
-- ==================================================
-- Ao registrar uma advertência, o banco coloca um aviso na fila. O bot do
-- Raspberry busca os avisos pendentes, envia e marca como enviado.
--
-- O bot não lê nenhuma tabela: ele só chama duas funções, com um token próprio.
-- O banco guarda apenas o hash do token.
--
-- Depois de rodar este arquivo, gere o token do bot em uma consulta separada:
--     SELECT public.whatsapp_gerar_token();
-- O token aparece uma única vez. Rodar de novo cria outro e cancela o anterior.

BEGIN;

-- 0. Travas
DO $$
BEGIN
    IF to_regclass('public.advertencias') IS NULL
       OR to_regprocedure('public.perfil_atual()') IS NULL THEN
        RAISE EXCEPTION 'Falta o módulo de advertências (fase 14). Nada foi alterado.';
    END IF;
    IF to_regclass('public.whatsapp_config') IS NOT NULL
       OR to_regclass('public.whatsapp_avisos') IS NOT NULL THEN
        RAISE EXCEPTION 'Os avisos por WhatsApp já existem neste banco. Nada foi alterado.';
    END IF;
END;
$$;

-- 1. Número que recebe os avisos (uma única linha)
CREATE TABLE public.whatsapp_config (
    id BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (id),
    numero TEXT CHECK (numero ~ '^[1-9][0-9]{9,14}$'), -- só dígitos, com DDI
    ativo BOOLEAN NOT NULL DEFAULT FALSE,
    atualizado_por UUID,
    atualizado_em TIMESTAMPTZ,
    CONSTRAINT whatsapp_config_ativo_ok CHECK (NOT ativo OR numero IS NOT NULL)
);
INSERT INTO public.whatsapp_config DEFAULT VALUES;

-- 2. Acesso do bot (uma única linha)
CREATE TABLE public.whatsapp_bot (
    id BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (id),
    token_hash TEXT,
    ultimo_contato TIMESTAMPTZ
);
INSERT INTO public.whatsapp_bot DEFAULT VALUES;

-- 3. Fila. O texto não é copiado: vem da advertência na hora do envio.
-- Excluir a advertência também tira o aviso da fila.
CREATE TABLE public.whatsapp_avisos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    advertencia_id UUID NOT NULL UNIQUE REFERENCES public.advertencias(id) ON DELETE CASCADE,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    proxima_tentativa TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    tentativas INTEGER NOT NULL DEFAULT 0,
    enviado_em TIMESTAMPTZ, -- vazio = pendente
    ultimo_erro TEXT
);
CREATE INDEX whatsapp_avisos_pendentes
ON public.whatsapp_avisos (proxima_tentativa) WHERE enviado_em IS NULL;

-- 4. Permissões. O Supabase libera tabelas novas por padrão; aqui tudo é
-- retirado e só o necessário volta.
ALTER TABLE public.whatsapp_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.whatsapp_bot ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.whatsapp_avisos ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.whatsapp_config, public.whatsapp_bot, public.whatsapp_avisos
FROM PUBLIC, anon, authenticated;

GRANT SELECT ON public.whatsapp_config, public.whatsapp_avisos TO authenticated;
GRANT UPDATE (numero, ativo) ON public.whatsapp_config TO authenticated;
GRANT SELECT (id, ultimo_contato) ON public.whatsapp_bot TO authenticated; -- nunca o hash

CREATE POLICY whatsapp_config_select
ON public.whatsapp_config FOR SELECT TO authenticated
USING (public.perfil_atual() IN ('GESTOR', 'ADM'));

CREATE POLICY whatsapp_config_update
ON public.whatsapp_config FOR UPDATE TO authenticated
USING (public.perfil_atual() IN ('GESTOR', 'ADM'))
WITH CHECK (public.perfil_atual() IN ('GESTOR', 'ADM'));

CREATE POLICY whatsapp_bot_select
ON public.whatsapp_bot FOR SELECT TO authenticated
USING (public.perfil_atual() IN ('GESTOR', 'ADM'));

CREATE POLICY whatsapp_avisos_select
ON public.whatsapp_avisos FOR SELECT TO authenticated
USING (public.perfil_atual() IN ('GESTOR', 'ADM'));

-- 5. Registra quem mudou o número
CREATE FUNCTION public.whatsapp_config_autoria() RETURNS TRIGGER AS $$
BEGIN
    NEW.atualizado_por := auth.uid();
    NEW.atualizado_em := NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = '';

CREATE TRIGGER whatsapp_config_autoria
BEFORE UPDATE ON public.whatsapp_config
FOR EACH ROW EXECUTE FUNCTION public.whatsapp_config_autoria();

-- 6. Advertência nova entra na fila, se o aviso estiver ligado.
-- Um erro aqui nunca impede o registro da advertência.
CREATE FUNCTION public.whatsapp_enfileirar() RETURNS TRIGGER AS $$
BEGIN
    INSERT INTO public.whatsapp_avisos (advertencia_id)
    SELECT NEW.id FROM public.whatsapp_config c WHERE c.ativo;
    RETURN NULL;
EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'Aviso de WhatsApp não entrou na fila: %', SQLERRM;
    RETURN NULL;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

CREATE TRIGGER whatsapp_enfileirar
AFTER INSERT ON public.advertencias
FOR EACH ROW EXECUTE FUNCTION public.whatsapp_enfileirar();

-- 7. Token do bot
CREATE FUNCTION public.whatsapp_gerar_token() RETURNS TEXT AS $$
DECLARE
    t TEXT := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
BEGIN
    UPDATE public.whatsapp_bot
    SET token_hash = encode(sha256(convert_to(t, 'UTF8')), 'hex')
    WHERE id;
    RETURN t;
END;
$$ LANGUAGE plpgsql SET search_path = '';

CREATE FUNCTION public.whatsapp_conferir_token(p_token TEXT) RETURNS VOID AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM public.whatsapp_bot
        WHERE token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex')
    ) THEN
        RAISE EXCEPTION 'Token do bot inválido' USING ERRCODE = '28000';
    END IF;
END;
$$ LANGUAGE plpgsql SET search_path = '';

-- 8. Bot: pega até 5 avisos pendentes.
-- Cada aviso fica reservado por 5 minutos. Se o bot cair no meio, ele volta à fila.
CREATE FUNCTION public.whatsapp_pegar_avisos(p_token TEXT)
RETURNS TABLE (id UUID, numero TEXT, data TEXT, hora TEXT, infracao TEXT) AS $$
BEGIN
    PERFORM public.whatsapp_conferir_token(p_token);

    UPDATE public.whatsapp_bot b SET ultimo_contato = NOW() WHERE b.id;

    RETURN QUERY
    WITH lote AS (
        SELECT f.id
        FROM public.whatsapp_avisos f
        WHERE f.enviado_em IS NULL
          AND f.proxima_tentativa <= NOW()
          AND EXISTS (SELECT 1 FROM public.whatsapp_config c WHERE c.ativo)
        ORDER BY f.criado_em
        LIMIT 5
        FOR UPDATE SKIP LOCKED
    ), reservados AS (
        UPDATE public.whatsapp_avisos f
        SET tentativas = f.tentativas + 1,
            proxima_tentativa = NOW() + INTERVAL '5 minutes'
        FROM lote
        WHERE f.id = lote.id
        RETURNING f.id, f.advertencia_id, f.criado_em
    )
    SELECT r.id, c.numero,
           to_char(a.data_infracao, 'DD/MM/YYYY'),
           to_char(a.hora_infracao, 'HH24:MI'),
           a.infracao
    FROM reservados r
    JOIN public.advertencias a ON a.id = r.advertencia_id
    CROSS JOIN public.whatsapp_config c
    ORDER BY r.criado_em;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

-- 9. Bot: informa o resultado. Sem p_erro = enviado.
-- Com erro, tenta de novo em 1, 2, 3... até no máximo 15 minutos.
CREATE FUNCTION public.whatsapp_concluir_aviso(p_token TEXT, p_id UUID, p_erro TEXT DEFAULT NULL)
RETURNS VOID AS $$
BEGIN
    PERFORM public.whatsapp_conferir_token(p_token);

    IF p_erro IS NULL THEN
        UPDATE public.whatsapp_avisos
        SET enviado_em = NOW(), ultimo_erro = NULL
        WHERE id = p_id AND enviado_em IS NULL;
    ELSE
        UPDATE public.whatsapp_avisos
        SET ultimo_erro = left(p_erro, 300),
            proxima_tentativa = NOW() + LEAST(tentativas, 15) * INTERVAL '1 minute'
        WHERE id = p_id AND enviado_em IS NULL;
    END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

-- 10. Quem pode chamar cada função
REVOKE EXECUTE ON FUNCTION
    public.whatsapp_config_autoria(),
    public.whatsapp_enfileirar(),
    public.whatsapp_gerar_token(),
    public.whatsapp_conferir_token(TEXT),
    public.whatsapp_pegar_avisos(TEXT),
    public.whatsapp_concluir_aviso(TEXT, UUID, TEXT)
FROM PUBLIC, anon, authenticated;

-- O bot entra como "anon"; quem protege estas duas é o token.
GRANT EXECUTE ON FUNCTION
    public.whatsapp_pegar_avisos(TEXT),
    public.whatsapp_concluir_aviso(TEXT, UUID, TEXT)
TO anon;

NOTIFY pgrst, 'reload schema';

COMMIT;
