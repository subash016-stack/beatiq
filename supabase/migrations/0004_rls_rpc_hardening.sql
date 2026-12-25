-- BeatIQ Additive Migration 0004: Supabase Security Checklist Hardening
-- 1. Restrict SECURITY DEFINER RPC execution so anon/PUBLIC cannot invoke them.
-- 2. Add explicit TO authenticated and WITH CHECK clauses on UPDATE policies.
-- 3. Add explicit TO authenticated on storage object policies for visit-evidence.
-- 4. Revoke unused anonymous access on helper functions.

revoke execute on function public.current_user_role() from public, anon;
revoke execute on function public.current_user_bdm_id() from public, anon;
revoke execute on function public.current_user_territories() from public, anon;
grant execute on function public.current_user_role() to authenticated, service_role;
grant execute on function public.current_user_bdm_id() to authenticated, service_role;
grant execute on function public.current_user_territories() to authenticated, service_role;

revoke execute on function public.finalize_visit_atomic(
  uuid, uuid, uuid, text, text, timestamptz, timestamptz, text, jsonb, text, text, text, text, jsonb, jsonb, jsonb, jsonb, text, text
) from public, anon;
grant execute on function public.finalize_visit_atomic(
  uuid, uuid, uuid, text, text, timestamptz, timestamptz, text, jsonb, text, text, text, text, jsonb, jsonb, jsonb, jsonb, text, text
) to authenticated, service_role;

revoke execute on function public.review_visit_exception_atomic(
  uuid, text, text, text, text
) from public, anon;
grant execute on function public.review_visit_exception_atomic(
  uuid, text, text, text, text
) to authenticated, service_role;

-- Harden UPDATE policies with TO authenticated + WITH CHECK
drop policy if exists "visits_manager_review_update" on public.visits;
create policy "visits_manager_review_update" on public.visits
  for update
  to authenticated
  using (
    public.current_user_role() = 'MANAGER'
    and exists (
      select 1 from public.outlets o
      where o.id = visits.outlet_id
        and o.territory_id = any(public.current_user_territories())
    )
  )
  with check (
    public.current_user_role() = 'MANAGER'
    and exists (
      select 1 from public.outlets o
      where o.id = visits.outlet_id
        and o.territory_id = any(public.current_user_territories())
    )
  );

drop policy if exists "follow_ups_bdm_update" on public.follow_ups;
create policy "follow_ups_bdm_update" on public.follow_ups
  for update
  to authenticated
  using (assigned_bdm_id = public.current_user_bdm_id())
  with check (assigned_bdm_id = public.current_user_bdm_id());

-- Harden storage policies with TO authenticated
drop policy if exists "visit_evidence_bdm_upload" on storage.objects;
create policy "visit_evidence_bdm_upload" on storage.objects
  for insert
  to authenticated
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
  to authenticated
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
