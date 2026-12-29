-- ==================================================
-- FASE 14: Módulo de Advertências
-- ==================================================
-- ATENÇÃO: este arquivo foi DEDUZIDO do código do app, sem consultar o banco.
-- O banco em produção provavelmente já tem esta estrutura, criada pelo painel.
-- Antes de usar, compare com o banco real: supabase/fase14_advertencias_conferencia.sql
--
-- Marcações:
--   [CÓDIGO]   o app usa este nome ou comportamento
--   [DEDUZIDO] escolha feita a partir de indícios; o banco real pode ser diferente

BEGIN;

-- 0. Trava: não faz nada se o módulo já existir no banco.
-- Sem ela, uma função excluir_advertencia com outro tipo de parâmetro ficaria
-- duplicada, e a exclusão pararia de funcionar no app.
DO $$
BEGIN
    IF to_regclass('public.advertencias') IS NOT NULL
       OR to_regclass('public.advertencias_excluidas') IS NOT NULL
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
-- [CÓDIGO] nomes das colunas. [DEDUZIDO] tipos, NOT NULL e valores padrão.
CREATE TABLE public.advertencias (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(), -- [DEDUZIDO] UUID, como no resto da pasta
    unidade TEXT NOT NULL,
    data_infracao DATE NOT NULL,                   -- o app lê no formato AAAA-MM-DD
    hora_infracao TIME NOT NULL,                   -- o app corta para HH:MM
    infracao TEXT NOT NULL,
    regimento_interno TEXT,                        -- [DEDUZIDO] aceita vazio: a tela mostra "—"
    reincidente BOOLEAN NOT NULL DEFAULT FALSE,
    levou_multa BOOLEAN,                           -- vazio quando não é reincidente
    multa NUMERIC(10,2),                           -- valor em R$ de registros antigos; o app só lê
    obs TEXT,
    evidencias JSONB DEFAULT '[]'::jsonb,          -- [DEDUZIDO] lista de caminhos no bucket; poderia ser TEXT[]
    created_at TIMESTAMPTZ DEFAULT NOW()           -- só aparece em AdminConsultarAdvertencia.jsx, fora de uso
);

-- 2. Cópia das advertências excluídas
-- [CÓDIGO] a tela avisa que "uma cópia fica registrada com esta justificativa".
-- [DEDUZIDO] nome da tabela e todas as colunas.
CREATE TABLE public.advertencias_excluidas (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    advertencia_id TEXT NOT NULL,
    dados JSONB NOT NULL, -- a advertência inteira, como estava ao ser excluída
    justificativa TEXT NOT NULL,
    excluido_por UUID REFERENCES public.perfis(id) ON DELETE SET NULL,
    excluido_em TIMESTAMPTZ DEFAULT NOW()
);

-- 3. Políticas de Segurança (RLS)
-- [CÓDIGO] a rota /dashboard/advertencias só abre para GESTOR e ADM.
-- [DEDUZIDO] que o banco aplica a mesma regra.
ALTER TABLE public.advertencias ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.advertencias_excluidas ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Gestão pode ler advertencias"
ON public.advertencias FOR SELECT TO authenticated
USING (EXISTS (SELECT 1 FROM public.perfis WHERE id = auth.uid() AND perfil IN ('GESTOR', 'ADM')));

CREATE POLICY "Gestão pode registrar advertencias"
ON public.advertencias FOR INSERT TO authenticated
WITH CHECK (EXISTS (SELECT 1 FROM public.perfis WHERE id = auth.uid() AND perfil IN ('GESTOR', 'ADM')));

-- [DEDUZIDO] Sem política de UPDATE ou DELETE: a tela não edita, e a exclusão
-- passa pela função abaixo, que exige a justificativa.

CREATE POLICY "Gestão pode ler advertencias excluidas"
ON public.advertencias_excluidas FOR SELECT TO authenticated
USING (EXISTS (SELECT 1 FROM public.perfis WHERE id = auth.uid() AND perfil IN ('GESTOR', 'ADM')));

GRANT SELECT, INSERT ON public.advertencias TO authenticated;
GRANT SELECT ON public.advertencias_excluidas TO authenticated;

-- 4. RPC para excluir com justificativa
-- [CÓDIGO] nome da função e dos parâmetros; o app envia p_id como texto.
-- [DEDUZIDO] p_id TEXT, o retorno e todo o corpo da função.
CREATE FUNCTION public.excluir_advertencia(
    p_id TEXT,
    p_justificativa TEXT
) RETURNS VOID AS $$
DECLARE
    v_advertencia public.advertencias%ROWTYPE;
BEGIN
    -- 0. Verifica permissão
    IF NOT EXISTS (SELECT 1 FROM public.perfis WHERE id = auth.uid() AND perfil IN ('GESTOR', 'ADM')) THEN
        RAISE EXCEPTION 'Acesso negado. Apenas Gestores ou ADMs podem excluir advertências.';
    END IF;

    -- 1. Mesma regra da tela: mínimo de 5 caracteres
    IF char_length(trim(COALESCE(p_justificativa, ''))) < 5 THEN
        RAISE EXCEPTION 'Informe a justificativa da exclusão (mín. 5 caracteres).';
    END IF;

    -- 2. Exclui e guarda a cópia na mesma transação
    DELETE FROM public.advertencias
    WHERE id::text = p_id
    RETURNING * INTO v_advertencia;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Advertência não encontrada.';
    END IF;

    INSERT INTO public.advertencias_excluidas (advertencia_id, dados, justificativa, excluido_por)
    VALUES (p_id, to_jsonb(v_advertencia), trim(p_justificativa), auth.uid());
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

REVOKE EXECUTE ON FUNCTION public.excluir_advertencia(TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.excluir_advertencia(TEXT, TEXT) TO authenticated;

-- 5. Storage Bucket para as fotos
-- [CÓDIGO] nome do bucket. [DEDUZIDO] privado, porque o app pede links assinados de 1 hora.
INSERT INTO storage.buckets (id, name, public)
VALUES ('advertencias-evidencias', 'advertencias-evidencias', false);

CREATE POLICY "Gestão pode ver evidencias de advertencias"
ON storage.objects FOR SELECT TO authenticated
USING (
    bucket_id = 'advertencias-evidencias'
    AND EXISTS (SELECT 1 FROM public.perfis WHERE id = auth.uid() AND perfil IN ('GESTOR', 'ADM'))
);

CREATE POLICY "Gestão pode enviar evidencias de advertencias"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
    bucket_id = 'advertencias-evidencias'
    AND EXISTS (SELECT 1 FROM public.perfis WHERE id = auth.uid() AND perfil IN ('GESTOR', 'ADM'))
);

-- [DEDUZIDO] Sem política de DELETE: o app não apaga as fotos ao excluir a advertência.

-- Atualizar cache do PostgREST
NOTIFY pgrst, 'reload schema';

COMMIT;
