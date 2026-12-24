-- BeatIQ Idempotent Seed SQL (generated from real uploaded Intersect CSVs)
-- Batch: batch-b940bbafe90e | Generated: 2026-12-24T18:25:17.906Z
-- Safe to re-run (ON CONFLICT DO NOTHING / DO UPDATE).

insert into territories (name, normalized_name) values ('Chennai', 'chennai') on conflict (normalized_name) do nothing;
insert into territories (name, normalized_name) values ('Coimbatore', 'coimbatore') on conflict (normalized_name) do nothing;
insert into territories (name, normalized_name) values ('Dindigul', 'dindigul') on conflict (normalized_name) do nothing;
insert into territories (name, normalized_name) values ('Erode', 'erode') on conflict (normalized_name) do nothing;
insert into territories (name, normalized_name) values ('Karur', 'karur') on conflict (normalized_name) do nothing;
insert into territories (name, normalized_name) values ('Madurai', 'madurai') on conflict (normalized_name) do nothing;
insert into territories (name, normalized_name) values ('Salem', 'salem') on conflict (normalized_name) do nothing;
insert into territories (name, normalized_name) values ('Thanjavur', 'thanjavur') on conflict (normalized_name) do nothing;
insert into territories (name, normalized_name) values ('Tiruchirappalli', 'tiruchirappalli') on conflict (normalized_name) do nothing;
insert into territories (name, normalized_name) values ('Tirunelveli', 'tirunelveli') on conflict (normalized_name) do nothing;
insert into territories (name, normalized_name) values ('Tiruppur', 'tiruppur') on conflict (normalized_name) do nothing;
insert into territories (name, normalized_name) values ('Vellore', 'vellore') on conflict (normalized_name) do nothing;

insert into territory_aliases (territory_id, alias) select id, 'CHENNAI' from territories where normalized_name = 'chennai' on conflict (alias) do nothing;
insert into territory_aliases (territory_id, alias) select id, 'chennai' from territories where normalized_name = 'chennai' on conflict (alias) do nothing;
insert into territory_aliases (territory_id, alias) select id, 'Chennai' from territories where normalized_name = 'chennai' on conflict (alias) do nothing;
insert into territory_aliases (territory_id, alias) select id, 'Madras' from territories where normalized_name = 'chennai' on conflict (alias) do nothing;
insert into territory_aliases (territory_id, alias) select id, 'Cbe' from territories where normalized_name = 'coimbatore' on conflict (alias) do nothing;
insert into territory_aliases (territory_id, alias) select id, 'COIMBATORE' from territories where normalized_name = 'coimbatore' on conflict (alias) do nothing;
insert into territory_aliases (territory_id, alias) select id, 'Coimbatore' from territories where normalized_name = 'coimbatore' on conflict (alias) do nothing;
insert into territory_aliases (territory_id, alias) select id, 'coimbatore' from territories where normalized_name = 'coimbatore' on conflict (alias) do nothing;
insert into territory_aliases (territory_id, alias) select id, 'CBE' from territories where normalized_name = 'coimbatore' on conflict (alias) do nothing;
insert into territory_aliases (territory_id, alias) select id, 'dindigul' from territories where normalized_name = 'dindigul' on conflict (alias) do nothing;
insert into territory_aliases (territory_id, alias) select id, 'Dindigul' from territories where normalized_name = 'dindigul' on conflict (alias) do nothing;
insert into territory_aliases (territory_id, alias) select id, 'DINDIGUL' from territories where normalized_name = 'dindigul' on conflict (alias) do nothing;
insert into territory_aliases (territory_id, alias) select id, 'Erode' from territories where normalized_name = 'erode' on conflict (alias) do nothing;
insert into territory_aliases (territory_id, alias) select id, 'erode' from territories where normalized_name = 'erode' on conflict (alias) do nothing;
insert into territory_aliases (territory_id, alias) select id, 'ERODE' from territories where normalized_name = 'erode' on conflict (alias) do nothing;
insert into territory_aliases (territory_id, alias) select id, 'KARUR' from territories where normalized_name = 'karur' on conflict (alias) do nothing;
insert into territory_aliases (territory_id, alias) select id, 'Karur' from territories where normalized_name = 'karur' on conflict (alias) do nothing;
insert into territory_aliases (territory_id, alias) select id, 'madurai' from territories where normalized_name = 'madurai' on conflict (alias) do nothing;
insert into territory_aliases (territory_id, alias) select id, 'MADURAI' from territories where normalized_name = 'madurai' on conflict (alias) do nothing;
insert into territory_aliases (territory_id, alias) select id, 'Madurai' from territories where normalized_name = 'madurai' on conflict (alias) do nothing;
insert into territory_aliases (territory_id, alias) select id, 'Mdu' from territories where normalized_name = 'madurai' on conflict (alias) do nothing;
insert into territory_aliases (territory_id, alias) select id, 'salem' from territories where normalized_name = 'salem' on conflict (alias) do nothing;
insert into territory_aliases (territory_id, alias) select id, 'Salem' from territories where normalized_name = 'salem' on conflict (alias) do nothing;
insert into territory_aliases (territory_id, alias) select id, 'SALEM' from territories where normalized_name = 'salem' on conflict (alias) do nothing;
insert into territory_aliases (territory_id, alias) select id, 'Tanjore' from territories where normalized_name = 'thanjavur' on conflict (alias) do nothing;
insert into territory_aliases (territory_id, alias) select id, 'Thanjavur' from territories where normalized_name = 'thanjavur' on conflict (alias) do nothing;
insert into territory_aliases (territory_id, alias) select id, 'THANJAVUR' from territories where normalized_name = 'thanjavur' on conflict (alias) do nothing;
insert into territory_aliases (territory_id, alias) select id, 'TRICHY' from territories where normalized_name = 'tiruchirappalli' on conflict (alias) do nothing;
insert into territory_aliases (territory_id, alias) select id, 'Trichy' from territories where normalized_name = 'tiruchirappalli' on conflict (alias) do nothing;
insert into territory_aliases (territory_id, alias) select id, 'trichy' from territories where normalized_name = 'tiruchirappalli' on conflict (alias) do nothing;
insert into territory_aliases (territory_id, alias) select id, 'Tiruchirappalli' from territories where normalized_name = 'tiruchirappalli' on conflict (alias) do nothing;
insert into territory_aliases (territory_id, alias) select id, 'TIRUNELVELI' from territories where normalized_name = 'tirunelveli' on conflict (alias) do nothing;
insert into territory_aliases (territory_id, alias) select id, 'Nellai' from territories where normalized_name = 'tirunelveli' on conflict (alias) do nothing;
insert into territory_aliases (territory_id, alias) select id, 'Tirunelveli' from territories where normalized_name = 'tirunelveli' on conflict (alias) do nothing;
insert into territory_aliases (territory_id, alias) select id, 'tirupur' from territories where normalized_name = 'tiruppur' on conflict (alias) do nothing;
insert into territory_aliases (territory_id, alias) select id, 'Tiruppur' from territories where normalized_name = 'tiruppur' on conflict (alias) do nothing;
insert into territory_aliases (territory_id, alias) select id, 'Tirupur' from territories where normalized_name = 'tiruppur' on conflict (alias) do nothing;
insert into territory_aliases (territory_id, alias) select id, 'TIRUPUR' from territories where normalized_name = 'tiruppur' on conflict (alias) do nothing;
insert into territory_aliases (territory_id, alias) select id, 'VELLORE' from territories where normalized_name = 'vellore' on conflict (alias) do nothing;
insert into territory_aliases (territory_id, alias) select id, 'Vellore' from territories where normalized_name = 'vellore' on conflict (alias) do nothing;

insert into bdms (external_bdm_code, name, territory_id, assignment_source) select 'BDM001', 'Sundar R', id, 'derived_from_visit_log' from territories where normalized_name = 'chennai' on conflict (external_bdm_code) do update set name = excluded.name;
insert into bdms (external_bdm_code, name, territory_id, assignment_source) select 'BDM002', 'Prakash M', id, 'derived_from_visit_log' from territories where normalized_name = 'madurai' on conflict (external_bdm_code) do update set name = excluded.name;
insert into bdms (external_bdm_code, name, territory_id, assignment_source) select 'BDM003', 'Vetri S', id, 'derived_from_visit_log' from territories where normalized_name = 'karur' on conflict (external_bdm_code) do update set name = excluded.name;
insert into bdms (external_bdm_code, name, territory_id, assignment_source) select 'BDM004', 'Ashok Kumar', id, 'derived_from_visit_log' from territories where normalized_name = 'tiruppur' on conflict (external_bdm_code) do update set name = excluded.name;
insert into bdms (external_bdm_code, name, territory_id, assignment_source) select 'BDM005', 'Dhanush P', id, 'derived_from_visit_log' from territories where normalized_name = 'vellore' on conflict (external_bdm_code) do update set name = excluded.name;
insert into bdms (external_bdm_code, name, territory_id, assignment_source) select 'BDM006', 'Jegan R', id, 'derived_from_visit_log' from territories where normalized_name = 'thanjavur' on conflict (external_bdm_code) do update set name = excluded.name;
insert into bdms (external_bdm_code, name, territory_id, assignment_source) select 'BDM007', 'Mohan Raj', id, 'derived_from_visit_log' from territories where normalized_name = 'dindigul' on conflict (external_bdm_code) do update set name = excluded.name;
insert into bdms (external_bdm_code, name, territory_id, assignment_source) select 'BDM008', 'Sathya N', id, 'derived_from_visit_log' from territories where normalized_name = 'coimbatore' on conflict (external_bdm_code) do update set name = excluded.name;
insert into bdms (external_bdm_code, name, territory_id, assignment_source) select 'BDM009', 'Gowtham S', id, 'derived_from_visit_log' from territories where normalized_name = 'tiruchirappalli' on conflict (external_bdm_code) do update set name = excluded.name;
insert into bdms (external_bdm_code, name, territory_id, assignment_source) select 'BDM010', 'Praveen K', id, 'derived_from_visit_log' from territories where normalized_name = 'tirunelveli' on conflict (external_bdm_code) do update set name = excluded.name;
insert into bdms (external_bdm_code, name, territory_id, assignment_source) select 'BDM011', 'Ilango M', id, 'derived_from_visit_log' from territories where normalized_name = 'erode' on conflict (external_bdm_code) do update set name = excluded.name;
insert into bdms (external_bdm_code, name, territory_id, assignment_source) select 'BDM012', 'Yuvaraj S', id, 'derived_from_visit_log' from territories where normalized_name = 'salem' on conflict (external_bdm_code) do update set name = excluded.name;

-- For full outlet (820), billing (2142), and legacy_visits (5904) import into Supabase,
-- run `npm run data:import` with SUPABASE_SERVICE_ROLE_KEY or import via batched script.
