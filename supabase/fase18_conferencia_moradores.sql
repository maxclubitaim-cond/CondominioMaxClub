-- ==================================================
-- FASE 18: Conferência de moradores no registro de acesso (Senhas Portas)
-- ==================================================
-- 1. Lista de referência (unidade e nome), importada pelo ADM em "Lista de Moradores".
--    Ninguém lê a lista pelo app: a comparação é feita aqui no banco.
-- 2. O registro de acesso confere a lista antes de mostrar a senha: a unidade precisa
--    existir. Nome fora da lista fica marcado no histórico ou, se o ADM escolher, é recusado.
--    Começa DESLIGADO: enquanto o ADM não ligar, o registro funciona como antes.
-- 3. As tabelas de locais e do histórico de acessos ficam restritas a GESTOR e ADM.
--
-- Pode rodar de novo sem problema: não apaga a lista nem desliga a conferência.

BEGIN;

-- 0. Travas
DO $$
BEGIN
    IF to_regprocedure('public.perfil_atual()') IS NULL THEN
        RAISE EXCEPTION 'Falta a função perfil_atual (módulo de advertências). Nada foi alterado.';
    END IF;
    IF to_regprocedure('public.registrar_acesso_obter_senha(text, text, uuid, date)') IS NULL THEN
        RAISE EXCEPTION 'A função de registro de acesso é diferente da esperada. Nada foi alterado.';
    END IF;
END;
$$;

-- 1. Tabelas. Sem nenhuma permissão para o app: só as funções abaixo acessam.
CREATE TABLE IF NOT EXISTS public.moradores_referencia (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    unidade TEXT NOT NULL,
    nome TEXT NOT NULL,
    unidade_chave TEXT NOT NULL CHECK (unidade_chave <> ''),
    nome_partes TEXT[] NOT NULL CHECK (cardinality(nome_partes) > 0)
);
CREATE INDEX IF NOT EXISTS moradores_referencia_unidade_idx
    ON public.moradores_referencia (unidade_chave);

CREATE TABLE IF NOT EXISTS public.conferencia_acesso_config (
    id BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (id), -- uma linha só
    ativa BOOLEAN NOT NULL DEFAULT FALSE,
    exige_nome BOOLEAN NOT NULL DEFAULT FALSE, -- falso: nome diferente só é marcado no histórico
    importado_em TIMESTAMPTZ
);
INSERT INTO public.conferencia_acesso_config DEFAULT VALUES ON CONFLICT DO NOTHING;

-- Tentativas recusadas, só para o limite. Guarda códigos, não a unidade nem o IP,
-- e apaga o que passar de um dia.
CREATE TABLE IF NOT EXISTS public.conferencia_acesso_recusas (
    chave TEXT NOT NULL,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS conferencia_acesso_recusas_idx
    ON public.conferencia_acesso_recusas (chave, criado_em);

ALTER TABLE public.moradores_referencia ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conferencia_acesso_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conferencia_acesso_recusas ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.moradores_referencia, public.conferencia_acesso_config,
    public.conferencia_acesso_recusas FROM PUBLIC, anon, authenticated;

-- Resultado no histórico: 'OK', 'NOME_FORA_DA_LISTA' ou vazio (sem conferência).
-- O valor vem da função de registro (item 5), pelo padrão da coluna.
ALTER TABLE public.registros_acesso ADD COLUMN IF NOT EXISTS conferencia TEXT;
ALTER TABLE public.registros_acesso ALTER COLUMN conferencia
    SET DEFAULT NULLIF(current_setting('app.conferencia_acesso', TRUE), '');

-- 2. Comparação sem acentos, maiúsculas e pontuação
CREATE OR REPLACE FUNCTION public.conferencia_texto(p TEXT) RETURNS TEXT AS $$
    SELECT trim(regexp_replace(
        regexp_replace(normalize(lower(COALESCE(p, '')), NFD), '[\u0300-\u036f]', '', 'g'),
        '[^a-z0-9]+', ' ', 'g'));
$$ LANGUAGE sql IMMUTABLE SET search_path = '';

-- "Apto 012 Bloco B", "B-12" e "12b" viram a mesma chave
CREATE OR REPLACE FUNCTION public.conferencia_unidade(p TEXT) RETURNS TEXT AS $$
    SELECT COALESCE(string_agg(parte, ' ' ORDER BY parte COLLATE "C"), '')
    FROM (
        SELECT COALESCE(NULLIF(ltrim(m[1], '0'), ''), '0') AS parte
        FROM regexp_matches(public.conferencia_texto(p), '[0-9]+|[a-z]+', 'g') m
    ) x
    WHERE parte NOT IN ('apto', 'aptos', 'apt', 'ap', 'apartamento', 'unidade', 'unid', 'un',
                        'bloco', 'bl', 'torre', 'numero', 'num', 'n', 'no');
$$ LANGUAGE sql IMMUTABLE SET search_path = '';

CREATE OR REPLACE FUNCTION public.conferencia_nome(p TEXT) RETURNS TEXT[] AS $$
    SELECT COALESCE(array_agg(DISTINCT parte), '{}')
    FROM regexp_split_to_table(public.conferencia_texto(p), ' ') parte
    WHERE parte NOT IN ('', 'de', 'da', 'do', 'das', 'dos', 'e');
$$ LANGUAGE sql IMMUTABLE SET search_path = '';

-- 3. Telas do ADM
CREATE OR REPLACE FUNCTION public.conferencia_acesso_exigir_adm() RETURNS VOID AS $$
BEGIN
    IF public.perfil_atual() IS DISTINCT FROM 'ADM' THEN
        RAISE EXCEPTION 'Só o ADM pode mexer na lista de moradores.';
    END IF;
END;
$$ LANGUAGE plpgsql SET search_path = '';

-- Só totais: nenhum nome sai do banco
CREATE OR REPLACE FUNCTION public.conferencia_acesso_situacao() RETURNS JSON AS $$
BEGIN
    PERFORM public.conferencia_acesso_exigir_adm();
    RETURN (
        SELECT json_build_object(
            'ativa', c.ativa,
            'exige_nome', c.exige_nome,
            'importado_em', c.importado_em,
            'total', (SELECT count(*) FROM public.moradores_referencia),
            'unidades', (SELECT count(DISTINCT unidade_chave) FROM public.moradores_referencia))
        FROM public.conferencia_acesso_config c);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

-- Troca a lista inteira. Se algo falhar, a lista anterior continua valendo.
-- p_lista: [{"unidade": "...", "nome": "..."}]
CREATE OR REPLACE FUNCTION public.conferencia_acesso_importar(p_lista JSONB) RETURNS INTEGER AS $$
DECLARE
    v_total INTEGER;
BEGIN
    PERFORM public.conferencia_acesso_exigir_adm();
    IF jsonb_typeof(p_lista) IS DISTINCT FROM 'array' OR jsonb_array_length(p_lista) = 0 THEN
        RAISE EXCEPTION 'A lista está vazia.';
    END IF;
    IF jsonb_array_length(p_lista) > 20000 THEN
        RAISE EXCEPTION 'A lista passa de 20.000 linhas.';
    END IF;

    DELETE FROM public.moradores_referencia WHERE TRUE;
    INSERT INTO public.moradores_referencia (unidade, nome, unidade_chave, nome_partes)
    SELECT x.unidade, x.nome, x.chave, x.partes
    FROM (
        SELECT left(trim(i->>'unidade'), 50) AS unidade, left(trim(i->>'nome'), 200) AS nome,
               public.conferencia_unidade(i->>'unidade') AS chave,
               public.conferencia_nome(i->>'nome') AS partes
        FROM jsonb_array_elements(p_lista) i
    ) x
    WHERE x.chave <> '' AND cardinality(x.partes) > 0;
    GET DIAGNOSTICS v_total = ROW_COUNT;
    IF v_total = 0 THEN
        RAISE EXCEPTION 'Nenhuma linha tem unidade e nome válidos.';
    END IF;

    UPDATE public.conferencia_acesso_config SET importado_em = NOW() WHERE id;
    RETURN v_total;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

CREATE OR REPLACE FUNCTION public.conferencia_acesso_configurar(p_ativa BOOLEAN, p_exige_nome BOOLEAN)
RETURNS VOID AS $$
BEGIN
    PERFORM public.conferencia_acesso_exigir_adm();
    IF p_ativa AND NOT EXISTS (SELECT 1 FROM public.moradores_referencia) THEN
        RAISE EXCEPTION 'Importe a lista antes de ligar a conferência.';
    END IF;
    UPDATE public.conferencia_acesso_config
    SET ativa = COALESCE(p_ativa, FALSE), exige_nome = COALESCE(p_exige_nome, FALSE) WHERE id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

CREATE OR REPLACE FUNCTION public.conferencia_acesso_apagar() RETURNS VOID AS $$
BEGIN
    PERFORM public.conferencia_acesso_exigir_adm();
    DELETE FROM public.moradores_referencia WHERE TRUE;
    UPDATE public.conferencia_acesso_config SET ativa = FALSE, importado_em = NULL WHERE id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

-- 4. A conferência. "erro" é a mensagem para a tela, ou vazio quando pode seguir;
-- "resultado" vai para o histórico.
-- A mensagem é a mesma se a unidade não existe ou se o nome não é dela.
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
    IF NOT FOUND OR NOT EXISTS (SELECT 1 FROM public.moradores_referencia) THEN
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
    -- (ex.: nome e um sobrenome), ou uma só se a lista tiver uma só. Quem digitar o nome mais completo que o da
    -- lista também passa, com até duas partes a mais, para não valer uma lista de palpites.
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
       AND EXISTS (SELECT 1 FROM public.moradores_referencia m WHERE m.unidade_chave = v_unidade) THEN
        resultado := 'NOME_FORA_DA_LISTA';
        RETURN;
    END IF;

    DELETE FROM public.conferencia_acesso_recusas WHERE criado_em < NOW() - INTERVAL '1 day';
    INSERT INTO public.conferencia_acesso_recusas (chave)
    SELECT c FROM unnest(ARRAY[v_chave_unidade, v_chave_origem]) c WHERE c IS NOT NULL;

    erro := 'Não foi possível confirmar os dados. Confira a unidade e informe nome e sobrenome, como no cadastro do condomínio. Se continuar, fale com a portaria.';
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

-- 5. Registro de acesso: a função que já existe continua igual, com outro nome e
-- sem acesso pelo app. A nova, com o nome antigo, confere antes de chamá-la.
-- O search_path da nova vale também para a antiga, que cita as tabelas sem o esquema.
DO $$
BEGIN
    IF to_regprocedure('public.registrar_acesso_sem_conferencia(text, text, uuid, date)') IS NULL THEN
        ALTER FUNCTION public.registrar_acesso_obter_senha(text, text, uuid, date)
            RENAME TO registrar_acesso_sem_conferencia;
    END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.registrar_acesso_obter_senha(
    p_unidade TEXT, p_nome_morador TEXT, p_local_id UUID, p_data_nascimento DATE
) RETURNS JSON AS $$
DECLARE
    v RECORD;
BEGIN
    SELECT * INTO v FROM public.conferencia_acesso_verificar(p_unidade, p_nome_morador);
    -- Resposta em vez de erro: um erro desfaria a contagem de tentativas
    IF v.erro IS NOT NULL THEN
        RETURN json_build_object('erro', v.erro);
    END IF;
    PERFORM set_config('app.conferencia_acesso', COALESCE(v.resultado, ''), TRUE);
    RETURN public.registrar_acesso_sem_conferencia(p_unidade, p_nome_morador, p_local_id, p_data_nascimento);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions;

-- 6. Quem pode chamar cada função
REVOKE EXECUTE ON FUNCTION
    public.registrar_acesso_sem_conferencia(TEXT, TEXT, UUID, DATE),
    public.conferencia_acesso_verificar(TEXT, TEXT),
    public.conferencia_acesso_exigir_adm(),
    public.conferencia_texto(TEXT),
    public.conferencia_unidade(TEXT),
    public.conferencia_nome(TEXT),
    public.conferencia_acesso_situacao(),
    public.conferencia_acesso_importar(JSONB),
    public.conferencia_acesso_configurar(BOOLEAN, BOOLEAN),
    public.conferencia_acesso_apagar()
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
    public.conferencia_acesso_situacao(),
    public.conferencia_acesso_importar(JSONB),
    public.conferencia_acesso_configurar(BOOLEAN, BOOLEAN),
    public.conferencia_acesso_apagar()
TO authenticated;

GRANT EXECUTE ON FUNCTION
    public.registrar_acesso_obter_senha(TEXT, TEXT, UUID, DATE)
TO anon, authenticated;

-- A versão antiga, sem data de nascimento, não é usada pelo app.
DROP FUNCTION IF EXISTS public.registrar_acesso_obter_senha(TEXT, TEXT, UUID);

-- 7. Locais: só GESTOR e ADM ativos. O formulário usa get_locais_publicos,
-- que devolve apenas o necessário para a lista de locais.
ALTER TABLE public.locais ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Leitura restrita de locais" ON public.locais;
DROP POLICY IF EXISTS "Gestores e ADMs podem criar locais" ON public.locais;
DROP POLICY IF EXISTS "Gestores e ADMs podem atualizar locais" ON public.locais;
DROP POLICY IF EXISTS "Gestores e ADMs podem deletar locais" ON public.locais;
DROP POLICY IF EXISTS locais_gestao ON public.locais;
CREATE POLICY locais_gestao
ON public.locais FOR ALL TO authenticated
USING (public.perfil_atual() IN ('GESTOR', 'ADM'))
WITH CHECK (public.perfil_atual() IN ('GESTOR', 'ADM'));

-- 8. Histórico de acessos: só GESTOR e ADM leem, como na tela.
-- Só a função de registro grava, para a marcação do histórico ser confiável.
ALTER TABLE public.registros_acesso ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Gestão admin acessos" ON public.registros_acesso;
DROP POLICY IF EXISTS "Moradores inserem acessos" ON public.registros_acesso;
DROP POLICY IF EXISTS registros_acesso_leitura ON public.registros_acesso;
CREATE POLICY registros_acesso_leitura
ON public.registros_acesso FOR SELECT TO authenticated
USING (public.perfil_atual() IN ('GESTOR', 'ADM'));

NOTIFY pgrst, 'reload schema';

COMMIT;

-- Conferência: devem aparecer só estas duas regras, locais_gestao e registros_acesso_leitura
SELECT tablename AS tabela, policyname AS regra, cmd AS operacao
FROM pg_policies WHERE schemaname = 'public' AND tablename IN ('locais', 'registros_acesso')
ORDER BY tablename, policyname;
