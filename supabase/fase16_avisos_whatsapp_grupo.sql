-- ==================================================
-- FASE 16: Avisos de advertência em um grupo do WhatsApp,
--          com evidência e reincidência (só Sim ou Não)
-- ==================================================
-- Rodar depois da fase 15. O número cadastrado e o token do bot continuam valendo.
-- Pode rodar de novo sem problema: não apaga a configuração nem reenvia avisos.
--
-- O bot informa de quais grupos participa, e o app mostra a lista para escolher.

BEGIN;

-- 0. Trava
DO $$
BEGIN
    IF to_regclass('public.whatsapp_config') IS NULL THEN
        RAISE EXCEPTION 'Rode antes o arquivo fase15_avisos_whatsapp.sql. Nada foi alterado.';
    END IF;
END;
$$;

-- 1. Grupos informados pelo bot
CREATE TABLE IF NOT EXISTS public.whatsapp_grupos (
    id TEXT PRIMARY KEY CHECK (id ~ '^[0-9-]+@g\.us$'),
    nome TEXT NOT NULL,
    participantes INTEGER,
    presente BOOLEAN NOT NULL DEFAULT TRUE -- falso quando o bot não está mais no grupo
);

ALTER TABLE public.whatsapp_grupos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.whatsapp_grupos FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.whatsapp_grupos TO authenticated;

DROP POLICY IF EXISTS whatsapp_grupos_select ON public.whatsapp_grupos;
CREATE POLICY whatsapp_grupos_select
ON public.whatsapp_grupos FOR SELECT TO authenticated
USING (public.perfil_atual() IN ('GESTOR', 'ADM'));

-- 2. Destino dos avisos: número ou grupo
ALTER TABLE public.whatsapp_config
    ADD COLUMN IF NOT EXISTS tipo TEXT NOT NULL DEFAULT 'numero' CHECK (tipo IN ('numero', 'grupo')),
    ADD COLUMN IF NOT EXISTS grupo_id TEXT REFERENCES public.whatsapp_grupos(id),
    DROP CONSTRAINT whatsapp_config_ativo_ok,
    ADD CONSTRAINT whatsapp_config_ativo_ok CHECK (
        NOT ativo
        OR (tipo = 'numero' AND numero IS NOT NULL)
        OR (tipo = 'grupo' AND grupo_id IS NOT NULL)
    );

GRANT UPDATE (tipo, grupo_id) ON public.whatsapp_config TO authenticated;

-- 3. Bot: informa a lista atual de grupos
-- p_grupos: [{"id": "...@g.us", "nome": "...", "participantes": 10}]
CREATE OR REPLACE FUNCTION public.whatsapp_informar_grupos(p_token TEXT, p_grupos JSONB)
RETURNS VOID AS $$
BEGIN
    PERFORM public.whatsapp_conferir_token(p_token);

    UPDATE public.whatsapp_grupos g SET presente = FALSE
    WHERE g.presente
      AND NOT EXISTS (
          SELECT 1 FROM jsonb_array_elements(p_grupos) x WHERE x->>'id' = g.id
      );

    INSERT INTO public.whatsapp_grupos (id, nome, participantes)
    SELECT DISTINCT ON (x->>'id')
           x->>'id',
           COALESCE(NULLIF(left(trim(x->>'nome'), 200), ''), 'Grupo sem nome'),
           (x->>'participantes')::integer
    FROM jsonb_array_elements(p_grupos) x
    ON CONFLICT (id) DO UPDATE
    SET nome = EXCLUDED.nome, participantes = EXCLUDED.participantes, presente = TRUE;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

-- 4. Bot: pega os avisos, com o destino escolhido.
-- Evidência e reincidência saem só como verdadeiro ou falso: nenhum caminho de foto,
-- multa ou observação chega ao bot.
-- As colunas de retorno mudaram, então a função é recriada.
DROP FUNCTION IF EXISTS public.whatsapp_pegar_avisos(TEXT);

CREATE FUNCTION public.whatsapp_pegar_avisos(p_token TEXT)
RETURNS TABLE (
    id UUID, tipo TEXT, destino TEXT, data TEXT, hora TEXT, infracao TEXT,
    evidencia BOOLEAN, reincidente BOOLEAN
) AS $$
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
    SELECT r.id, c.tipo,
           CASE c.tipo WHEN 'grupo' THEN c.grupo_id ELSE c.numero END,
           to_char(a.data_infracao, 'DD/MM/YYYY'),
           to_char(a.hora_infracao, 'HH24:MI'),
           a.infracao,
           COALESCE(a.evidencias, '[]'::jsonb) NOT IN ('[]'::jsonb, 'null'::jsonb),
           COALESCE(a.reincidente, FALSE)
    FROM reservados r
    JOIN public.advertencias a ON a.id = r.advertencia_id
    CROSS JOIN public.whatsapp_config c
    ORDER BY r.criado_em;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

-- 5. Quem pode chamar: só o bot ("anon" com o token)
REVOKE EXECUTE ON FUNCTION
    public.whatsapp_informar_grupos(TEXT, JSONB),
    public.whatsapp_pegar_avisos(TEXT)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
    public.whatsapp_informar_grupos(TEXT, JSONB),
    public.whatsapp_pegar_avisos(TEXT)
TO anon;

NOTIFY pgrst, 'reload schema';

COMMIT;
