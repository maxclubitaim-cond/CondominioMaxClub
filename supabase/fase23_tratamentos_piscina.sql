-- ==================================================
-- FASE 23: Registro de tratamento da piscina
-- ==================================================
-- Rodar ANTES de publicar a tela.
--
-- Cria a tabela dos tratamentos (produtos usados, quem registrou, data e hora).
-- As medições continuam em limpeza_piscina. Nenhum registro existente é alterado.
-- Pode rodar de novo sem problema.

BEGIN;

DO $$
BEGIN
    IF to_regprocedure('public.perfil_atual()') IS NULL THEN
        RAISE EXCEPTION 'Falta a função perfil_atual (módulo de advertências). Nada foi alterado.';
    END IF;
END;
$$;

CREATE TABLE IF NOT EXISTS public.tratamentos_piscina (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    -- [{ "nome": "Algicida de choque", "quantidade": 500, "unidade": "ml" }]
    -- quantidade e unidade são opcionais
    produtos JSONB NOT NULL,
    operador_id UUID DEFAULT auth.uid() REFERENCES public.perfis(id),
    data_registro TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT tratamentos_piscina_produtos_ok CHECK (
        CASE WHEN jsonb_typeof(produtos) = 'array'
             THEN jsonb_array_length(produtos) BETWEEN 1 AND 100
             ELSE FALSE END
    )
);

CREATE INDEX IF NOT EXISTS tratamentos_piscina_data_idx
    ON public.tratamentos_piscina (data_registro DESC);

ALTER TABLE public.tratamentos_piscina ENABLE ROW LEVEL SECURITY;

-- A equipe lê e registra. Quem registrou, a data e a hora são preenchidos pelo banco.
REVOKE ALL ON public.tratamentos_piscina FROM anon, authenticated;
GRANT SELECT ON public.tratamentos_piscina TO authenticated;
GRANT INSERT (produtos) ON public.tratamentos_piscina TO authenticated;

DROP POLICY IF EXISTS tratamentos_piscina_equipe_le ON public.tratamentos_piscina;
CREATE POLICY tratamentos_piscina_equipe_le
ON public.tratamentos_piscina FOR SELECT TO authenticated
USING (public.perfil_atual() IN ('OPERADOR', 'GESTOR', 'ADM'));

DROP POLICY IF EXISTS tratamentos_piscina_equipe_registra ON public.tratamentos_piscina;
CREATE POLICY tratamentos_piscina_equipe_registra
ON public.tratamentos_piscina FOR INSERT TO authenticated
WITH CHECK (public.perfil_atual() IN ('OPERADOR', 'GESTOR', 'ADM'));

COMMIT;

-- Faz a tela enxergar a tabela nova na hora
NOTIFY pgrst, 'reload schema';

-- Conferência: o resultado esperado é 2
SELECT count(*) AS regras_criadas
FROM pg_policies
WHERE schemaname = 'public' AND tablename = 'tratamentos_piscina';
