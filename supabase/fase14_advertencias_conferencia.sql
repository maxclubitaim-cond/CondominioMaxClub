-- ==================================================
-- FASE 14: Conferência do módulo de Advertências
-- ==================================================
-- SÓ LEITURA: é um único SELECT, não altera nada.
-- Compara o banco real com o que está em fase14_advertencias.sql.
--
-- Como usar: no painel do Supabase, abra o SQL Editor, cole este arquivo e clique em Run.
-- Coluna "situacao":
--   IGUAL        o banco e a migração batem
--   DIFERENTE    existe, mas com outro tipo ou configuração
--   FALTA        está na migração, mas não existe no banco com esse nome
--   SÓ NO BANCO  existe no banco e não está na migração
--   CONFERIR     leia o texto em "no_banco" e compare com a migração
-- Uma política "ALL" no banco vale por SELECT, INSERT, UPDATE e DELETE juntas.

WITH esperado (tipo, item, valor) AS (
    VALUES
        ('1. coluna', 'advertencias.id', 'uuid, obrigatória'),
        ('1. coluna', 'advertencias.unidade', 'text, obrigatória'),
        ('1. coluna', 'advertencias.data_infracao', 'date, obrigatória'),
        ('1. coluna', 'advertencias.hora_infracao', 'time without time zone, obrigatória'),
        ('1. coluna', 'advertencias.infracao', 'text, obrigatória'),
        ('1. coluna', 'advertencias.regimento_interno', 'text, opcional'),
        ('1. coluna', 'advertencias.reincidente', 'boolean, opcional'),
        ('1. coluna', 'advertencias.levou_multa', 'boolean, opcional'),
        ('1. coluna', 'advertencias.multa', 'numeric(10,2), opcional'),
        ('1. coluna', 'advertencias.obs', 'text, opcional'),
        ('1. coluna', 'advertencias.evidencias', 'jsonb, opcional'),
        ('1. coluna', 'advertencias.registrado_por', 'uuid, opcional'),
        ('1. coluna', 'advertencias.created_at', 'timestamp with time zone, opcional'),
        ('1. coluna', 'advertencias_exclusoes.id', 'uuid, obrigatória'),
        ('1. coluna', 'advertencias_exclusoes.advertencia_id', 'text, obrigatória'),
        ('1. coluna', 'advertencias_exclusoes.dados', 'jsonb, obrigatória'),
        ('1. coluna', 'advertencias_exclusoes.justificativa', 'text, obrigatória'),
        ('1. coluna', 'advertencias_exclusoes.excluido_por', 'uuid, opcional'),
        ('1. coluna', 'advertencias_exclusoes.excluido_em', 'timestamp with time zone, obrigatória'),
        ('2. RLS', 'advertencias', 'ligado'),
        ('2. RLS', 'advertencias_exclusoes', 'ligado'),
        ('3. política', 'advertencias: SELECT', NULL),
        ('3. política', 'advertencias: INSERT', NULL),
        ('3. política', 'advertencias_exclusoes: SELECT', NULL),
        ('3. política', 'fotos: SELECT', NULL),
        ('3. política', 'fotos: INSERT', NULL),
        ('4. função', 'excluir_advertencia(p_id text, p_justificativa text)', 'retorna void, SECURITY DEFINER, anon não executa'),
        ('5. bucket', 'advertencias-evidencias', 'privado')
),
no_banco (tipo, item, valor) AS (
    SELECT '1. coluna', c.relname || '.' || a.attname,
           format_type(a.atttypid, a.atttypmod) || CASE WHEN a.attnotnull THEN ', obrigatória' ELSE ', opcional' END
    FROM pg_class c
    JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
    WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p') AND c.relname LIKE 'advertencia%'
    UNION ALL
    SELECT '1. valor padrão', c.relname || '.' || a.attname, pg_get_expr(d.adbin, d.adrelid)
    FROM pg_attrdef d
    JOIN pg_class c ON c.oid = d.adrelid
    JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum = d.adnum
    WHERE c.relnamespace = 'public'::regnamespace AND c.relname LIKE 'advertencia%'
    UNION ALL
    SELECT '1. restrição', c.relname || '.' || k.conname, pg_get_constraintdef(k.oid)
    FROM pg_constraint k
    JOIN pg_class c ON c.oid = k.conrelid
    WHERE c.relnamespace = 'public'::regnamespace AND c.relname LIKE 'advertencia%' AND k.contype IN ('p', 'u', 'f', 'c')
    UNION ALL
    SELECT '2. RLS', c.relname, CASE WHEN c.relrowsecurity THEN 'ligado' ELSE 'desligado' END
    FROM pg_class c
    WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p') AND c.relname LIKE 'advertencia%'
    UNION ALL
    SELECT '3. política',
           CASE WHEN p.schemaname = 'storage' THEN 'fotos' ELSE p.tablename END || ': ' || p.cmd,
           string_agg(concat_ws(E'\n', p.policyname, 'papéis: ' || array_to_string(p.roles, ', '),
                                'USING ' || p.qual, 'WITH CHECK ' || p.with_check), E'\n\n' ORDER BY p.policyname)
    FROM pg_policies p
    WHERE (p.schemaname = 'public' AND p.tablename LIKE 'advertencia%')
       OR (p.schemaname = 'storage' AND p.tablename = 'objects'
           AND (concat(p.qual, p.with_check) LIKE '%advertencia%'
                OR concat(p.qual, p.with_check) NOT LIKE '%bucket_id%')) -- vale para todos os buckets
    GROUP BY 1, 2
    UNION ALL
    SELECT '4. função', f.proname || '(' || pg_get_function_identity_arguments(f.oid) || ')',
           'retorna ' || pg_get_function_result(f.oid)
           || CASE WHEN f.prosecdef THEN ', SECURITY DEFINER' ELSE ', SECURITY INVOKER' END
           || CASE WHEN has_function_privilege('anon', f.oid, 'EXECUTE') THEN ', anon executa' ELSE ', anon não executa' END
    FROM pg_proc f
    WHERE f.pronamespace = 'public'::regnamespace AND f.proname = 'excluir_advertencia'
    UNION ALL
    SELECT '4. função (corpo)', f.proname || '(' || pg_get_function_identity_arguments(f.oid) || ')', pg_get_functiondef(f.oid)
    FROM pg_proc f
    WHERE f.pronamespace = 'public'::regnamespace AND f.proname IN ('excluir_advertencia', 'perfil_atual')
    UNION ALL
    SELECT '5. bucket', b.id, CASE WHEN b.public THEN 'público' ELSE 'privado' END
    FROM storage.buckets b
    WHERE b.id LIKE 'advertencia%'
    UNION ALL
    SELECT '6. acesso', g.table_name || ': ' || g.grantee, string_agg(g.privilege_type, ', ' ORDER BY g.privilege_type)
    FROM information_schema.role_table_grants g
    WHERE g.table_schema = 'public' AND g.table_name LIKE 'advertencia%' AND g.grantee IN ('PUBLIC', 'anon', 'authenticated')
    GROUP BY 1, 2
)
SELECT
    COALESCE(e.tipo, b.tipo) AS tipo,
    COALESCE(e.item, b.item) AS item,
    CASE
        WHEN b.item IS NULL THEN 'FALTA'
        WHEN b.tipo IN ('1. valor padrão', '1. restrição', '4. função (corpo)', '6. acesso') THEN 'CONFERIR'
        WHEN e.item IS NULL THEN 'SÓ NO BANCO'
        WHEN e.valor IS NULL THEN 'CONFERIR'
        WHEN e.valor = b.valor THEN 'IGUAL'
        ELSE 'DIFERENTE'
    END AS situacao,
    e.valor AS na_migracao,
    b.valor AS no_banco
FROM esperado e
FULL JOIN no_banco b ON b.tipo = e.tipo AND b.item = e.item
ORDER BY 1, 2;
