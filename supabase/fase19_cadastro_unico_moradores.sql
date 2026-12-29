-- ==================================================
-- FASE 19: Um cadastro só em Gestão de Moradores
-- ==================================================
-- Rodar depois da fase 18. Os nomes já importados e a conferência continuam valendo.
-- Os logins do portal (moradores_auth) não são criados, alterados nem apagados aqui.
--
-- 1. A tela junta as unidades com login e as unidades com nome. Uma unidade pode ter
--    nomes e não ter login.
-- 2. O ADM vê e edita os nomes. O GESTOR continua vendo só as unidades com login.
-- 3. Senhas Portas confere por esse cadastro.
--
-- Pode rodar de novo sem problema.

BEGIN;

-- 0. Trava
DO $$
BEGIN
    IF to_regprocedure('public.conferencia_acesso_verificar(text, text)') IS NULL THEN
        RAISE EXCEPTION 'Rode antes o arquivo fase18_conferencia_moradores.sql. Nada foi alterado.';
    END IF;
    IF (SELECT count(*) FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'moradores_auth'
          AND column_name IN ('unidade', 'primeiro_acesso')) <> 2 THEN
        RAISE EXCEPTION 'A tabela moradores_auth é diferente da esperada. Nada foi alterado.';
    END IF;
END;
$$;

-- 1. A unidade está no cadastro, com nome ou com login? NULL = existe alguma unidade?
CREATE OR REPLACE FUNCTION public.cadastro_unidade_existe(p_chave TEXT) RETURNS BOOLEAN AS $$
    SELECT EXISTS (SELECT 1 FROM public.moradores_referencia m
                   WHERE p_chave IS NULL OR m.unidade_chave = p_chave)
        OR EXISTS (SELECT 1 FROM public.moradores_auth a
                   WHERE p_chave IS NULL
                      OR (p_chave <> '' AND public.conferencia_unidade(a.unidade) = p_chave));
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '';

-- 2. Cadastro completo, só para o ADM
CREATE OR REPLACE FUNCTION public.cadastro_moradores_listar()
RETURNS TABLE (unidade TEXT, nomes TEXT[], tem_acesso BOOLEAN, primeiro_acesso BOOLEAN) AS $$
BEGIN
    PERFORM public.conferencia_acesso_exigir_adm();
    RETURN QUERY
    WITH n AS (
        SELECT m.unidade_chave AS chave, min(m.unidade) AS unidade,
               array_agg(m.nome ORDER BY m.id) AS nomes
        FROM public.moradores_referencia m GROUP BY m.unidade_chave
    )
    -- Com login, vale a unidade como está no login, porque é ela que a senha usa
    SELECT COALESCE(a.unidade, n.unidade), COALESCE(n.nomes, '{}'),
           a.unidade IS NOT NULL, COALESCE(a.primeiro_acesso, FALSE)
    FROM n FULL JOIN public.moradores_auth a ON public.conferencia_unidade(a.unidade) = n.chave
    ORDER BY 1;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

-- 3. Acrescenta nomes, sem repetir. Uso interno da função seguinte.
CREATE OR REPLACE FUNCTION public.cadastro_acrescentar(p_lista JSONB) RETURNS INTEGER AS $$
DECLARE
    v_total INTEGER;
BEGIN
    INSERT INTO public.moradores_referencia (unidade, nome, unidade_chave, nome_partes)
    SELECT x.unidade, x.nome, x.chave, x.partes
    FROM (
        SELECT DISTINCT ON (y.chave, y.partes) y.*
        FROM (
            SELECT i.ordem, left(trim(i.item->>'unidade'), 50) AS unidade,
                   left(trim(i.item->>'nome'), 200) AS nome,
                   public.conferencia_unidade(i.item->>'unidade') AS chave,
                   public.conferencia_nome(i.item->>'nome') AS partes
            FROM jsonb_array_elements(p_lista) WITH ORDINALITY i(item, ordem)
        ) y
        WHERE y.chave <> '' AND cardinality(y.partes) > 0
        ORDER BY y.chave, y.partes, y.ordem
    ) x
    WHERE NOT EXISTS (
        SELECT 1 FROM public.moradores_referencia m
        WHERE m.unidade_chave = x.chave AND m.nome_partes = x.partes)
    ORDER BY x.ordem;
    GET DIAGNOSTICS v_total = ROW_COUNT;
    RETURN v_total;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

-- 4. Grava os nomes de uma unidade. p_substituir: verdadeiro troca os nomes atuais;
-- falso só acrescenta. Trocando por nenhum nome, a unidade sai do cadastro,
-- a não ser que tenha login. O login não é alterado.
CREATE OR REPLACE FUNCTION public.cadastro_moradores_salvar(
    p_unidade TEXT, p_nomes TEXT[], p_substituir BOOLEAN
) RETURNS VOID AS $$
DECLARE
    v_chave TEXT := public.conferencia_unidade(p_unidade);
BEGIN
    PERFORM public.conferencia_acesso_exigir_adm();
    IF v_chave = '' THEN
        RAISE EXCEPTION 'Informe a unidade.';
    END IF;
    IF cardinality(p_nomes) > 50 THEN
        RAISE EXCEPTION 'São permitidos até 50 nomes por unidade.';
    END IF;
    IF p_substituir THEN
        DELETE FROM public.moradores_referencia m WHERE m.unidade_chave = v_chave;
    END IF;
    PERFORM public.cadastro_acrescentar(COALESCE(
        (SELECT jsonb_agg(jsonb_build_object('unidade', p_unidade, 'nome', n.nome) ORDER BY n.ordem)
         FROM unnest(p_nomes) WITH ORDINALITY n(nome, ordem)), '[]'));
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

DROP FUNCTION IF EXISTS public.conferencia_acesso_importar(JSONB);

-- 5. Conferência ligada ou desligada
CREATE OR REPLACE FUNCTION public.conferencia_acesso_situacao() RETURNS JSON AS $$
BEGIN
    PERFORM public.conferencia_acesso_exigir_adm();
    RETURN (SELECT json_build_object('ativa', c.ativa, 'exige_nome', c.exige_nome)
            FROM public.conferencia_acesso_config c);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

CREATE OR REPLACE FUNCTION public.conferencia_acesso_configurar(p_ativa BOOLEAN, p_exige_nome BOOLEAN)
RETURNS VOID AS $$
BEGIN
    PERFORM public.conferencia_acesso_exigir_adm();
    IF p_ativa AND NOT public.cadastro_unidade_existe(NULL) THEN
        RAISE EXCEPTION 'Cadastre as unidades antes de ligar a conferência.';
    END IF;
    UPDATE public.conferencia_acesso_config
    SET ativa = COALESCE(p_ativa, FALSE), exige_nome = COALESCE(p_exige_nome, FALSE) WHERE id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

DROP FUNCTION IF EXISTS public.conferencia_acesso_apagar();

-- 6. A conferência, agora pelo cadastro. Igual à da fase 18, mas a unidade com login
-- e sem nome também existe.
CREATE OR REPLACE FUNCTION public.conferencia_acesso_verificar(
    p_unidade TEXT, p_nome TEXT, OUT erro TEXT, OUT resultado TEXT
) AS $$
DECLARE
    v_exige_nome BOOLEAN;
    v_unidade TEXT := public.conferencia_unidade(p_unidade);
    v_partes TEXT[] := public.conferencia_nome(p_nome);
    v_ip TEXT;
    v_chave_unidade TEXT;
    v_chave_origem TEXT;
BEGIN
    SELECT c.exige_nome INTO v_exige_nome FROM public.conferencia_acesso_config c WHERE c.ativa;
    IF NOT FOUND OR NOT public.cadastro_unidade_existe(NULL) THEN
        RETURN;
    END IF;

    -- Endereço informado pela rede do Supabase; sem ele, vale só o limite por unidade
    v_ip := NULLIF(current_setting('request.headers', TRUE), '')::json->>'cf-connecting-ip';
    v_chave_origem := 'o' || md5(v_ip);
    v_chave_unidade := 'u' || md5(v_unidade);

    -- Uma tentativa por vez para a mesma origem e a mesma unidade
    IF v_chave_origem IS NOT NULL THEN
        PERFORM pg_advisory_xact_lock(1801, hashtext(v_chave_origem));
    END IF;
    PERFORM pg_advisory_xact_lock(1802, hashtext(v_chave_unidade));

    IF (SELECT count(*) FROM public.conferencia_acesso_recusas
        WHERE chave = v_chave_unidade AND criado_em > NOW() - INTERVAL '15 minutes') >= 5
       OR (SELECT count(*) FROM public.conferencia_acesso_recusas
           WHERE chave = v_chave_origem AND criado_em > NOW() - INTERVAL '1 hour') >= 20 THEN
        erro := 'Muitas tentativas. Aguarde alguns minutos ou fale com a portaria.';
        RETURN;
    END IF;

    -- Nome parcial vale. Quando o nome é exigido, precisa de pelo menos duas partes
    -- (ex.: nome e um sobrenome), ou uma só se o cadastro tiver uma só. Quem digitar o
    -- nome mais completo que o do cadastro também passa, com até duas partes a mais,
    -- para não valer uma lista de palpites.
    IF EXISTS (
        SELECT 1 FROM public.moradores_referencia m
        WHERE m.unidade_chave = v_unidade
          AND ((cardinality(v_partes) >= CASE WHEN v_exige_nome THEN 2 ELSE 1 END
                AND v_partes <@ m.nome_partes)
               OR (m.nome_partes <@ v_partes
                   AND cardinality(v_partes) <= cardinality(m.nome_partes) + 2))
    ) THEN
        resultado := 'OK';
        RETURN;
    END IF;

    IF NOT v_exige_nome
       AND public.cadastro_unidade_existe(v_unidade) THEN
        resultado := 'NOME_FORA_DA_LISTA';
        RETURN;
    END IF;

    DELETE FROM public.conferencia_acesso_recusas WHERE criado_em < NOW() - INTERVAL '1 day';
    INSERT INTO public.conferencia_acesso_recusas (chave)
    SELECT c FROM unnest(ARRAY[v_chave_unidade, v_chave_origem]) c WHERE c IS NOT NULL;

    erro := 'Não foi possível confirmar os dados. Confira a unidade e informe nome e sobrenome, como no cadastro do condomínio. Se continuar, fale com a portaria.';
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

-- 7. Quem pode chamar cada função
REVOKE EXECUTE ON FUNCTION
    public.cadastro_unidade_existe(TEXT),
    public.cadastro_acrescentar(JSONB),
    public.cadastro_moradores_listar(),
    public.cadastro_moradores_salvar(TEXT, TEXT[], BOOLEAN)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
    public.cadastro_moradores_listar(),
    public.cadastro_moradores_salvar(TEXT, TEXT[], BOOLEAN)
TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;

-- Conferência: só contagens
SELECT (SELECT count(DISTINCT unidade_chave) FROM public.moradores_referencia) AS unidades_com_nome,
       (SELECT count(*) FROM public.moradores_auth) AS unidades_com_login,
       (SELECT ativa FROM public.conferencia_acesso_config) AS conferencia_ligada;
