-- ==================================================
-- FASE 22: O ADM adiciona e edita os usuários do painel
-- ==================================================
-- Rodar ANTES de publicar a tela.
--
-- 1. O ADM corrige o nome e o e-mail de login de qualquer usuário.
-- 2. O ADM gera uma senha provisória: diferente a cada vez, mostrada uma única vez.
--    A pessoa sai de todos os aparelhos e precisa criar a própria senha ao entrar.
-- 3. O ADM adiciona um usuário, já com a função e uma senha provisória.
-- 4. O ADM exclui um usuário. O que a pessoa registrou continua no histórico, com o nome.
-- 5. Qualquer usuário do painel troca a própria senha, informando a atual.
--
-- Não altera nenhum usuário existente. Pode rodar de novo sem problema.

BEGIN;

-- 0. Travas
DO $$
BEGIN
    IF to_regprocedure('public.perfil_atual()') IS NULL
       OR NOT EXISTS (
            SELECT 1 FROM pg_policies
            WHERE schemaname = 'public' AND tablename = 'perfis' AND policyname = 'perfis_so_adm_altera'
       ) THEN
        RAISE EXCEPTION 'Rode antes o arquivo fase17_perfis_somente_adm.sql. Nada foi alterado.';
    END IF;
    IF NOT has_table_privilege('auth.users', 'INSERT, UPDATE')
       OR NOT has_table_privilege('auth.identities', 'INSERT, UPDATE')
       OR NOT has_table_privilege('auth.identities', 'DELETE')
       OR NOT has_table_privilege('auth.sessions', 'DELETE')
       OR NOT has_table_privilege('auth.one_time_tokens', 'DELETE') THEN
        RAISE EXCEPTION 'Sem permissão para alterar as contas de login. Rode pelo SQL Editor do Supabase. Nada foi alterado.';
    END IF;
END;
$$;

-- 1. Marca de quem está com senha provisória
ALTER TABLE public.perfis ADD COLUMN IF NOT EXISTS trocar_senha BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE public.perfis ADD COLUMN IF NOT EXISTS excluido_em TIMESTAMPTZ;

-- Com senha provisória, a pessoa fica sem função no banco até criar a dela.
CREATE OR REPLACE FUNCTION public.perfil_atual() RETURNS TEXT AS $$
    SELECT perfil::text FROM public.perfis WHERE id = auth.uid() AND ativo AND NOT trocar_senha;
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

-- 2. Apoio: confere nome e e-mail e sorteia a senha. Só as funções abaixo usam.
CREATE OR REPLACE FUNCTION public.usuario_conferir_dados(p_nome TEXT, p_email TEXT)
RETURNS VOID AS $$
BEGIN
    IF length(p_nome) NOT BETWEEN 2 AND 120 THEN
        RAISE EXCEPTION 'Informe o nome (de 2 a 120 letras).';
    END IF;
    IF length(p_email) > 254 OR p_email !~ '^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)+$' THEN
        RAISE EXCEPTION 'E-mail inválido.';
    END IF;
END;
$$ LANGUAGE plpgsql SET search_path = '';

CREATE OR REPLACE FUNCTION public.usuario_sortear_senha() RETURNS TEXT AS $$
DECLARE
    -- 31 caracteres, sem os que se confundem (0 e o, 1, i e l)
    c_letras CONSTANT TEXT := 'abcdefghjkmnpqrstuvwxyz23456789';
    v_bytes BYTEA := gen_random_bytes(12);
    v_senha TEXT := '';
BEGIN
    FOR i IN 0..11 LOOP
        v_senha := v_senha || substr(c_letras, get_byte(v_bytes, i) % 31 + 1, 1);
    END LOOP;
    RETURN v_senha;
END;
$$ LANGUAGE plpgsql SET search_path = extensions, public, pg_temp;

-- 3. Nome e e-mail
CREATE OR REPLACE FUNCTION public.adm_editar_usuario(p_id UUID, p_nome TEXT, p_email TEXT)
RETURNS VOID AS $$
DECLARE
    v_nome TEXT := trim(COALESCE(p_nome, ''));
    v_email TEXT := lower(trim(COALESCE(p_email, '')));
    v_email_antigo TEXT;
BEGIN
    IF public.perfil_atual() IS DISTINCT FROM 'ADM' THEN
        RAISE EXCEPTION 'Só o ADM pode alterar usuários.';
    END IF;
    PERFORM public.usuario_conferir_dados(v_nome, v_email);

    SELECT u.email INTO v_email_antigo
    FROM auth.users u JOIN public.perfis p ON p.id = u.id
    WHERE u.id = p_id AND p.excluido_em IS NULL FOR UPDATE OF u;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Usuário não encontrado.';
    END IF;

    IF v_email IS DISTINCT FROM lower(v_email_antigo) THEN
        IF EXISTS (SELECT 1 FROM auth.users WHERE lower(email) = v_email AND id <> p_id) THEN
            RAISE EXCEPTION 'Já existe outro usuário com esse e-mail.';
        END IF;

        UPDATE auth.users SET
            email = v_email,
            email_confirmed_at = COALESCE(email_confirmed_at, now()),
            raw_user_meta_data = COALESCE(raw_user_meta_data, '{}'::jsonb) || jsonb_build_object('email', v_email),
            email_change = '',
            email_change_token_new = '',
            email_change_token_current = '',
            email_change_confirm_status = 0,
            confirmation_token = '',
            recovery_token = '',
            updated_at = now()
        WHERE id = p_id;

        UPDATE auth.identities SET
            identity_data = identity_data || jsonb_build_object('email', v_email),
            updated_at = now()
        WHERE user_id = p_id AND provider = 'email';

        -- Links já enviados ao e-mail antigo deixam de valer
        DELETE FROM auth.one_time_tokens WHERE user_id = p_id;
    END IF;

    UPDATE public.perfis SET nome = v_nome, email = v_email WHERE id = p_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

-- 4. Senha provisória
CREATE OR REPLACE FUNCTION public.adm_gerar_senha_provisoria(p_id UUID)
RETURNS TEXT AS $$
DECLARE
    v_senha TEXT := public.usuario_sortear_senha();
BEGIN
    IF public.perfil_atual() IS DISTINCT FROM 'ADM' THEN
        RAISE EXCEPTION 'Só o ADM pode gerar senha provisória.';
    END IF;
    IF p_id = auth.uid() THEN
        RAISE EXCEPTION 'Para a sua própria senha, use Alterar minha senha.';
    END IF;

    UPDATE public.perfis SET trocar_senha = TRUE WHERE id = p_id AND excluido_em IS NULL;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Usuário não encontrado.';
    END IF;

    UPDATE auth.users SET
        encrypted_password = crypt(v_senha, gen_salt('bf', 10)),
        email_confirmed_at = COALESCE(email_confirmed_at, now()),
        confirmation_token = '',
        recovery_token = '',
        updated_at = now()
    WHERE id = p_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Usuário sem conta de login.';
    END IF;

    -- Sai de todos os aparelhos, e links de recuperação pendentes deixam de valer
    DELETE FROM auth.sessions WHERE user_id = p_id;
    DELETE FROM auth.one_time_tokens WHERE user_id = p_id;

    RETURN v_senha;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = extensions, public, pg_temp;

-- 5. Adicionar usuário. O perfil nasce pelo mesmo gatilho de quem se cadastra em /login.
CREATE OR REPLACE FUNCTION public.adm_criar_usuario(p_nome TEXT, p_email TEXT, p_perfil TEXT)
RETURNS TEXT AS $$
DECLARE
    v_nome TEXT := trim(COALESCE(p_nome, ''));
    v_email TEXT := lower(trim(COALESCE(p_email, '')));
    v_senha TEXT := public.usuario_sortear_senha();
    v_id UUID := gen_random_uuid();
BEGIN
    IF public.perfil_atual() IS DISTINCT FROM 'ADM' THEN
        RAISE EXCEPTION 'Só o ADM pode adicionar usuários.';
    END IF;
    PERFORM public.usuario_conferir_dados(v_nome, v_email);
    IF p_perfil IS NULL OR p_perfil NOT IN ('OPERADOR', 'GESTOR', 'ADM') THEN
        RAISE EXCEPTION 'Escolha a função do usuário.';
    END IF;
    IF EXISTS (SELECT 1 FROM auth.users WHERE lower(email) = v_email) THEN
        RAISE EXCEPTION 'Já existe um usuário com esse e-mail.';
    END IF;

    INSERT INTO auth.users (
        instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
        raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
        -- o serviço de login não aceita estas colunas vazias (NULL)
        confirmation_token, recovery_token, email_change, email_change_token_new
    ) VALUES (
        '00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated',
        v_email, crypt(v_senha, gen_salt('bf', 10)), now(),
        '{"provider": "email", "providers": ["email"]}'::jsonb,
        jsonb_build_object('sub', v_id, 'nome', v_nome, 'email', v_email, 'email_verified', true, 'phone_verified', false),
        now(), now(), '', '', '', ''
    );
    INSERT INTO auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    VALUES (
        v_id::text, v_id,
        jsonb_build_object('sub', v_id, 'nome', v_nome, 'email', v_email, 'email_verified', true, 'phone_verified', false),
        'email', now(), now(), now()
    );

    UPDATE public.perfis
    SET perfil = p_perfil::public.user_perfil, ativo = TRUE, trocar_senha = TRUE
    WHERE id = v_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'O perfil não foi criado. Nada foi gravado.';
    END IF;

    RETURN v_senha;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = extensions, public, pg_temp;

-- 6. Excluir usuário. Some da tela e perde o login, e o e-mail fica livre para outro cadastro.
--    A linha em perfis fica, sem e-mail e sem função, porque o histórico (encomendas, rondas,
--    manutenção, estoque...) aponta para ela para mostrar quem registrou.
CREATE OR REPLACE FUNCTION public.adm_excluir_usuario(p_id UUID)
RETURNS VOID AS $$
DECLARE
    v_email TEXT := 'excluido-' || p_id || '@excluido.invalid';
BEGIN
    IF public.perfil_atual() IS DISTINCT FROM 'ADM' THEN
        RAISE EXCEPTION 'Só o ADM pode excluir usuários.';
    END IF;
    IF p_id = auth.uid() THEN
        RAISE EXCEPTION 'Você não pode excluir o seu próprio usuário.';
    END IF;

    UPDATE public.perfis
    SET excluido_em = now(), ativo = FALSE, perfil = 'MORADOR', email = v_email, trocar_senha = FALSE
    WHERE id = p_id AND excluido_em IS NULL;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Usuário não encontrado (talvez já tenha sido excluído).';
    END IF;

    UPDATE auth.users SET
        email = v_email,
        encrypted_password = crypt(encode(gen_random_bytes(32), 'hex'), gen_salt('bf', 10)),
        raw_user_meta_data = '{}'::jsonb,
        email_change = '',
        email_change_token_new = '',
        email_change_token_current = '',
        email_change_confirm_status = 0,
        confirmation_token = '',
        recovery_token = '',
        banned_until = '2999-01-01',
        updated_at = now()
    WHERE id = p_id;
    DELETE FROM auth.identities WHERE user_id = p_id;
    DELETE FROM auth.sessions WHERE user_id = p_id;
    DELETE FROM auth.one_time_tokens WHERE user_id = p_id;

    -- Para de receber notificações
    IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'push_subscriptions' AND column_name = 'user_id'
    ) THEN
        EXECUTE 'DELETE FROM public.push_subscriptions WHERE user_id::text = $1' USING p_id::text;
    END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = extensions, public, pg_temp;

-- 7. A própria pessoa troca a senha
CREATE OR REPLACE FUNCTION public.trocar_minha_senha(p_atual TEXT, p_nova TEXT)
RETURNS VOID AS $$
DECLARE
    v_hash TEXT;
BEGIN
    SELECT u.encrypted_password INTO v_hash
    FROM auth.users u JOIN public.perfis p ON p.id = u.id
    WHERE u.id = auth.uid() AND p.ativo FOR UPDATE OF u;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Entre no painel de novo para trocar a senha.';
    END IF;
    IF COALESCE(v_hash, '') = '' OR crypt(COALESCE(p_atual, ''), v_hash) IS DISTINCT FROM v_hash THEN
        RAISE EXCEPTION 'A senha atual não confere.';
    END IF;
    IF length(COALESCE(p_nova, '')) < 8 THEN
        RAISE EXCEPTION 'A senha nova precisa ter pelo menos 8 caracteres.';
    END IF;
    IF octet_length(p_nova) > 72 THEN
        RAISE EXCEPTION 'A senha nova é longa demais.';
    END IF;
    IF p_nova = p_atual THEN
        RAISE EXCEPTION 'A senha nova precisa ser diferente da atual.';
    END IF;

    UPDATE auth.users SET
        encrypted_password = crypt(p_nova, gen_salt('bf', 10)),
        recovery_token = '',
        updated_at = now()
    WHERE id = auth.uid();
    UPDATE public.perfis SET trocar_senha = FALSE WHERE id = auth.uid();

    -- Continua neste aparelho e sai dos outros
    DELETE FROM auth.sessions
    WHERE user_id = auth.uid() AND id::text IS DISTINCT FROM (auth.jwt() ->> 'session_id');
    DELETE FROM auth.one_time_tokens WHERE user_id = auth.uid();
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = extensions, public, pg_temp;

REVOKE ALL ON FUNCTION public.usuario_conferir_dados(TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.usuario_sortear_senha() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.adm_criar_usuario(TEXT, TEXT, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.adm_editar_usuario(UUID, TEXT, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.adm_gerar_senha_provisoria(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.adm_excluir_usuario(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.trocar_minha_senha(TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.adm_criar_usuario(TEXT, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.adm_editar_usuario(UUID, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.adm_gerar_senha_provisoria(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.adm_excluir_usuario(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.trocar_minha_senha(TEXT, TEXT) TO authenticated;

-- 8. Funções antigas, que o app não usa mais e as de cima substituem
DO $$
DECLARE
    f TEXT;
BEGIN
    FOREACH f IN ARRAY ARRAY[
        'public.admin_reset_password(uuid, text)',
        'public.admin_create_resident(text, text)',
        'public.admin_confirm_user_email(uuid)'
    ] LOOP
        IF to_regprocedure(f) IS NOT NULL THEN
            EXECUTE 'REVOKE ALL ON FUNCTION ' || f || ' FROM PUBLIC, anon, authenticated';
        END IF;
    END LOOP;
END;
$$;

NOTIFY pgrst, 'reload schema';

COMMIT;

-- Conferência: deve mostrar 5
SELECT count(*) AS funcoes_criadas
FROM pg_proc
WHERE pronamespace = 'public'::regnamespace
  AND proname IN ('adm_criar_usuario', 'adm_editar_usuario', 'adm_gerar_senha_provisoria', 'adm_excluir_usuario', 'trocar_minha_senha');
