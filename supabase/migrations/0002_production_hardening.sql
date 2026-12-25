-- BeatIQ Migration 0002: Production Hardening, Atomic RPCs, and Complete RLS Policies
-- Backward-compatible additive migration on top of 0001_initial_schema.sql

-- 1. Add missing proposed coordinate columns & unique evidence-per-type constraint
alter table public.visit_evidence
  add column if not exists proposed_outlet_lat numeric(9, 6)
    check (proposed_outlet_lat is null or (proposed_outlet_lat >= -90 and proposed_outlet_lat <= 90)),
  add column if not exists proposed_outlet_lng numeric(9, 6)
    check (proposed_outlet_lng is null or (proposed_outlet_lng >= -180 and proposed_outlet_lng <= 180));

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'uq_visit_evidence_visit_type'
  ) then
    alter table public.visit_evidence
      add constraint uq_visit_evidence_visit_type unique (visit_id, evidence_type);
  end if;
end $$;

-- 2. Harden SECURITY DEFINER helpers with fixed search_path to prevent hijacking
create or replace function public.current_user_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role from public.profiles where auth_user_id = auth.uid();
$$;

create or replace function public.current_user_bdm_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select bdm_id from public.profiles where auth_user_id = auth.uid();
$$;

create or replace function public.current_user_territories()
returns uuid[]
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(permitted_territory_ids, '{}'::uuid[])
  from public.profiles
  where auth_user_id = auth.uid();
$$;

-- 3. Enable RLS on remaining reference/audit tables and restrict access to profiled users ONLY
-- Publicly registered Supabase Auth users without a `profiles` row get zero business data access.
alter table public.territory_aliases enable row level security;
alter table public.checklist_templates enable row level security;
alter table public.import_batches enable row level security;

drop policy if exists "territories_read_all_auth" on public.territories;
create policy "territories_profiled_read" on public.territories
  for select using (public.current_user_role() is not null);

drop policy if exists "territory_aliases_profiled_read" on public.territory_aliases;
create policy "territory_aliases_profiled_read" on public.territory_aliases
  for select using (public.current_user_role() is not null);

drop policy if exists "bdms_scoped_read" on public.bdms;
create policy "bdms_scoped_read" on public.bdms
  for select using (
    id = public.current_user_bdm_id()
    or (
      public.current_user_role() = 'MANAGER'
      and territory_id = any(public.current_user_territories())
    )
  );

drop policy if exists "outlet_assignments_scoped_read" on public.outlet_assignments;
create policy "outlet_assignments_scoped_read" on public.outlet_assignments
  for select using (
    bdm_id = public.current_user_bdm_id()
    or (
      public.current_user_role() = 'MANAGER'
      and exists (
        select 1 from public.outlets o
        where o.id = outlet_assignments.outlet_id
          and o.territory_id = any(public.current_user_territories())
      )
    )
  );

drop policy if exists "checklist_templates_profiled_read" on public.checklist_templates;
create policy "checklist_templates_profiled_read" on public.checklist_templates
  for select using (public.current_user_role() is not null);

drop policy if exists "priority_snapshots_scoped_read" on public.outlet_priority_snapshots;
create policy "priority_snapshots_scoped_read" on public.outlet_priority_snapshots
  for select using (
    exists (
      select 1 from public.outlets o
      where o.id = outlet_priority_snapshots.outlet_id
        and (
          (public.current_user_role() = 'MANAGER' and o.territory_id = any(public.current_user_territories()))
          or exists (
            select 1 from public.outlet_assignments oa
            where oa.outlet_id = o.id and oa.bdm_id = public.current_user_bdm_id()
          )
        )
    )
  );

drop policy if exists "audit_events_manager_read" on public.audit_events;
create policy "audit_events_manager_read" on public.audit_events
  for select using (public.current_user_role() = 'MANAGER');

drop policy if exists "import_batches_manager_read" on public.import_batches;
create policy "import_batches_manager_read" on public.import_batches
  for select using (public.current_user_role() = 'MANAGER');

-- 4. Private Storage Bucket RLS Policies (`visit-evidence`)
-- Object path format: `{external_bdm_code}/{visit_uuid}/storefront.{ext}`
drop policy if exists "visit_evidence_bdm_upload" on storage.objects;
create policy "visit_evidence_bdm_upload" on storage.objects
  for insert
  with check (
    bucket_id = 'visit-evidence'
    and public.current_user_role() = 'BDM'
    and exists (
      select 1 from public.bdms b
      where b.id = public.current_user_bdm_id()
        and (storage.foldername(name))[1] = b.external_bdm_code
    )
  );

drop policy if exists "visit_evidence_scoped_read" on storage.objects;
create policy "visit_evidence_scoped_read" on storage.objects
  for select
  using (
    bucket_id = 'visit-evidence'
    and (
      exists (
        select 1 from public.bdms b
        where b.id = public.current_user_bdm_id()
          and (storage.foldername(name))[1] = b.external_bdm_code
      )
      or (
        public.current_user_role() = 'MANAGER'
        and exists (
          select 1 from public.bdms b
          where b.external_bdm_code = (storage.foldername(name))[1]
            and b.territory_id = any(public.current_user_territories())
        )
      )
    )
  );

-- Explicitly forbid overwriting existing evidence objects (prevents tampering)
drop policy if exists "visit_evidence_no_overwrite" on storage.objects;
create policy "visit_evidence_no_overwrite" on storage.objects
  for update
  using (false);

-- 5. Atomic, Idempotent Visit Finalization RPC
-- Executes visit + evidence + checklist responses (<=5) + optional follow-up + audit event
-- inside ONE PostgreSQL transaction with UUID idempotency and conflict detection.
create or replace function public.finalize_visit_atomic(
  p_visit_id uuid,
  p_outlet_id uuid,
  p_bdm_id uuid,
  p_checklist_version text,
  p_checklist_condition text,
  p_client_checked_in_at timestamptz,
  p_client_checked_out_at timestamptz,
  p_summary text,
  p_outcome jsonb,
  p_exception_reason text,
  p_override_reason text,
  p_payload_fingerprint text,
  p_verification_status text,
  p_signals jsonb,
  p_evidence jsonb,
  p_responses jsonb,
  p_follow_up jsonb,
  p_actor_id text,
  p_actor_name text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_existing public.visits%rowtype;
  v_role text;
  v_caller_bdm uuid;
  v_assigned boolean;
  v_follow_up_id uuid;
  v_now timestamptz := now();
  v_inserted integer := 0;
begin
  -- Verify authenticated caller authorization when invoked via user-scoped JWT
  if auth.uid() is not null then
    v_role := public.current_user_role();
    v_caller_bdm := public.current_user_bdm_id();
    if v_role is distinct from 'BDM' or v_caller_bdm is distinct from p_bdm_id then
      raise exception 'FORBIDDEN_ROLE: Only the owning BDM can finalize a visit' using errcode = '42501';
    end if;
    select exists (
      select 1 from public.outlet_assignments oa
      where oa.outlet_id = p_outlet_id
        and oa.bdm_id = p_bdm_id
        and oa.assignment_status = 'ACTIVE'
    ) into v_assigned;
    if not v_assigned then
      raise exception 'FORBIDDEN_TERRITORY: Outlet is not assigned to this BDM' using errcode = '42501';
    end if;
  end if;

  -- Enforce <= 5 checklist responses at the database boundary
  if jsonb_array_length(coalesce(p_responses, '[]'::jsonb)) > 5 then
    raise exception 'CHECKLIST_LIMIT_EXCEEDED: Checklist cannot exceed 5 items' using errcode = '22023';
  end if;

  -- Concurrency-safe insert attempt using visit UUID as idempotency key
  insert into public.visits (
    id, outlet_id, bdm_id, workflow_status, verification_status,
    checklist_version, checklist_condition, client_checked_in_at, client_checked_out_at,
    server_received_at, submitted_at, summary, outcome, exception_reason,
    override_reason, payload_fingerprint, signals, created_at, updated_at
  )
  values (
    p_visit_id, p_outlet_id, p_bdm_id, 'SUBMITTED', p_verification_status,
    p_checklist_version, p_checklist_condition, p_client_checked_in_at, coalesce(p_client_checked_out_at, v_now),
    v_now, v_now, coalesce(p_summary, ''), coalesce(p_outcome, '{}'::jsonb), p_exception_reason,
    p_override_reason, p_payload_fingerprint, coalesce(p_signals, '[]'::jsonb), v_now, v_now
  )
  on conflict (id) do nothing;

  get diagnostics v_inserted = row_count;

  if v_inserted = 0 then
    select * into v_existing from public.visits where id = p_visit_id for share;
    if v_existing.bdm_id is distinct from p_bdm_id then
      raise exception 'IDEMPOTENCY_CONFLICT: Visit UUID belongs to another BDM' using errcode = '23505';
    end if;
    if v_existing.payload_fingerprint is distinct from p_payload_fingerprint then
      raise exception 'IDEMPOTENCY_PAYLOAD_MISMATCH: Visit UUID already finalized with different content' using errcode = '23505';
    end if;
    return jsonb_build_object(
      'idempotent_replay', true,
      'visit_id', v_existing.id,
      'verification_status', v_existing.verification_status,
      'follow_up_id', null
    );
  end if;

  -- Persist evidence metadata (never image binary)
  if p_evidence is not null then
    insert into public.visit_evidence (
      visit_id, evidence_type, capture_source, storage_path, mime_type,
      file_size_bytes, latitude, longitude, gps_accuracy_meters, outlet_distance_meters,
      image_hash_sha256, duplicate_of_visit_id, captured_at, received_at,
      proposed_outlet_lat, proposed_outlet_lng, verification_result
    )
    values (
      p_visit_id,
      coalesce(p_evidence->>'evidence_type', 'GPS_CHECKIN'),
      coalesce(p_evidence->>'capture_source', 'unavailable'),
      nullif(p_evidence->>'storage_path', ''),
      nullif(p_evidence->>'mime_type', ''),
      nullif(p_evidence->>'file_size_bytes', '')::integer,
      nullif(p_evidence->>'latitude', '')::numeric(9, 6),
      nullif(p_evidence->>'longitude', '')::numeric(9, 6),
      nullif(p_evidence->>'gps_accuracy_meters', '')::numeric(10, 2),
      nullif(p_evidence->>'outlet_distance_meters', '')::numeric(10, 2),
      nullif(p_evidence->>'image_hash_sha256', ''),
      nullif(p_evidence->>'duplicate_of_visit_id', '')::uuid,
      nullif(p_evidence->>'captured_at', '')::timestamptz,
      v_now,
      nullif(p_evidence->>'proposed_outlet_lat', '')::numeric(9, 6),
      nullif(p_evidence->>'proposed_outlet_lng', '')::numeric(9, 6),
      coalesce(p_evidence->'verification_result', '{}'::jsonb)
    );
  end if;

  -- Persist checklist response snapshots
  insert into public.visit_responses (visit_id, question_id, question_snapshot, response, note, reason_category)
  select
    p_visit_id,
    item->>'questionId',
    item->>'questionSnapshot',
    item->>'response',
    nullif(item->>'note', ''),
    nullif(item->>'reasonCategory', '')
  from jsonb_array_elements(coalesce(p_responses, '[]'::jsonb)) as item;

  -- Optionally create follow-up commitment atomically
  if p_follow_up is not null then
    insert into public.follow_ups (
      outlet_id, visit_id, assigned_bdm_id, action_type, description, due_date, status, created_at, updated_at
    )
    values (
      p_outlet_id,
      p_visit_id,
      p_bdm_id,
      p_follow_up->>'action_type',
      p_follow_up->>'description',
      (p_follow_up->>'due_date')::date,
      'OPEN',
      v_now,
      v_now
    )
    returning id into v_follow_up_id;
  end if;

  -- Audit log
  insert into public.audit_events (actor_id, actor_name, actor_role, entity_type, entity_id, action, metadata, created_at)
  values (
    p_actor_id,
    p_actor_name,
    'BDM',
    'VISIT',
    p_visit_id::text,
    'VISIT_SUBMITTED',
    jsonb_build_object(
      'outlet_id', p_outlet_id,
      'verification_status', p_verification_status,
      'has_photo', coalesce(p_evidence->>'storage_path', '') <> '',
      'duplicate_detected', coalesce(p_evidence->>'duplicate_of_visit_id', '') <> ''
    ),
    v_now
  );

  return jsonb_build_object(
    'idempotent_replay', false,
    'visit_id', p_visit_id,
    'verification_status', p_verification_status,
    'follow_up_id', v_follow_up_id
  );
end;
$$;

-- 6. Atomic Manager Exception Review & Optional Master Location Approval RPC
create or replace function public.review_visit_exception_atomic(
  p_visit_id uuid,
  p_decision text,
  p_notes text,
  p_actor_id text,
  p_actor_name text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_visit public.visits%rowtype;
  v_outlet public.outlets%rowtype;
  v_ev public.visit_evidence%rowtype;
  v_new_status text;
  v_now timestamptz := now();
  v_review jsonb;
begin
  if auth.uid() is not null and public.current_user_role() is distinct from 'MANAGER' then
    raise exception 'FORBIDDEN_ROLE: Only managers can review visit exceptions' using errcode = '42501';
  end if;

  select * into v_visit from public.visits where id = p_visit_id for update;
  if not found then
    raise exception 'VISIT_NOT_FOUND: Visit not found' using errcode = 'P0002';
  end if;

  select * into v_outlet from public.outlets where id = v_visit.outlet_id;
  if auth.uid() is not null and not (v_outlet.territory_id = any(public.current_user_territories())) then
    raise exception 'FORBIDDEN_TERRITORY: Not authorized for this territory' using errcode = '42501';
  end if;

  v_new_status := case when p_decision = 'NEEDS_FOLLOW_UP' then 'NEEDS_REVIEW' else 'REVIEWED' end;
  v_review := jsonb_build_object(
    'reviewedBy', p_actor_id,
    'reviewedByName', p_actor_name,
    'reviewedAt', v_now,
    'decision', p_decision,
    'notes', coalesce(p_notes, '')
  );

  update public.visits
  set review_decision = v_review,
      verification_status = v_new_status,
      updated_at = v_now
  where id = p_visit_id;

  if p_decision = 'LOCATION_APPROVED' then
    select * into v_ev from public.visit_evidence
    where visit_id = p_visit_id
      and proposed_outlet_lat is not null
      and proposed_outlet_lng is not null
    limit 1;

    if found then
      update public.outlets
      set latitude = v_ev.proposed_outlet_lat,
          longitude = v_ev.proposed_outlet_lng,
          updated_at = v_now
      where id = v_visit.outlet_id;
    end if;
  end if;

  insert into public.audit_events (actor_id, actor_name, actor_role, entity_type, entity_id, action, metadata, created_at)
  values (
    p_actor_id,
    p_actor_name,
    'MANAGER',
    'VISIT',
    p_visit_id::text,
    'EXCEPTION_' || p_decision,
    jsonb_build_object('outlet_code', v_outlet.external_outlet_code, 'notes', coalesce(p_notes, '')),
    v_now
  );

  return jsonb_build_object('visit_id', p_visit_id, 'verification_status', v_new_status, 'review_decision', v_review);
end;
$$;
