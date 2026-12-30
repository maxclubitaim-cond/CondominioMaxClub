-- ==================================================
-- FASE 28: Botão "Entregue" e o que o Gestor vê nas advertências
-- ==================================================
-- Rodar depois da fase 27 e ANTES de publicar a tela.
-- Se a fase 14 ou a 27 for rodada outra vez, rode esta em seguida.
--
-- O ADM vê tudo. O Gestor vê completas só as advertências que ele registrou e as que o ADM
-- marcou como entregues. Das outras, vê o mesmo que sai no aviso do WhatsApp: data, hora,
-- descrição, regimento, evidência (sim ou não) e reincidente. Sem unidade e sem foto.
-- As que já existem começam como não entregues.
--
-- Pode rodar de novo sem problema: não apaga nenhum registro nem desmarca entregas.

BEGIN;

-- 0. Trava
DO $$
BEGIN
    IF to_regclass('public.advertencias') IS NULL
       OR to_regclass('public.advertencias_exclusoes') IS NULL
       OR to_regprocedure('public.perfil_atual()') IS NULL
       OR to_regprocedure('public.excluir_advertencia(text, text)') IS NULL THEN
        RAISE EXCEPTION 'Falta o módulo de advertências (fase 14). Nada foi alterado.';
    END IF;
END;
$$;

-- 1. Entrega. Quem registrou já é gravado sozinho pelo banco; a linha abaixo só garante.
ALTER TABLE public.advertencias
    ADD COLUMN IF NOT EXISTS entregue_em TIMESTAMPTZ, -- vazio = não entregue
    ADD COLUMN IF NOT EXISTS entregue_por UUID,
    ALTER COLUMN registrado_por SET DEFAULT auth.uid();

-- 2. Quem vê uma advertência completa. Sem quem registrou, conta como de outra pessoa.
CREATE OR REPLACE FUNCTION public.advertencia_completa(p_registrado_por UUID, p_entregue_em TIMESTAMPTZ)
RETURNS BOOLEAN AS $$
    SELECT COALESCE(CASE public.perfil_atual()
        WHEN 'ADM' THEN TRUE
        WHEN 'GESTOR' THEN p_entregue_em IS NOT NULL OR COALESCE(p_registrado_por = auth.uid(), FALSE)
    END, FALSE);
$$ LANGUAGE sql STABLE SET search_path = '';

-- A mesma regra para as fotos: pelo caminho no bucket ou pela advertência
CREATE OR REPLACE FUNCTION public.advertencia_foto_liberada(p_caminho TEXT)
RETURNS BOOLEAN AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.advertencias a
        WHERE a.evidencias @> to_jsonb(p_caminho)
          AND public.advertencia_completa(a.registrado_por, a.entregue_em)
    );
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '';

CREATE OR REPLACE FUNCTION public.advertencia_liberada(p_id UUID)
RETURNS BOOLEAN AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.advertencias a
        WHERE a.id = p_id AND public.advertencia_completa(a.registrado_por, a.entregue_em)
    );
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '';

-- 3. Leitura direta da tabela e da cópia das excluídas só para o ADM
DROP POLICY IF EXISTS adv_select ON public.advertencias;
CREATE POLICY adv_select
ON public.advertencias FOR SELECT TO authenticated
USING (public.perfil_atual() = 'ADM');

DROP POLICY IF EXISTS adv_excl_select ON public.advertencias_exclusoes;
CREATE POLICY adv_excl_select
ON public.advertencias_exclusoes FOR SELECT TO authenticated
USING (public.perfil_atual() = 'ADM');

DROP POLICY IF EXISTS advertencias_storage_select ON storage.objects;
CREATE POLICY advertencias_storage_select
ON storage.objects FOR SELECT TO authenticated
USING (
    bucket_id = 'advertencias-evidencias'
    AND (public.perfil_atual() = 'ADM'
         OR (public.perfil_atual() = 'GESTOR' AND public.advertencia_foto_liberada(name)))
);

-- Fotos enviadas por moradores (fase 27), se a tabela já existir
DO $$
BEGIN
    IF to_regclass('public.advertencias_fotos_moradores') IS NOT NULL THEN
        DROP POLICY IF EXISTS adv_fotos_moradores_select ON public.advertencias_fotos_moradores;
        CREATE POLICY adv_fotos_moradores_select
        ON public.advertencias_fotos_moradores FOR SELECT TO authenticated
        USING (
            public.perfil_atual() = 'ADM'
            OR (public.perfil_atual() = 'GESTOR' AND public.advertencia_liberada(advertencia_id))
        );
    END IF;
END;
$$;

-- 4. A lista do Gestor. Os campos restritos saem vazios quando completa = falso.
-- A unidade que fez a denúncia (fase 27) não sai daqui: só o ADM vê.
CREATE OR REPLACE FUNCTION public.advertencias_gestor()
RETURNS TABLE (
    id UUID, data_infracao DATE, hora_infracao TIME, infracao TEXT,
    regimento_interno TEXT, reincidente BOOLEAN, evidencia BOOLEAN, completa BOOLEAN,
    entregue_em TIMESTAMPTZ, unidade TEXT, levou_multa BOOLEAN, multa NUMERIC,
    obs TEXT, evidencias JSONB
) AS $$
BEGIN
    IF COALESCE(public.perfil_atual(), '') NOT IN ('GESTOR', 'ADM') THEN
        RAISE EXCEPTION 'Sem permissão para ver advertências';
    END IF;

    RETURN QUERY
    SELECT a.id, a.data_infracao, a.hora_infracao, a.infracao, a.regimento_interno,
           COALESCE(a.reincidente, FALSE),
           COALESCE(a.evidencias, '[]'::jsonb) NOT IN ('[]'::jsonb, 'null'::jsonb),
           v.ok, a.entregue_em,
           CASE WHEN v.ok THEN a.unidade END,
           CASE WHEN v.ok THEN a.levou_multa END,
           CASE WHEN v.ok THEN a.multa END,
           CASE WHEN v.ok THEN a.obs END,
           CASE WHEN v.ok THEN a.evidencias END
    FROM public.advertencias a
    CROSS JOIN LATERAL (SELECT public.advertencia_completa(a.registrado_por, a.entregue_em) AS ok) v;
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '';

-- 5. O ADM marca ou desmarca como entregue. Devolve quando foi entregue.
CREATE OR REPLACE FUNCTION public.marcar_advertencia_entregue(p_id UUID, p_entregue BOOLEAN)
RETURNS TIMESTAMPTZ AS $$
DECLARE
    v_em TIMESTAMPTZ;
BEGIN
    IF public.perfil_atual() IS DISTINCT FROM 'ADM' THEN
        RAISE EXCEPTION 'Só o ADM pode marcar advertências como entregues.';
    END IF;

    UPDATE public.advertencias a
    SET entregue_em = CASE WHEN p_entregue THEN COALESCE(a.entregue_em, NOW()) END,
        entregue_por = CASE WHEN p_entregue THEN COALESCE(a.entregue_por, auth.uid()) END
    WHERE a.id = p_id
    RETURNING a.entregue_em INTO v_em;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Advertência não encontrada (talvez tenha sido excluída).';
    END IF;
    RETURN v_em;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

-- 6. Excluir: o Gestor só exclui o que ele vê completo
CREATE OR REPLACE FUNCTION public.excluir_advertencia(
    p_id TEXT,
    p_justificativa TEXT
) RETURNS VOID AS $$
DECLARE
    a public.advertencias;
BEGIN
    IF COALESCE(public.perfil_atual(), '') NOT IN ('GESTOR', 'ADM') THEN
        RAISE EXCEPTION 'Sem permissão para excluir advertências';
    END IF;
    IF char_length(trim(COALESCE(p_justificativa, ''))) < 5 THEN
        RAISE EXCEPTION 'Justificativa obrigatória (mínimo de 5 caracteres)';
    END IF;

    SELECT * INTO a FROM public.advertencias WHERE id::text = p_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Advertência não encontrada (talvez já tenha sido excluída)';
    END IF;
    IF NOT public.advertencia_completa(a.registrado_por, a.entregue_em) THEN
        RAISE EXCEPTION 'Só o ADM pode excluir esta advertência';
    END IF;

    INSERT INTO public.advertencias_exclusoes (advertencia_id, dados, justificativa)
    VALUES (p_id, to_jsonb(a), trim(p_justificativa));

    DELETE FROM public.advertencias WHERE id::text = p_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- 7. Quem pode chamar: só quem está logado; cada função confere o perfil
REVOKE EXECUTE ON FUNCTION
    public.excluir_advertencia(TEXT, TEXT),
    public.advertencia_completa(UUID, TIMESTAMPTZ),
    public.advertencia_foto_liberada(TEXT),
    public.advertencia_liberada(UUID),
    public.advertencias_gestor(),
    public.marcar_advertencia_entregue(UUID, BOOLEAN)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION
    public.excluir_advertencia(TEXT, TEXT),
    public.advertencia_completa(UUID, TIMESTAMPTZ),
    public.advertencia_foto_liberada(TEXT),
    public.advertencia_liberada(UUID),
    public.advertencias_gestor(),
    public.marcar_advertencia_entregue(UUID, BOOLEAN)
TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;

-- Conferência: deve aparecer "pronto". Procura qualquer outra regra que ainda
-- deixe alguém ler as advertências ou as fotos.
SELECT CASE WHEN count(*) = 0 THEN 'pronto'
            ELSE 'conferir: ' || string_agg(tablename || ' / ' || policyname, ', ') END AS situacao
FROM pg_policies
WHERE permissive = 'PERMISSIVE' AND cmd IN ('SELECT', 'ALL')
  AND policyname NOT IN ('adv_select', 'adv_excl_select', 'advertencias_storage_select', 'adv_fotos_moradores_select')
  AND ((schemaname = 'public'
        AND tablename IN ('advertencias', 'advertencias_exclusoes', 'advertencias_fotos_moradores'))
    OR (schemaname = 'storage' AND tablename = 'objects'
        AND (qual ILIKE '%advertencias-evidencias%' OR qual NOT ILIKE '%bucket_id%')));
