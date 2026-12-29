-- ==================================================
-- FASE 20: Encomenda recebida por um vizinho
-- ==================================================
-- Rodar depois da fase 19 e ANTES de publicar a tela.
--
-- O morador registra no portal a encomenda que recebeu para outra unidade, com foto
-- opcional. Ela entra em encomendas, como as da portaria, e aparece para a unidade de
-- destino e para a equipe. Aqui ficam a mais só quem recebeu, onde o pacote está e a foto.
--
-- Pode rodar de novo sem problema: não apaga nenhum registro.

BEGIN;

-- 0. Travas
DO $$
BEGIN
    IF to_regprocedure('public.cadastro_unidade_existe(text)') IS NULL
       OR to_regprocedure('public.perfil_atual()') IS NULL THEN
        RAISE EXCEPTION 'Rode antes o arquivo fase19_cadastro_unico_moradores.sql. Nada foi alterado.';
    END IF;
    IF to_regclass('public.moradores_sessoes') IS NULL OR to_regclass('public.encomendas') IS NULL THEN
        RAISE EXCEPTION 'As tabelas do portal do morador são diferentes das esperadas. Nada foi alterado.';
    END IF;
END;
$$;

-- 1. Tabela. A foto fica no próprio banco, já reduzida pela tela, para não ser pública.
CREATE TABLE IF NOT EXISTS public.encomendas_vizinhos (
    encomenda_id UUID PRIMARY KEY REFERENCES public.encomendas(id) ON DELETE CASCADE,
    recebida_por_unidade TEXT NOT NULL,
    foto TEXT CHECK (length(foto) <= 700000 AND foto ~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+=*$'),
    tem_foto BOOLEAN GENERATED ALWAYS AS (foto IS NOT NULL) STORED,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
-- Vazio = está no guarda-volume; senão, onde está, nas palavras de quem recebeu
ALTER TABLE public.encomendas_vizinhos ADD COLUMN IF NOT EXISTS observacao TEXT
    CHECK (observacao = trim(observacao) AND length(observacao) BETWEEN 1 AND 300);
CREATE INDEX IF NOT EXISTS encomendas_vizinhos_unidade_idx
    ON public.encomendas_vizinhos (recebida_por_unidade, criado_em);

-- A equipe só lê. Quem grava é a função do item 3.
ALTER TABLE public.encomendas_vizinhos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.encomendas_vizinhos FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.encomendas_vizinhos TO authenticated;
DROP POLICY IF EXISTS encomendas_vizinhos_leitura ON public.encomendas_vizinhos;
CREATE POLICY encomendas_vizinhos_leitura
ON public.encomendas_vizinhos FOR SELECT TO authenticated
USING (public.perfil_atual() IN ('OPERADOR', 'GESTOR', 'ADM'));

-- 2. Unidade de quem está logado no portal. Uso interno das funções seguintes.
CREATE OR REPLACE FUNCTION public.morador_da_sessao(p_token UUID) RETURNS TEXT AS $$
DECLARE
    v_unidade TEXT;
    v_primeiro_acesso BOOLEAN;
BEGIN
    SELECT a.unidade, a.primeiro_acesso INTO v_unidade, v_primeiro_acesso
    FROM public.moradores_sessoes s JOIN public.moradores_auth a ON a.unidade = s.unidade
    WHERE s.token = p_token AND a.ativo;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Sua sessão terminou. Saia e entre de novo no portal.' USING ERRCODE = 'P0001';
    END IF;
    IF COALESCE(v_primeiro_acesso, TRUE) THEN
        RAISE EXCEPTION 'Troque a senha inicial antes de continuar.' USING ERRCODE = 'P0001';
    END IF;
    RETURN v_unidade;
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '';

-- Primeira versão deste arquivo, sem o guarda-volume
DROP FUNCTION IF EXISTS public.morador_registrar_encomenda(UUID, TEXT, TEXT);
DROP FUNCTION IF EXISTS public.morador_encomendas_com_vizinhos(UUID);

-- 3. Registra a encomenda e devolve o número dela
CREATE OR REPLACE FUNCTION public.morador_registrar_encomenda(
    p_token UUID, p_unidade TEXT, p_no_guarda_volume BOOLEAN, p_observacao TEXT, p_foto TEXT DEFAULT NULL
) RETURNS UUID AS $$
DECLARE
    v_origem TEXT := public.morador_da_sessao(p_token);
    v_chave TEXT := public.conferencia_unidade(p_unidade);
    v_destino TEXT;
    v_observacao TEXT;
    v_id UUID;
BEGIN
    -- A unidade como está no login, porque é por ela que o portal busca as encomendas;
    -- sem login, como está no cadastro.
    SELECT COALESCE(
        (SELECT min(a.unidade) FROM public.moradores_auth a WHERE public.conferencia_unidade(a.unidade) = v_chave),
        (SELECT min(m.unidade) FROM public.moradores_referencia m WHERE m.unidade_chave = v_chave)
    ) INTO v_destino;
    IF v_chave = '' OR v_destino IS NULL THEN
        RAISE EXCEPTION 'Essa unidade não existe. Confira o número.' USING ERRCODE = 'P0001';
    END IF;
    IF v_chave = public.conferencia_unidade(v_origem) THEN
        RAISE EXCEPTION 'Essa é a sua unidade. Informe o apartamento do vizinho.' USING ERRCODE = 'P0001';
    END IF;

    IF NOT COALESCE(p_no_guarda_volume, FALSE) THEN
        v_observacao := NULLIF(trim(regexp_replace(COALESCE(p_observacao, ''), '\s+', ' ', 'g')), '');
        IF v_observacao IS NULL THEN
            RAISE EXCEPTION 'Escreva na observação onde está a encomenda.' USING ERRCODE = 'P0001';
        END IF;
        IF length(v_observacao) > 300 THEN
            RAISE EXCEPTION 'A observação passa de 300 letras.' USING ERRCODE = 'P0001';
        END IF;
    END IF;

    -- Limite por unidade, um registro por vez para a conta valer
    PERFORM pg_advisory_xact_lock(2001, hashtext(v_origem));
    IF (SELECT count(*) FROM public.encomendas_vizinhos v
        WHERE v.recebida_por_unidade = v_origem AND v.criado_em > NOW() - INTERVAL '1 day') >= 20 THEN
        RAISE EXCEPTION 'Você já registrou 20 encomendas em 24 horas. Fale com a portaria.' USING ERRCODE = 'P0001';
    END IF;

    INSERT INTO public.encomendas (unidade, descricao)
    VALUES (v_destino, 'Encomenda recebida por um vizinho') RETURNING id INTO v_id;
    INSERT INTO public.encomendas_vizinhos (encomenda_id, recebida_por_unidade, observacao, foto)
    VALUES (v_id, v_origem, v_observacao, p_foto);
    RETURN v_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

-- 4. Para a unidade de destino: quem recebeu e onde está cada encomenda pendente
CREATE OR REPLACE FUNCTION public.morador_encomendas_com_vizinhos(p_token UUID)
RETURNS TABLE (encomenda_id UUID, recebida_por_unidade TEXT, observacao TEXT, tem_foto BOOLEAN) AS $$
DECLARE
    v_unidade TEXT := public.morador_da_sessao(p_token);
BEGIN
    RETURN QUERY
    SELECT v.encomenda_id, v.recebida_por_unidade, v.observacao, v.tem_foto
    FROM public.encomendas_vizinhos v JOIN public.encomendas e ON e.id = v.encomenda_id
    WHERE UPPER(e.unidade) = UPPER(v_unidade) AND e.status = 'PENDENTE';
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '';

-- 5. A foto, só para a unidade de destino
CREATE OR REPLACE FUNCTION public.morador_foto_encomenda(p_token UUID, p_encomenda_id UUID)
RETURNS TEXT AS $$
DECLARE
    v_unidade TEXT := public.morador_da_sessao(p_token);
BEGIN
    RETURN (
        SELECT v.foto
        FROM public.encomendas_vizinhos v JOIN public.encomendas e ON e.id = v.encomenda_id
        WHERE v.encomenda_id = p_encomenda_id AND UPPER(e.unidade) = UPPER(v_unidade));
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '';

-- 6. Quem pode chamar cada função. O portal do morador usa o acesso anon; a
-- identificação é o token da sessão.
REVOKE EXECUTE ON FUNCTION
    public.morador_da_sessao(UUID),
    public.morador_registrar_encomenda(UUID, TEXT, BOOLEAN, TEXT, TEXT),
    public.morador_encomendas_com_vizinhos(UUID),
    public.morador_foto_encomenda(UUID, UUID)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
    public.morador_registrar_encomenda(UUID, TEXT, BOOLEAN, TEXT, TEXT),
    public.morador_encomendas_com_vizinhos(UUID),
    public.morador_foto_encomenda(UUID, UUID)
TO anon, authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;

-- Conferência: deve aparecer "pronto"
SELECT CASE WHEN to_regprocedure('public.morador_registrar_encomenda(uuid, text, boolean, text, text)') IS NOT NULL
            THEN 'pronto' ELSE 'faltou algo' END AS situacao;
