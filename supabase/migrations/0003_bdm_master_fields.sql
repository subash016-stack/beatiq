-- BeatIQ Additive Migration 0003: Authoritative BDM Master Fields & Cross-Territory Reconciliation
-- Backward-compatible migration adding columns populated from Intersect's supplied bdms.csv.

alter table if exists public.bdms
  add column if not exists raw_territory text,
  add column if not exists phone text,
  add column if not exists raw_phone text,
  add column if not exists joined_date date;

alter table if exists public.legacy_visits
  add column if not exists cross_territory_visit boolean not null default false;

create index if not exists idx_legacy_visits_cross_territory
  on public.legacy_visits(cross_territory_visit)
  where cross_territory_visit = true;
