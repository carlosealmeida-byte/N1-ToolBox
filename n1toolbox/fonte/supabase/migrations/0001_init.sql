-- N1 Toolbox — schema inicial (PostgreSQL / Supabase)
create extension if not exists vector;
create extension if not exists pg_trgm;

-- Tipos ----------------------------------------------------------------
create type data_source as enum ('salesforce_api','salesforce_page','jira_api','jira_page','import','manual','ai_suggestion');
create type confidence_level as enum ('confirmed','hypothesis');
create type article_status as enum ('pending_review','approved','rejected','inactive');
create type rule_level as enum ('required','recommended','conditional');
create type integration_status as enum ('not_configured','connected','error','revoked');
create type import_status as enum ('pending','running','paused','done','failed');

-- Pessoas ----------------------------------------------------------------
create table profiles (
  id uuid primary key references auth.users on delete cascade,
  full_name text,
  role text not null default 'analyst' check (role in ('analyst','admin')),
  team_id uuid,
  created_at timestamptz not null default now()
);

-- Chamados ----------------------------------------------------------------
create table tickets (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references profiles(id),
  team_id uuid,
  external_id text,                -- ID/CaseNumber Salesforce
  subject text,
  description text,
  marketplace text,
  category text,
  status text,
  investigation text,
  root_cause text,
  solution text,
  solution_confidence confidence_level,
  external_url text,
  source data_source not null,
  raw jsonb not null default '{}',  -- dados originais preservados
  opened_at timestamptz,
  created_at timestamptz not null default now(),
  unique (owner_id, source, external_id)
);
create index tickets_text_idx on tickets using gin ((coalesce(subject,'') || ' ' || coalesce(description,'')) gin_trgm_ops);

create table ticket_comments (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references tickets on delete cascade,
  author text,
  body text not null,
  kind text not null default 'comment' check (kind in ('comment','history','investigation')),
  created_at timestamptz
);

-- Jira ----------------------------------------------------------------
create table jira_issues (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references profiles(id),
  team_id uuid,
  issue_key text not null,
  title text,
  description text,
  issue_type text,
  status text,
  priority text,
  root_cause text,
  solution text,
  fix_version text,
  related_keys text[] default '{}',
  external_url text,
  source data_source not null,
  raw jsonb not null default '{}',
  created_at timestamptz not null default now(),
  unique (owner_id, issue_key)
);

create table ticket_issue_links (
  ticket_id uuid references tickets on delete cascade,
  issue_id uuid references jira_issues on delete cascade,
  confidence confidence_level not null default 'hypothesis',
  primary key (ticket_id, issue_id)
);

-- Base de conhecimento ----------------------------------------------------
create table kb_articles (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references profiles(id),
  team_id uuid,
  status article_status not null default 'pending_review',
  current_version int not null default 1,
  created_at timestamptz not null default now()
);

create table kb_article_versions (
  article_id uuid references kb_articles on delete cascade,
  version int not null,
  title text not null,
  problem text, symptoms text, root_cause text,
  investigation text, solution text,
  solution_confidence confidence_level not null default 'hypothesis',
  marketplace text, category text,
  edited_by uuid references profiles(id),
  created_at timestamptz not null default now(),
  primary key (article_id, version)
);

create table kb_article_sources (
  article_id uuid references kb_articles on delete cascade,
  ticket_id uuid references tickets on delete set null,
  issue_id uuid references jira_issues on delete set null
);

create table embeddings (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null check (entity_type in ('ticket','jira_issue','kb_article')),
  entity_id uuid not null,
  chunk text not null,
  embedding vector(1024),
  created_at timestamptz not null default now()
);
create index on embeddings using hnsw (embedding vector_cosine_ops);

-- Ferramentas ----------------------------------------------------------------
create table template_categories (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references profiles(id),
  name text not null
);

create table message_templates (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references profiles(id),
  team_id uuid,
  category_id uuid references template_categories,
  title text not null,
  body text not null,              -- variáveis no formato {{nome_variavel}}
  active boolean not null default true,
  updated_at timestamptz not null default now()
);

create table sheet_models (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  version int not null default 1,
  definition jsonb not null,       -- colunas, obrigatoriedade, tipos (ver packages/core/sheet-validator.ts)
  active boolean not null default true,
  created_by uuid references profiles(id),
  created_at timestamptz not null default now()
);

-- Validação N2 ----------------------------------------------------------------
create table n2_rules (
  id uuid primary key default gen_random_uuid(),
  label text not null,
  guidance text,
  level rule_level not null,
  condition jsonb,                 -- ex.: {"marketplace":["Mercado Livre"],"category":["Pedidos"]}
  active boolean not null default true,
  sort_order int not null default 0
);

create table n2_validations (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references profiles(id),
  ticket_id uuid references tickets,
  result jsonb not null,           -- regras atendidas/pendentes
  approved boolean not null,
  created_at timestamptz not null default now()
);

create table n2_return_reasons (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references profiles(id),
  ticket_external_id text,
  reason text not null,
  details text,
  rule_id uuid references n2_rules,
  created_at timestamptz not null default now()
);

-- Diagnóstico ----------------------------------------------------------------
create table diagnostic_procedures (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  symptoms text, initial_checks text, investigation_steps text,
  required_data text, expected_evidence text, escalate_when text,
  related_article_ids uuid[] default '{}',
  related_issue_keys text[] default '{}',
  active boolean not null default true
);

-- Importações, integrações, auditoria ------------------------------------
create table imports (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references profiles(id),
  file_name text not null,
  file_type text not null check (file_type in ('xlsx','csv','pdf')),
  target text not null check (target in ('tickets','jira_issues')),
  field_mapping jsonb not null default '{}',
  status import_status not null default 'pending',
  total_rows int, processed_rows int not null default 0,  -- checkpoint para retomada
  duplicates int not null default 0, incomplete int not null default 0,
  created_at timestamptz not null default now()
);

create table integrations (
  owner_id uuid references profiles(id),
  provider text not null check (provider in ('salesforce','jira')),
  status integration_status not null default 'not_configured',
  scopes text[],
  instance_url text,
  token_ref text,                  -- referência ao Vault; o token nunca é exposto ao frontend
  last_error text,
  updated_at timestamptz not null default now(),
  primary key (owner_id, provider)
);

create table audit_log (
  id bigserial primary key,
  actor_id uuid references profiles(id),
  action text not null,
  entity text, entity_id text,
  meta jsonb default '{}',
  created_at timestamptz not null default now()
);

-- RLS: uso individual primeiro --------------------------------------------
alter table tickets enable row level security;
alter table jira_issues enable row level security;
alter table kb_articles enable row level security;
alter table message_templates enable row level security;
alter table n2_validations enable row level security;
alter table n2_return_reasons enable row level security;
alter table imports enable row level security;
alter table integrations enable row level security;

create policy own_tickets on tickets using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy own_issues on jira_issues using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy own_articles on kb_articles using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy own_templates on message_templates using (owner_id = auth.uid() or owner_id is null) with check (owner_id = auth.uid());
create policy own_validations on n2_validations using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy own_returns on n2_return_reasons using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy own_imports on imports using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy own_integrations on integrations using (owner_id = auth.uid()) with check (owner_id = auth.uid());
