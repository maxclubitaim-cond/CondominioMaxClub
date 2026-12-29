-- ==================================================
-- FASE 24: Regimento interno no aviso de advertência
-- ==================================================
-- Rodar depois da fase 16. Pode rodar de novo; não reenvia nada.
-- Se a fase 16 for rodada outra vez, rode esta em seguida.
--
-- O regimento vai junto da descrição, já formatado para o WhatsApp. Assim o módulo
-- do bot no Raspberry não muda e não precisa ser reiniciado.
-- CREATE OR REPLACE mantém as permissões da função: só o bot, com o token.

CREATE OR REPLACE FUNCTION public.whatsapp_pegar_avisos(p_token TEXT)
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
           a.infracao || COALESCE(
               E'\n\n📖 *Regimento Interno:*\n' || NULLIF(trim(a.regimento_interno), ''), ''
           ),
           COALESCE(a.evidencias, '[]'::jsonb) NOT IN ('[]'::jsonb, 'null'::jsonb),
           COALESCE(a.reincidente, FALSE)
    FROM reservados r
    JOIN public.advertencias a ON a.id = r.advertencia_id
    CROSS JOIN public.whatsapp_config c
    ORDER BY r.criado_em;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

SELECT 'pronto' AS resultado;
