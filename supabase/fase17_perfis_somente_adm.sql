-- ==================================================
-- FASE 17: Cadastro novo entra como MORADOR e só o ADM altera funções
-- ==================================================
-- 1. Quem se cadastra pela tela de login entra como MORADOR, sem acesso ao painel.
-- 2. Só um ADM ativo altera a tabela de perfis (função, ativo ou inativo).
--    O GESTOR continua vendo a lista.
--
-- Não muda o perfil de quem já está cadastrado. Pode rodar de novo sem problema.

BEGIN;

-- 0. Travas
DO $$
BEGIN
    IF to_regprocedure('public.perfil_atual()') IS NULL THEN
        RAISE EXCEPTION 'Falta a função perfil_atual (módulo de advertências). Nada foi alterado.';
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM pg_enum
        WHERE enumtypid = 'public.user_perfil'::regtype AND enumlabel = 'MORADOR'
    ) THEN
        RAISE EXCEPTION 'Falta o perfil MORADOR (fase 6). Nada foi alterado.';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.perfis WHERE perfil::text = 'ADM' AND ativo) THEN
        RAISE EXCEPTION 'Não há nenhum ADM ativo, e ninguém poderia alterar funções. Defina um ADM antes. Nada foi alterado.';
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM pg_trigger
        WHERE tgrelid = 'auth.users'::regclass AND NOT tgisinternal
          AND tgfoid = to_regprocedure('public.handle_new_user()')
    ) THEN
        RAISE EXCEPTION 'O cadastro automático de perfil é diferente do esperado. Nada foi alterado.';
    END IF;
END;
$$;

-- 1. Cadastro novo = MORADOR
ALTER TABLE public.perfis ALTER COLUMN perfil SET DEFAULT 'MORADOR';

CREATE OR REPLACE FUNCTION public.handle_new_user() RETURNS TRIGGER AS $$
BEGIN
    INSERT INTO public.perfis (id, nome, email, perfil)
    VALUES (
        NEW.id,
        COALESCE(NEW.raw_user_meta_data->>'nome', 'Novo Usuário'),
        NEW.email,
        'MORADOR'
    );
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

-- 2. Só o ADM altera
ALTER TABLE public.perfis ENABLE ROW LEVEL SECURITY;

-- Leitura: o próprio perfil e, para a equipe, a lista.
DROP POLICY IF EXISTS perfis_select_equipe ON public.perfis;
CREATE POLICY perfis_select_equipe
ON public.perfis FOR SELECT TO authenticated
USING (id = auth.uid() OR public.perfil_atual() IN ('OPERADOR', 'GESTOR', 'ADM'));

DROP POLICY IF EXISTS perfis_update_adm ON public.perfis;
CREATE POLICY perfis_update_adm
ON public.perfis FOR UPDATE TO authenticated
USING (public.perfil_atual() = 'ADM')
WITH CHECK (public.perfil_atual() = 'ADM');

-- RESTRICTIVE: vale por cima de qualquer regra antiga que ainda exista na tabela.
DROP POLICY IF EXISTS perfis_so_adm_insere ON public.perfis;
CREATE POLICY perfis_so_adm_insere
ON public.perfis AS RESTRICTIVE FOR INSERT TO anon, authenticated
WITH CHECK (public.perfil_atual() = 'ADM');

DROP POLICY IF EXISTS perfis_so_adm_altera ON public.perfis;
CREATE POLICY perfis_so_adm_altera
ON public.perfis AS RESTRICTIVE FOR UPDATE TO anon, authenticated
USING (public.perfil_atual() = 'ADM')
WITH CHECK (public.perfil_atual() = 'ADM');

DROP POLICY IF EXISTS perfis_so_adm_exclui ON public.perfis;
CREATE POLICY perfis_so_adm_exclui
ON public.perfis AS RESTRICTIVE FOR DELETE TO anon, authenticated
USING (public.perfil_atual() = 'ADM');

NOTIFY pgrst, 'reload schema';

COMMIT;

-- Conferência: quantos usuários há em cada função
SELECT perfil, ativo, count(*) AS usuarios FROM public.perfis GROUP BY perfil, ativo ORDER BY perfil, ativo;
