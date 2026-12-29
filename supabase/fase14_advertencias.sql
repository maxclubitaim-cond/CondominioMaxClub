-- ==================================================
-- FASE 14: Módulo de Advertências
-- ==================================================
-- O banco em produção já tem este módulo, criado pelo painel. Este arquivo serve
-- para montar um banco novo. As permissões seguem a regra do app: só GESTOR e ADM.
-- Para comparar os dois: supabase/fase14_advertencias_conferencia.sql
--
-- Nomes, tipos e campos obrigatórios das colunas foram conferidos em 29/12/2026.
-- O que está marcado com [DEDUZIDO] ainda não foi confirmado no banco.

BEGIN;

-- 0. Trava: não faz nada se o módulo já existir no banco.
-- Sem ela, uma função excluir_advertencia com outro tipo de parâmetro ficaria
-- duplicada, e a exclusão pararia de funcionar no app.
DO $$
BEGIN
    IF to_regclass('public.advertencias') IS NOT NULL
       OR to_regclass('public.advertencias_exclusoes') IS NOT NULL
       OR EXISTS (
           SELECT 1 FROM pg_proc
           WHERE proname = 'excluir_advertencia' AND pronamespace = 'public'::regnamespace
       )
       OR EXISTS (SELECT 1 FROM storage.buckets WHERE id = 'advertencias-evidencias')
    THEN
        RAISE EXCEPTION 'O módulo de advertências já existe neste banco. Nada foi alterado. Use fase14_advertencias_conferencia.sql para comparar.';
    END IF;
END;
$$;

-- 1. Tabela de Advertências
-- [DEDUZIDO] os valores padrão (DEFAULT) e a referência a perfis.
CREATE TABLE public.advertencias (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    unidade TEXT NOT NULL,
    data_infracao DATE NOT NULL,                   -- o app lê no formato AAAA-MM-DD
    hora_infracao TIME NOT NULL,                   -- o app corta para HH:MM
    infracao TEXT NOT NULL,
    regimento_interno TEXT,                        -- a tela mostra "—" quando vazio
    reincidente BOOLEAN DEFAULT FALSE,
    levou_multa BOOLEAN,                           -- vazio quando não é reincidente
    multa NUMERIC(10,2),                           -- valor em R$ de registros antigos; o app só lê
    obs TEXT,
    evidencias JSONB DEFAULT '[]'::jsonb,          -- lista de caminhos no bucket
    registrado_por UUID DEFAULT auth.uid() REFERENCES public.perfis(id) ON DELETE SET NULL, -- o app não envia
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2. Cópia das advertências excluídas
-- [DEDUZIDO] os valores padrão (DEFAULT) e a referência a perfis.
CREATE TABLE public.advertencias_exclusoes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    advertencia_id TEXT NOT NULL,
    dados JSONB NOT NULL, -- a advertência inteira, como estava ao ser excluída
    justificativa TEXT NOT NULL,
    excluido_por UUID DEFAULT auth.uid() REFERENCES public.perfis(id) ON DELETE SET NULL,
    excluido_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Função auxiliar: perfil de quem está logado (NULL sem login)
-- Só é criada se ainda não existir. [DEDUZIDO] o corpo da função.
DO $$
BEGIN
    IF to_regprocedure('public.perfil_atual()') IS NULL THEN
        CREATE FUNCTION public.perfil_atual() RETURNS TEXT AS $f$
            SELECT perfil::text FROM public.perfis WHERE id = auth.uid();
        $f$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;
    END IF;
END;
$$;

-- 4. Políticas de Segurança (RLS)
-- Só GESTOR e ADM, como na rota /dashboard/advertencias.
ALTER TABLE public.advertencias ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.advertencias_exclusoes ENABLE ROW LEVEL SECURITY;

CREATE POLICY adv_select
ON public.advertencias FOR SELECT TO authenticated
USING (public.perfil_atual() IN ('GESTOR', 'ADM'));

CREATE POLICY adv_insert
ON public.advertencias FOR INSERT TO authenticated
WITH CHECK (public.perfil_atual() IN ('GESTOR', 'ADM'));

-- Sem política de UPDATE ou DELETE: a tela não edita, e a exclusão
-- passa pela função abaixo, que exige a justificativa.

CREATE POLICY adv_excl_select
ON public.advertencias_exclusoes FOR SELECT TO authenticated
USING (public.perfil_atual() IN ('GESTOR', 'ADM'));

GRANT SELECT, INSERT ON public.advertencias TO authenticated;
GRANT SELECT ON public.advertencias_exclusoes TO authenticated;

-- 5. RPC para excluir com justificativa
CREATE FUNCTION public.excluir_advertencia(
    p_id TEXT,
    p_justificativa TEXT
) RETURNS VOID AS $$
DECLARE
    a public.advertencias;
BEGIN
    -- Só GESTOR e ADM; perfil vazio também é recusado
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

    INSERT INTO public.advertencias_exclusoes (advertencia_id, dados, justificativa)
    VALUES (p_id, to_jsonb(a), trim(p_justificativa));

    DELETE FROM public.advertencias WHERE id::text = p_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

REVOKE EXECUTE ON FUNCTION public.excluir_advertencia(TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.excluir_advertencia(TEXT, TEXT) TO authenticated;

-- 6. Storage Bucket para as fotos (privado: o app pede links assinados de 1 hora)
INSERT INTO storage.buckets (id, name, public)
VALUES ('advertencias-evidencias', 'advertencias-evidencias', false);

CREATE POLICY advertencias_storage_select
ON storage.objects FOR SELECT TO authenticated
USING (
    bucket_id = 'advertencias-evidencias'
    AND public.perfil_atual() IN ('GESTOR', 'ADM')
);

CREATE POLICY advertencias_storage_insert
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
    bucket_id = 'advertencias-evidencias'
    AND public.perfil_atual() IN ('GESTOR', 'ADM')
);

-- Sem política de DELETE: o app não apaga as fotos ao excluir a advertência.

-- Atualizar cache do PostgREST
NOTIFY pgrst, 'reload schema';

COMMIT;
