-- ==================================================
-- FASE 26: Fale com a Gestão
-- ==================================================
-- Rodar ANTES de publicar a tela.
--
-- Usa a tabela sugestoes, que já existe: acrescenta o tipo (reclamação ou
-- sugestão) e aumenta o texto para 1000 letras. As mensagens antigas
-- continuam lá e ficam marcadas como sugestão.
-- Qualquer pessoa envia; só GESTOR e ADM leem, marcam como lida e apagam.
-- Pode rodar de novo sem problema.

BEGIN;

DO $$
DECLARE
    r RECORD;
BEGIN
    IF to_regprocedure('public.perfil_atual()') IS NULL OR to_regclass('public.sugestoes') IS NULL THEN
        RAISE EXCEPTION 'Falta a função perfil_atual ou a tabela sugestoes. Nada foi alterado.';
    END IF;

    -- As regras de acesso são refeitas por inteiro mais abaixo
    FOR r IN SELECT policyname FROM pg_policies
             WHERE schemaname = 'public' AND tablename = 'sugestoes' LOOP
        EXECUTE format('DROP POLICY %I ON public.sugestoes', r.policyname);
    END LOOP;

    -- Tira o limite antigo de 300 letras, qualquer que seja o nome dele
    FOR r IN SELECT c.conname FROM pg_constraint c
             WHERE c.conrelid = 'public.sugestoes'::regclass AND c.contype = 'c'
               AND pg_get_constraintdef(c.oid) ILIKE '%length%texto%' LOOP
        EXECUTE format('ALTER TABLE public.sugestoes DROP CONSTRAINT %I', r.conname);
    END LOOP;
END;
$$;

ALTER TABLE public.sugestoes ALTER COLUMN texto TYPE TEXT;
ALTER TABLE public.sugestoes ADD CONSTRAINT sugestoes_texto_tamanho CHECK (char_length(texto) <= 1000);

ALTER TABLE public.sugestoes ADD COLUMN IF NOT EXISTS tipo TEXT NOT NULL DEFAULT 'SUGESTAO';
ALTER TABLE public.sugestoes DROP CONSTRAINT IF EXISTS sugestoes_tipo_ok;
ALTER TABLE public.sugestoes ADD CONSTRAINT sugestoes_tipo_ok CHECK (tipo IN ('RECLAMACAO', 'SUGESTAO'));

ALTER TABLE public.sugestoes ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.sugestoes FROM PUBLIC, anon, authenticated;
GRANT INSERT (unidade, tipo, texto) ON public.sugestoes TO anon, authenticated;
GRANT SELECT, DELETE ON public.sugestoes TO authenticated;
GRANT UPDATE (lido) ON public.sugestoes TO authenticated;

-- Unidades: 011 a 016 e, do 1º ao 9º andar, 01 a 11 (igual a src/utils/unidades.js)
CREATE POLICY sugestoes_qualquer_um_envia
ON public.sugestoes FOR INSERT TO anon, authenticated
WITH CHECK (unidade ~ '^(01[1-6]|[1-9](0[1-9]|1[01]))$' AND btrim(texto) <> '');

CREATE POLICY sugestoes_gestao_le
ON public.sugestoes FOR SELECT TO authenticated
USING (public.perfil_atual() IN ('GESTOR', 'ADM'));

CREATE POLICY sugestoes_gestao_marca_lida
ON public.sugestoes FOR UPDATE TO authenticated
USING (public.perfil_atual() IN ('GESTOR', 'ADM'))
WITH CHECK (public.perfil_atual() IN ('GESTOR', 'ADM'));

CREATE POLICY sugestoes_gestao_apaga
ON public.sugestoes FOR DELETE TO authenticated
USING (public.perfil_atual() IN ('GESTOR', 'ADM'));

COMMIT;

-- Faz a tela enxergar a coluna nova na hora
NOTIFY pgrst, 'reload schema';

-- Conferência: o resultado esperado é 4
SELECT count(*) AS regras_criadas
FROM pg_policies
WHERE schemaname = 'public' AND tablename = 'sugestoes';
