-- BeatIQ Initial PostgreSQL Schema (Supabase-compatible)
-- Modular monolith relational schema with RLS, constraints, indexes, and transactional visit finalization.

create extension if not exists "pgcrypto";

-- 1. Territories & Aliases
create table if not exists territories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  normalized_name text not null unique,
  created_at timestamptz not null default now()
);

create table if not exists territory_aliases (
  id uuid primary key default gen_random_uuid(),
  territory_id uuid not null references territories(id) on delete cascade,
  alias text not null unique
);

-- 2. BDMs (derived from visit-log.csv when bdms.csv is not supplied)
create table if not exists bdms (
  id uuid primary key default gen_random_uuid(),
  external_bdm_code text not null unique,
  name text not null,
  territory_id uuid not null references territories(id),
  assignment_source text not null default 'derived_from_visit_log'
    check (assignment_source in ('csv', 'derived_from_visit_log')),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- 3. Auth Profiles (links Supabase Auth users to RBAC role & optional BDM)
create table if not exists profiles (
  auth_user_id uuid primary key references auth.users(id) on delete cascade,
  bdm_id uuid references bdms(id) on delete set null,
  role text not null check (role in ('BDM', 'MANAGER')),
  full_name text not null,
  permitted_territory_ids uuid[] not null default '{}',
  created_at timestamptz not null default now()
);

-- 4. Import Batches (idempotent ingestion lineage)
create table if not exists import_batches (
  id uuid primary key default gen_random_uuid(),
  source_filename text not null,
  source_checksum text not null,
  imported_count integer not null default 0 check (imported_count >= 0),
  rejected_count integer not null default 0 check (rejected_count >= 0),
  rejection_details jsonb not null default '[]'::jsonb,
  status text not null check (status in ('RUNNING', 'COMPLETED', 'FAILED')),
  created_at timestamptz not null default now()
);

-- 5. Outlets
create table if not exists outlets (
  id uuid primary key default gen_random_uuid(),
  external_outlet_code text not null unique,
  name text not null,
  raw_name text not null default '',
  outlet_type text not null
    check (outlet_type in ('General Trade', 'Mobile Specialist', 'Premium Reseller', 'Multi-Yard')),
  territory_id uuid not null references territories(id),
  raw_town text not null default '',
  owner_name text not null default '',
  phone text,
  raw_phone text not null default '',
  onboarded_date date,
  raw_onboarded text not null default '',
  credit_days integer check (credit_days is null or credit_days >= 0),
  credit_type text not null default 'UNKNOWN' check (credit_type in ('COD', 'DAYS', 'UNKNOWN')),
  raw_credit_terms text not null default '',
  latitude numeric(9, 6) check (latitude is null or (latitude >= -90 and latitude <= 90)),
  longitude numeric(9, 6) check (longitude is null or (longitude >= -180 and longitude <= 180)),
  normalized_status text not null default 'unknown'
    check (normalized_status in ('active', 'dormant', 'hold', 'inactive', 'unknown')),
  raw_status text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_outlets_territory on outlets(territory_id);
create index if not exists idx_outlets_type on outlets(outlet_type);
create index if not exists idx_outlets_status on outlets(normalized_status);

-- 6. Outlet Assignments
create table if not exists outlet_assignments (
  outlet_id uuid not null references outlets(id) on delete cascade,
  bdm_id uuid not null references bdms(id) on delete cascade,
  assignment_source text not null
    check (assignment_source in ('derived_from_visit_log', 'territory_default', 'manual')),
  assignment_status text not null default 'ACTIVE' check (assignment_status in ('ACTIVE', 'INACTIVE')),
  assigned_at timestamptz not null default now(),
  primary key (outlet_id, bdm_id)
);

-- 7. Monthly Billing (unique outlet + month, numeric currency, explicit zero vs missing)
create table if not exists monthly_billing (
  id uuid primary key default gen_random_uuid(),
  outlet_id uuid not null references outlets(id) on delete cascade,
  billing_month text not null check (billing_month ~ '^\d{4}-\d{2}$'),
  billing_amount numeric(14, 2) not null check (billing_amount >= 0),
  units integer not null check (units >= 0),
  import_batch_id uuid references import_batches(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (outlet_id, billing_month)
);

create index if not exists idx_billing_outlet on monthly_billing(outlet_id);
create index if not exists idx_billing_month on monthly_billing(billing_month);

-- 8. Legacy Visits (strictly separated from newly captured BeatIQ visits)
create table if not exists legacy_visits (
  id uuid primary key default gen_random_uuid(),
  external_visit_id text not null unique,
  outlet_id uuid not null references outlets(id) on delete cascade,
  bdm_id uuid not null references bdms(id) on delete cascade,
  recorded_visit_date date,
  raw_visit_date text not null,
  date_ambiguous boolean not null default false,
  check_in_time text,
  duration_mins integer check (duration_mins is null or duration_mins >= 0),
  purpose text,
  remarks text,
  verification_label text not null default 'legacy_unverified',
  anomalies jsonb not null default '[]'::jsonb,
  import_batch_id uuid references import_batches(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_legacy_visits_outlet on legacy_visits(outlet_id);
create index if not exists idx_legacy_visits_bdm on legacy_visits(bdm_id);
create index if not exists idx_legacy_visits_date on legacy_visits(recorded_visit_date desc);

-- 9. Checklist Templates (enforcing <= 5 items via check constraint)
create table if not exists checklist_templates (
  id uuid primary key default gen_random_uuid(),
  template_code text not null,
  outlet_type text not null,
  business_condition text not null,
  version text not null,
  checklist_definition jsonb not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (template_code, version),
  check (jsonb_array_length(coalesce(checklist_definition->'items', '[]'::jsonb)) <= 5)
);

-- 10. Newly Captured Visits (UUID serves as client idempotency key)
create table if not exists visits (
  id uuid primary key,
  outlet_id uuid not null references outlets(id),
  bdm_id uuid not null references bdms(id),
  workflow_status text not null
    check (workflow_status in ('PLANNED', 'CHECKED_IN', 'IN_PROGRESS', 'SUBMITTED', 'CANCELLED')),
  verification_status text not null
    check (verification_status in ('NOT_ASSESSED', 'EVIDENCE_CONSISTENT', 'EVIDENCE_LIMITED', 'NEEDS_REVIEW', 'REVIEWED')),
  checklist_version text not null,
  checklist_condition text not null,
  client_checked_in_at timestamptz,
  client_checked_out_at timestamptz,
  server_received_at timestamptz not null default now(),
  submitted_at timestamptz,
  summary text not null default '',
  outcome jsonb not null default '{}'::jsonb,
  exception_reason text,
  override_reason text,
  payload_fingerprint text not null,
  signals jsonb not null default '[]'::jsonb,
  review_decision jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_visits_outlet on visits(outlet_id);
create index if not exists idx_visits_bdm on visits(bdm_id);
create index if not exists idx_visits_status on visits(verification_status);
create index if not exists idx_visits_submitted on visits(submitted_at desc);

-- 11. Visit Evidence (stores private object storage paths, NEVER photo binaries)
create table if not exists visit_evidence (
  id uuid primary key default gen_random_uuid(),
  visit_id uuid not null references visits(id) on delete cascade,
  evidence_type text not null check (evidence_type in ('STOREFRONT_PHOTO', 'GPS_CHECKIN')),
  capture_source text not null check (capture_source in ('camera', 'file_upload', 'gps', 'unavailable')),
  storage_path text,
  mime_type text,
  file_size_bytes integer,
  latitude numeric(9, 6),
  longitude numeric(9, 6),
  gps_accuracy_meters numeric(10, 2),
  outlet_distance_meters numeric(10, 2),
  image_hash_sha256 text,
  duplicate_of_visit_id uuid references visits(id) on delete set null,
  captured_at timestamptz,
  received_at timestamptz not null default now(),
  verification_result jsonb not null default '{}'::jsonb
);

create index if not exists idx_evidence_visit on visit_evidence(visit_id);
create index if not exists idx_evidence_hash on visit_evidence(image_hash_sha256) where image_hash_sha256 is not null;

-- 12. Visit Checklist Responses (stores immutable question snapshot)
create table if not exists visit_responses (
  id uuid primary key default gen_random_uuid(),
  visit_id uuid not null references visits(id) on delete cascade,
  question_id text not null,
  question_snapshot text not null,
  response text not null check (response in ('YES', 'NO', 'NA')),
  note text,
  reason_category text
);

create index if not exists idx_visit_responses_visit on visit_responses(visit_id);

-- 13. Follow-ups & Commitments
create table if not exists follow_ups (
  id uuid primary key default gen_random_uuid(),
  outlet_id uuid not null references outlets(id),
  visit_id uuid not null references visits(id) on delete cascade,
  assigned_bdm_id uuid not null references bdms(id),
  action_type text not null check (action_type in ('ORDER_FOLLOW_UP', 'ISSUE_RESOLUTION', 'PAYMENT_DISCUSSION', 'REACTIVATION', 'GENERAL')),
  description text not null,
  due_date date not null,
  status text not null default 'OPEN' check (status in ('OPEN', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED')),
  outcome_note text,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_follow_ups_bdm_status on follow_ups(assigned_bdm_id, status, due_date);
create index if not exists idx_follow_ups_outlet on follow_ups(outlet_id);

-- 14. Outlet Priority Snapshots
create table if not exists outlet_priority_snapshots (
  outlet_id uuid primary key references outlets(id) on delete cascade,
  priority_score integer not null check (priority_score between 0 and 100),
  priority_tier text not null check (priority_tier in ('HIGH', 'MEDIUM', 'LOW')),
  factor_breakdown jsonb not null,
  explanation jsonb not null,
  scoring_version text not null,
  data_as_of text not null,
  calculated_at timestamptz not null default now()
);

-- 15. Weekly Beat Plans
create table if not exists beat_plans (
  id uuid primary key default gen_random_uuid(),
  bdm_id uuid not null references bdms(id) on delete cascade,
  week_start_date date not null,
  outlet_codes text[] not null default '{}',
  override_reasons jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  unique (bdm_id, week_start_date)
);

-- 16. Audit Events
create table if not exists audit_events (
  id uuid primary key default gen_random_uuid(),
  actor_id text not null,
  actor_name text not null,
  actor_role text not null,
  entity_type text not null,
  entity_id text not null,
  action text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_audit_entity on audit_events(entity_type, entity_id);

-- Row Level Security (RLS)
alter table territories enable row level security;
alter table bdms enable row level security;
alter table profiles enable row level security;
alter table outlets enable row level security;
alter table outlet_assignments enable row level security;
alter table monthly_billing enable row level security;
alter table legacy_visits enable row level security;
alter table visits enable row level security;
alter table visit_evidence enable row level security;
alter table visit_responses enable row level security;
alter table follow_ups enable row level security;
alter table beat_plans enable row level security;
alter table outlet_priority_snapshots enable row level security;
alter table audit_events enable row level security;

-- Helper functions
create or replace function public.current_user_role()
returns text language sql stable security definer as $$
  select role from public.profiles where auth_user_id = auth.uid();
$$;

create or replace function public.current_user_bdm_id()
returns uuid language sql stable security definer as $$
  select bdm_id from public.profiles where auth_user_id = auth.uid();
$$;

create or replace function public.current_user_territories()
returns uuid[] language sql stable security definer as $$
  select coalesce(permitted_territory_ids, '{}'::uuid[]) from public.profiles where auth_user_id = auth.uid();
$$;

-- RLS Policies
create policy "profiles_read_own" on profiles for select using (auth_user_id = auth.uid());

create policy "territories_read_all_auth" on territories for select using (auth.uid() is not null);

create policy "outlets_scoped_read" on outlets for select using (
  (public.current_user_role() = 'MANAGER' and territory_id = any(public.current_user_territories()))
  or exists (
    select 1 from outlet_assignments oa
    where oa.outlet_id = outlets.id and oa.bdm_id = public.current_user_bdm_id()
  )
);

create policy "billing_scoped_read" on monthly_billing for select using (
  exists (
    select 1 from outlets o where o.id = monthly_billing.outlet_id
    and (
      (public.current_user_role() = 'MANAGER' and o.territory_id = any(public.current_user_territories()))
      or exists (
        select 1 from outlet_assignments oa where oa.outlet_id = o.id and oa.bdm_id = public.current_user_bdm_id()
      )
    )
  )
);

create policy "legacy_visits_scoped_read" on legacy_visits for select using (
  bdm_id = public.current_user_bdm_id()
  or (
    public.current_user_role() = 'MANAGER'
    and exists (select 1 from outlets o where o.id = legacy_visits.outlet_id and o.territory_id = any(public.current_user_territories()))
  )
);

create policy "visits_scoped_read" on visits for select using (
  bdm_id = public.current_user_bdm_id()
  or (
    public.current_user_role() = 'MANAGER'
    and exists (select 1 from outlets o where o.id = visits.outlet_id and o.territory_id = any(public.current_user_territories()))
  )
);

create policy "visits_bdm_insert" on visits for insert with check (
  public.current_user_role() = 'BDM' and bdm_id = public.current_user_bdm_id()
);

create policy "visits_manager_review_update" on visits for update using (
  public.current_user_role() = 'MANAGER'
  and exists (select 1 from outlets o where o.id = visits.outlet_id and o.territory_id = any(public.current_user_territories()))
);

create policy "evidence_scoped_read" on visit_evidence for select using (
  exists (select 1 from visits v where v.id = visit_evidence.visit_id)
);

create policy "responses_scoped_read" on visit_responses for select using (
  exists (select 1 from visits v where v.id = visit_responses.visit_id)
);

create policy "follow_ups_scoped_read" on follow_ups for select using (
  assigned_bdm_id = public.current_user_bdm_id()
  or (
    public.current_user_role() = 'MANAGER'
    and exists (select 1 from outlets o where o.id = follow_ups.outlet_id and o.territory_id = any(public.current_user_territories()))
  )
);

create policy "follow_ups_bdm_update" on follow_ups for update using (
  assigned_bdm_id = public.current_user_bdm_id()
);

create policy "beat_plans_own" on beat_plans for all using (
  bdm_id = public.current_user_bdm_id()
);

-- Private storage bucket setup (run in Supabase SQL editor / migrations)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('visit-evidence', 'visit-evidence', false, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;
