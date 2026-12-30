-- ==================================================
-- FASE 27: Denuncie, no Portal do Morador, e edição de advertências pelo ADM
-- ==================================================
-- Rodar depois da fase 24 e ANTES de publicar a tela.
--
-- A denúncia do morador entra em advertencias, junto com as da equipe. Por isso aparece
-- para a gestão e sai no aviso do WhatsApp sem mudar nada no bot.
-- O morador só lê, pela sessão dele, o que a própria unidade registrou.
--
-- Pode rodar de novo sem problema: não apaga nenhum registro.

BEGIN;

-- 0. Travas
DO $$
BEGIN
    IF to_regclass('public.advertencias') IS NULL
       OR to_regclass('public.whatsapp_avisos') IS NULL
       OR to_regprocedure('public.perfil_atual()') IS NULL
       OR to_regprocedure('public.morador_da_sessao(uuid)') IS NULL THEN
        RAISE EXCEPTION 'Faltam as fases 14, 15 ou 20. Nada foi alterado.';
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'moradores_auth' AND column_name = 'created_at'
    ) THEN
        RAISE EXCEPTION 'A tabela de logins do portal é diferente da esperada. Nada foi alterado.';
    END IF;
END;
$$;

-- 1. Quem registrou e quem editou
ALTER TABLE public.advertencias
    ADD COLUMN IF NOT EXISTS denunciante_unidade TEXT, -- vazio = registrada pela equipe
    ADD COLUMN IF NOT EXISTS editado_por UUID,
    ADD COLUMN IF NOT EXISTS editado_em TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS advertencias_denunciante_idx
    ON public.advertencias (denunciante_unidade, created_at) WHERE denunciante_unidade IS NOT NULL;

-- 2. Fotos das denúncias. Ficam no próprio banco, já reduzidas pela tela, para não serem
-- públicas. Sem ligação de exclusão: como as da equipe, continuam guardadas se a
-- advertência for excluída.
CREATE TABLE IF NOT EXISTS public.advertencias_fotos_moradores (
    advertencia_id UUID NOT NULL,
    ordem INTEGER NOT NULL CHECK (ordem BETWEEN 1 AND 5),
    foto TEXT NOT NULL CHECK (length(foto) <= 700000 AND foto ~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+=*$'),
    PRIMARY KEY (advertencia_id, ordem)
);
ALTER TABLE public.advertencias_fotos_moradores ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.advertencias_fotos_moradores FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.advertencias_fotos_moradores TO authenticated;
DROP POLICY IF EXISTS adv_fotos_moradores_select ON public.advertencias_fotos_moradores;
CREATE POLICY adv_fotos_moradores_select
ON public.advertencias_fotos_moradores FOR SELECT TO authenticated
USING (public.perfil_atual() IN ('GESTOR', 'ADM'));

-- 3. O morador registra. Repetir o mesmo p_id não grava duas vezes.
CREATE OR REPLACE FUNCTION public.morador_registrar_denuncia(
    p_token UUID, p_id UUID, p_unidade TEXT, p_data DATE, p_hora TIME,
    p_infracao TEXT, p_regimento TEXT DEFAULT NULL, p_fotos TEXT[] DEFAULT '{}'
) RETURNS UUID AS $$
DECLARE
    v_origem TEXT := public.morador_da_sessao(p_token);
    v_unidade TEXT := trim(COALESCE(p_unidade, ''));
    v_infracao TEXT := trim(COALESCE(p_infracao, ''));
    v_regimento TEXT := NULLIF(trim(COALESCE(p_regimento, '')), '');
    v_fotos TEXT[] := COALESCE(p_fotos, '{}');
    v_dono TEXT;
BEGIN
    IF p_id IS NULL OR v_unidade = '' OR p_data IS NULL OR p_hora IS NULL OR v_infracao = '' THEN
        RAISE EXCEPTION 'Preencha a unidade, a data, a hora e a infração.' USING ERRCODE = 'P0001';
    END IF;
    IF length(v_unidade) > 60 OR length(v_infracao) > 2000 OR length(v_regimento) > 200 THEN
        RAISE EXCEPTION 'O texto está muito longo. Resuma e tente de novo.' USING ERRCODE = 'P0001';
    END IF;
    IF p_data > (NOW() AT TIME ZONE 'America/Sao_Paulo')::date THEN
        RAISE EXCEPTION 'A data não pode ser no futuro.' USING ERRCODE = 'P0001';
    END IF;
    IF cardinality(v_fotos) > 5 THEN
        RAISE EXCEPTION 'Envie no máximo 5 fotos.' USING ERRCODE = 'P0001';
    END IF;

    -- Um registro por vez em cada unidade, para o limite e a repetição valerem
    PERFORM pg_advisory_xact_lock(2027, hashtext(v_origem));

    SELECT a.denunciante_unidade INTO v_dono FROM public.advertencias a WHERE a.id = p_id;
    IF FOUND THEN
        IF v_dono = v_origem THEN
            RETURN p_id;
        END IF;
        RAISE EXCEPTION 'Não foi possível registrar. Tente de novo.' USING ERRCODE = 'P0001';
    END IF;

    IF (SELECT count(*) FROM public.advertencias a
        WHERE a.denunciante_unidade = v_origem AND a.created_at > NOW() - INTERVAL '1 day') >= 10 THEN
        RAISE EXCEPTION 'Sua unidade já registrou 10 denúncias em 24 horas. Fale com a gestão.' USING ERRCODE = 'P0001';
    END IF;

    INSERT INTO public.advertencias_fotos_moradores (advertencia_id, ordem, foto)
    SELECT p_id, f.ordem, f.foto FROM unnest(v_fotos) WITH ORDINALITY AS f(foto, ordem);

    INSERT INTO public.advertencias (
        id, unidade, data_infracao, hora_infracao, infracao, regimento_interno,
        reincidente, evidencias, registrado_por, denunciante_unidade, created_at
    ) VALUES (
        p_id, v_unidade, p_data, p_hora, v_infracao, v_regimento, FALSE,
        (SELECT COALESCE(jsonb_agg('morador/' || p_id || '/' || n ORDER BY n), '[]'::jsonb)
         FROM generate_series(1, cardinality(v_fotos)) n),
        NULL, v_origem, NOW()
    );
    RETURN p_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

-- 4. As denúncias da unidade logada. Só as feitas desde que este login existe: se a gestão
-- excluir o login e criar outro para um novo morador, ele não vê as do anterior.
-- Multa, reincidência e observação da gestão não saem daqui.
CREATE OR REPLACE FUNCTION public.morador_minhas_denuncias(p_token UUID)
RETURNS TABLE (
    id UUID, unidade TEXT, data_infracao DATE, hora_infracao TIME,
    infracao TEXT, regimento_interno TEXT, qtd_fotos INTEGER, criada_em TIMESTAMPTZ
) AS $$
DECLARE
    v_origem TEXT := public.morador_da_sessao(p_token);
BEGIN
    RETURN QUERY
    SELECT a.id, a.unidade, a.data_infracao, a.hora_infracao, a.infracao, a.regimento_interno,
           (SELECT count(*)::integer FROM public.advertencias_fotos_moradores f WHERE f.advertencia_id = a.id),
           a.created_at
    FROM public.advertencias a JOIN public.moradores_auth m ON m.unidade = a.denunciante_unidade
    WHERE a.denunciante_unidade = v_origem AND a.created_at >= COALESCE(m.created_at, '-infinity')
    ORDER BY a.created_at DESC;
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '';

-- 5. As fotos de uma denúncia, com a mesma regra
CREATE OR REPLACE FUNCTION public.morador_fotos_denuncia(p_token UUID, p_id UUID)
RETURNS SETOF TEXT AS $$
DECLARE
    v_origem TEXT := public.morador_da_sessao(p_token);
BEGIN
    RETURN QUERY
    SELECT f.foto
    FROM public.advertencias_fotos_moradores f
    JOIN public.advertencias a ON a.id = f.advertencia_id
    JOIN public.moradores_auth m ON m.unidade = a.denunciante_unidade
    WHERE a.id = p_id AND a.denunciante_unidade = v_origem
      AND a.created_at >= COALESCE(m.created_at, '-infinity')
    ORDER BY f.ordem;
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '';

-- 6. Quando a gestão redefine a senha de uma unidade, os acessos abertos são encerrados
CREATE OR REPLACE FUNCTION public.moradores_encerrar_sessoes() RETURNS TRIGGER AS $$
BEGIN
    DELETE FROM public.moradores_sessoes s WHERE s.unidade = NEW.unidade;
    RETURN NULL;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

DROP TRIGGER IF EXISTS moradores_encerrar_sessoes ON public.moradores_auth;
CREATE TRIGGER moradores_encerrar_sessoes
AFTER UPDATE OF senha_hash ON public.moradores_auth
FOR EACH ROW WHEN (NEW.primeiro_acesso AND NEW.senha_hash IS DISTINCT FROM OLD.senha_hash)
EXECUTE FUNCTION public.moradores_encerrar_sessoes();

-- 7. O ADM edita qualquer advertência. Não reenvia o aviso do WhatsApp.
CREATE OR REPLACE FUNCTION public.editar_advertencia(
    p_id UUID, p_unidade TEXT, p_data DATE, p_hora TIME, p_infracao TEXT, p_regimento TEXT,
    p_reincidente BOOLEAN, p_levou_multa BOOLEAN, p_obs TEXT
) RETURNS VOID AS $$
DECLARE
    v_reincidente BOOLEAN := COALESCE(p_reincidente, FALSE);
BEGIN
    IF public.perfil_atual() IS DISTINCT FROM 'ADM' THEN
        RAISE EXCEPTION 'Só o ADM pode editar advertências.';
    END IF;
    IF trim(COALESCE(p_unidade, '')) = '' OR p_data IS NULL OR p_hora IS NULL
       OR trim(COALESCE(p_infracao, '')) = '' THEN
        RAISE EXCEPTION 'Preencha a unidade, a data, a hora e a infração.';
    END IF;

    UPDATE public.advertencias a
    SET unidade = trim(p_unidade),
        data_infracao = p_data,
        hora_infracao = p_hora,
        infracao = trim(p_infracao),
        regimento_interno = NULLIF(trim(COALESCE(p_regimento, '')), ''),
        reincidente = v_reincidente,
        levou_multa = CASE WHEN v_reincidente THEN p_levou_multa END,
        obs = CASE WHEN v_reincidente THEN NULLIF(trim(COALESCE(p_obs, '')), '') END,
        editado_por = auth.uid(),
        editado_em = NOW()
    WHERE a.id = p_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Advertência não encontrada (talvez tenha sido excluída).';
    END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

-- 8. Quem pode chamar cada função. O portal usa o acesso anon; a identificação é o token.
REVOKE EXECUTE ON FUNCTION
    public.morador_registrar_denuncia(UUID, UUID, TEXT, DATE, TIME, TEXT, TEXT, TEXT[]),
    public.morador_minhas_denuncias(UUID),
    public.morador_fotos_denuncia(UUID, UUID),
    public.moradores_encerrar_sessoes(),
    public.editar_advertencia(UUID, TEXT, DATE, TIME, TEXT, TEXT, BOOLEAN, BOOLEAN, TEXT)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
    public.morador_registrar_denuncia(UUID, UUID, TEXT, DATE, TIME, TEXT, TEXT, TEXT[]),
    public.morador_minhas_denuncias(UUID),
    public.morador_fotos_denuncia(UUID, UUID)
TO anon, authenticated;

GRANT EXECUTE ON FUNCTION
    public.editar_advertencia(UUID, TEXT, DATE, TIME, TEXT, TEXT, BOOLEAN, BOOLEAN, TEXT)
TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;

-- Conferência: deve aparecer "pronto"
SELECT CASE WHEN to_regprocedure('public.morador_minhas_denuncias(uuid)') IS NOT NULL
             AND to_regprocedure('public.editar_advertencia(uuid, text, date, time, text, text, boolean, boolean, text)') IS NOT NULL
            THEN 'pronto' ELSE 'faltou algo' END AS situacao;
