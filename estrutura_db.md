# Estrutura do Banco de Dados: MaxClubItaim-v2

Este documento detalha as tabelas, tipos e relacionamentos do sistema.

## Tabelas Principais

### 1. `perfis`
Armazena informações dos usuários administrativos e também dos moradores.
- `id`: UUID (FK auth.users)
- `nome`: TEXT
- `perfil`: ENUM ('OPERADOR', 'GESTOR', 'ADM', 'MORADOR')
- `ativo`: BOOLEAN
- `primeiro_acesso`: BOOLEAN (Controla o fluxo de troca de senha inicial)

### 2. `locais`
Controle de acessos e senhas.
- `id`: UUID
- `nome`: TEXT
- `senha_atual`: TEXT

### 3. `agenda`
Eventos do condomínio.
- `data`: DATE
- `hora`: TIME
- `titulo`: TEXT
- `local`: TEXT

### 4. `limpeza_registros` & `locais_limpeza`
Controle de rotinas de higienização.
- `local_id`: FK locais_limpeza
- `nome_operador`: TEXT
- `proxima_limpeza`: DATE

### 5. `sugestoes`
Mensagens do Fale com a Gestão (página inicial).
- `unidade`: TEXT
- `tipo`: TEXT (RECLAMACAO ou SUGESTAO)
- `texto`: TEXT (max 1000)
- `lido`: BOOLEAN

### 6. `achados_perdidos`
- `item`: TEXT
- `retirado`: BOOLEAN
- `imagem_url`: TEXT

### 7. `vagas` & `sorteio_historico`
Gestão de estacionamento.
- `numero`: TEXT
- `subsolo`: INTEGER
- `unidade_dona`: TEXT

### 8. `salao_checklist`
Registro de conformidade após eventos.
- `unidade`: TEXT
- `aderencia`: FLOAT
- `respostas`: JSONB

### 9. `solicitacoes_pulseiras`
Solicitação de convites para piscina.
- `unidade`: TEXT
- `quantidade`: INTEGER (Limite de 2)
- `data_uso`: DATE
- `status`: TEXT ('PENDENTE', 'ENTREGUE')
- `created_at`: TIMESTAMPTZ

### 10. `pwa_subscriptions`
Armazena as assinaturas de WebPush para notificações.
- `id`: UUID (PK)
- `user_id`: UUID (FK auth.users)
- `subscription`: JSONB
- `created_at`: TIMESTAMPTZ

### 11. `empreendedores`
Registro de serviços e produtos oferecidos por moradores.
- `id`: UUID (PK)
- `nome`: TEXT
- `unidade`: TEXT
- `tipo_servico`: TEXT
- `descricao`: TEXT (max 500)
- `fotos`: TEXT[]
- `created_at`: TIMESTAMPTZ

### 12. `manutencao_registros` [NOVO]
Histórico de manutenções preventivas e corretivas.
- `id`: UUID (PK)
- `area_nome`: TEXT (Nome livre ou vindo de manutencao_areas)
- `responsavel_tecnico`: TEXT
- `descricao`: TEXT
- `observacoes`: TEXT
- `fotos_antes`: JSONB (Array de URLs)
- `fotos_depois`: JSONB (Array de URLs)
- `realizado_por`: UUID (FK perfis)
- `data_manutencao`: TIMESTAMPTZ
- `created_at`: TIMESTAMPTZ

### 13. `manutencao_areas` [NOVO]
Sugestões de áreas para o formulário de manutenção.
- `id`: UUID (PK)
- `nome`: TEXT
- `ativo`: BOOLEAN

### 14. `limpeza_piscina` [NOVO]
Medições da piscina. Os tratamentos ficam em `tratamentos_piscina`.
- `id`: UUID (PK)
- `ph`: NUMERIC
- `cloro`: NUMERIC
- `alcalinidade`: NUMERIC
- `fotos_antes`: JSONB (Array de URLs). Guarda as fotos da medição
- `fotos_depois`: JSONB (Array de URLs). Só nos registros antigos; vazio nas medições novas
- `operador_id`: UUID (FK perfis)
- `data_registro`: TIMESTAMPTZ
- `created_at`: TIMESTAMPTZ

### 14b. `tratamentos_piscina` [NOVO]
Tratamentos da piscina (`supabase/fase23_tratamentos_piscina.sql`).
- `id`: UUID (PK)
- `produtos`: JSONB (Array de `{ nome, quantidade?, unidade? }`)
- `operador_id`: UUID (FK perfis, preenchido pelo banco)
- `data_registro`: TIMESTAMPTZ (preenchido pelo banco)

### 15. `configuracoes_sistema` [NOVO]
Tabela genérica de chave-valor para configurações dinâmicas do sistema.
- `chave`: TEXT (PK)
- `valor`: TEXT
- `updated_at`: TIMESTAMPTZ

### 16. `locais_ronda` [NOVO]
Pontos de verificação da ronda predial.
- `id`: UUID (PK)
- `nome`: TEXT
- `ordem`: INTEGER
- `ativo`: BOOLEAN
- `created_at`: TIMESTAMPTZ

### 17. `ronda_registros` [NOVO]
Registros individuais de cada ponto verificado na ronda.
- `id`: UUID (PK)
- `local_ronda_id`: UUID (FK locais_ronda)
- `operador_id`: UUID (FK perfis)
- `status_ok`: BOOLEAN
- `relato`: TEXT
- `foto_url`: TEXT
- `created_at`: TIMESTAMPTZ

## Tipos Customizados
- `user_perfil`: ENUM ('OPERADOR', 'GESTOR', 'ADM')

## Triggers
- `on_auth_user_created`: Cria automaticamente um perfil na tabela `perfis` quando um novo usuário se registra no Supabase Auth.
