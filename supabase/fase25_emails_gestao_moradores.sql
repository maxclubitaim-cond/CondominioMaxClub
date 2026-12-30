-- ==================================================
-- FASE 25: E-mails na Gestão de Moradores
-- ==================================================
-- Rodar depois das fases 19 e 21.
--
-- O ADM passa a ver e editar, junto com os nomes, os e-mails de cada unidade. É a mesma
-- lista que o morador vê no portal em "E-mails para aviso" e que recebe o aviso de
-- encomenda. O GESTOR continua sem ver nomes e e-mails.
--
-- Só cria duas funções: não altera nenhum dado. Pode rodar de novo sem problema.

BEGIN;

-- 0. Trava
DO $$
BEGIN
    IF to_regprocedure('public.cadastro_moradores_salvar(text, text[], boolean)') IS NULL THEN
        RAISE EXCEPTION 'Rode antes o arquivo fase19_cadastro_unico_moradores.sql. Nada foi alterado.';
    END IF;
    IF to_regclass('public.moradores_emails') IS NULL THEN
        RAISE EXCEPTION 'Rode antes o arquivo fase21_emails_encomendas.sql. Nada foi alterado.';
    END IF;
END;
$$;

-- 1. O cadastro da fase 19 com os e-mails: [{"id": ..., "email": ...}, ...]
CREATE OR REPLACE FUNCTION public.cadastro_moradores_com_emails()
RETURNS TABLE (unidade TEXT, nomes TEXT[], tem_acesso BOOLEAN, primeiro_acesso BOOLEAN, emails JSONB) AS $$
BEGIN
    PERFORM public.conferencia_acesso_exigir_adm();
    RETURN QUERY
    WITH e AS (
        SELECT m.unidade_chave AS chave,
               jsonb_agg(jsonb_build_object('id', m.id, 'email', m.email) ORDER BY m.criado_em, m.email) AS emails
        FROM public.moradores_emails m GROUP BY m.unidade_chave
    )
    -- Unidade só com e-mail também aparece, senão ninguém conseguiria corrigi-lo.
    -- A chave não tem os zeros da frente ("11" é a unidade 011).
    SELECT COALESCE(c.unidade, CASE WHEN e.chave ~ '^[0-9]{1,2}$' THEN lpad(e.chave, 3, '0') ELSE e.chave END),
           COALESCE(c.nomes, '{}'), COALESCE(c.tem_acesso, FALSE), COALESCE(c.primeiro_acesso, FALSE),
           COALESCE(e.emails, '[]')
    FROM public.cadastro_moradores_listar() c
    FULL JOIN e ON e.chave = public.conferencia_unidade(c.unidade)
    ORDER BY 1;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

-- 2. Grava nomes e e-mails de uma vez: ou grava tudo, ou nada.
-- Os nomes seguem a regra de cadastro_moradores_salvar. Dos e-mails vem só o que mudou,
-- para não apagar o que o morador incluir no portal enquanto a janela está aberta:
--   p_emails:         com "id", corrige aquele e-mail; sem "id", inclui um novo
--   p_emails_excluir: ids dos que saem
-- Corrigir mantém o mesmo registro, e o aviso que ainda está na fila vai para o endereço certo.
CREATE OR REPLACE FUNCTION public.cadastro_unidade_salvar(
    p_unidade TEXT, p_nomes TEXT[], p_substituir BOOLEAN, p_emails JSONB, p_emails_excluir UUID[]
) RETURNS VOID AS $$
DECLARE
    v_chave TEXT := public.conferencia_unidade(p_unidade);
    v_item RECORD;
BEGIN
    PERFORM public.conferencia_acesso_exigir_adm();
    PERFORM public.cadastro_moradores_salvar(p_unidade, p_nomes, p_substituir);

    -- A mesma trava de quando o morador inclui um e-mail
    PERFORM pg_advisory_xact_lock(2101, hashtext(v_chave));

    DELETE FROM public.moradores_emails m
    WHERE m.unidade_chave = v_chave AND m.id = ANY (p_emails_excluir);

    -- Libera os endereços atuais dos que vão mudar, para poder trocar um pelo outro
    UPDATE public.moradores_emails m SET email = m.id || '@troca.invalid'
    WHERE m.unidade_chave = v_chave
      AND m.id IN (SELECT (i->>'id')::uuid FROM jsonb_array_elements(p_emails) i);

    FOR v_item IN
        SELECT (i.item->>'id')::uuid AS id, lower(trim(COALESCE(i.item->>'email', ''))) AS email
        FROM jsonb_array_elements(p_emails) WITH ORDINALITY i(item, ordem) ORDER BY i.ordem
    LOOP
        IF length(v_item.email) > 254 OR v_item.email !~ '^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)+$' THEN
            RAISE EXCEPTION 'o e-mail "%" não é válido. Confira se está completo.', v_item.email;
        END IF;
        IF EXISTS (SELECT 1 FROM public.moradores_emails m
                   WHERE m.unidade_chave = v_chave AND m.email = v_item.email) THEN
            RAISE EXCEPTION 'o e-mail % já está nesta unidade.', v_item.email;
        END IF;
        IF v_item.id IS NULL THEN
            -- clock_timestamp: mantém a ordem em que foram digitados
            INSERT INTO public.moradores_emails (unidade_chave, email, criado_em)
            VALUES (v_chave, v_item.email, clock_timestamp());
        ELSE
            UPDATE public.moradores_emails m SET email = v_item.email
            WHERE m.id = v_item.id AND m.unidade_chave = v_chave;
            IF NOT FOUND THEN
                RAISE EXCEPTION 'os e-mails desta unidade mudaram enquanto a janela estava aberta. Atualize a página e tente de novo.';
            END IF;
        END IF;
    END LOOP;

    IF jsonb_array_length(p_emails) > 0
       AND (SELECT count(*) FROM public.moradores_emails m WHERE m.unidade_chave = v_chave) > 20 THEN
        RAISE EXCEPTION 'são permitidos até 20 e-mails por unidade.';
    END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

-- 3. Quem pode chamar. As duas conferem se é o ADM.
REVOKE EXECUTE ON FUNCTION
    public.cadastro_moradores_com_emails(),
    public.cadastro_unidade_salvar(TEXT, TEXT[], BOOLEAN, JSONB, UUID[])
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
    public.cadastro_moradores_com_emails(),
    public.cadastro_unidade_salvar(TEXT, TEXT[], BOOLEAN, JSONB, UUID[])
TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;

-- Conferência: só contagens
SELECT count(DISTINCT unidade_chave) AS unidades_com_email, count(*) AS emails
FROM public.moradores_emails;
