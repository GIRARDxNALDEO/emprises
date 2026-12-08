-- EMPRISES TOPO V0.1. Idempotent client UUID ingestion, assigned users, server-side quality policy.
-- All coordinates below are WGS84 longitude / latitude. z_ellipsoid_m is not NGF.
create table if not exists public.topo_quality_rules(
 organization_id uuid not null references public.organizations(id) on delete cascade,
 user_id uuid not null references public.profiles(id) on delete cascade,
 require_rtk_fixed boolean not null default true,
 max_horizontal_m numeric(8,3) not null default .05 check(max_horizontal_m between .005 and 50),
 max_vertical_m numeric(8,3) not null default .10 check(max_vertical_m between .005 and 100),
 updated_by uuid references public.profiles(id),
 updated_at timestamptz not null default now(),
 primary key(organization_id,user_id)
);
create table if not exists public.topo_points(
 id uuid primary key,
 affaire_id uuid not null references public.affaires(id) on delete cascade,
 surveyor_id uuid not null references public.profiles(id),
 captured_at timestamptz not null,
 received_at timestamptz not null default now(),
 lon double precision not null check(lon between -180 and 180),
 lat double precision not null check(lat between -90 and 90),
 z_ellipsoid_m double precision,
 z_orthometric_m double precision,
 geoid_sep_m double precision,
 receiver_msl_m double precision,
 horizontal_epsg integer not null default 4326,
 geodetic_reference_verified boolean not null default false,
 vertical_datum text not null default 'ELLIPSOID_ONLY' check(vertical_datum in ('ELLIPSOID_ONLY','NGF-IGN69_RAF20')),
 raf20_correction_m double precision,
 raf20_sha256 text check(raf20_sha256 is null or raf20_sha256 ~ '^[0-9a-f]{64} numeric(9,3),
 v_accuracy_m numeric(9,3),
 fix_quality integer not null check(fix_quality between 0 and 8),
 satellites integer,
 hdop numeric(8,2),
 code text not null check(length(code) between 2 and 40),
 description text not null default '',
 group_id uuid,
 vertex_no integer check(vertex_no between 1 and 16),
 source text not null check(source in ('nmea_serial','device_gps')),
 raw_sentence text,
 updated_at timestamptz not null default now(),
 constraint topo_vertical_provenance check(
  (vertical_datum='ELLIPSOID_ONLY' and z_orthometric_m is null and raf20_correction_m is null and raf20_sha256 is null)
  or
  (vertical_datum='NGF-IGN69_RAF20' and geodetic_reference_verified=true and z_ellipsoid_m is not null and z_orthometric_m is not null and raf20_correction_m is not null and raf20_sha256 is not null)
 )
);
create index if not exists topo_points_affaire_idx on public.topo_points(affaire_id,captured_at desc);
create index if not exists topo_points_surveyor_idx on public.topo_points(surveyor_id,received_at desc);
create index if not exists topo_points_geo_idx on public.topo_points using gist(extensions.ST_SetSRID(extensions.ST_MakePoint(lon,lat),4326));
alter table public.topo_points enable row level security;
alter table public.topo_quality_rules enable row level security;
create or replace function private.can_survey_topo(p_affaire uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(
 select 1 from public.affaires a
 where a.id=p_affaire and a.status not in ('supprimee','archivee','realisee')
 and private.is_org_member(a.organization_id)
 and (
  private.has_org_role(a.organization_id,array['admin']::public.app_role[])
  or (a.owner_id=auth.uid() and private.has_org_role(a.organization_id,array['charge_affaires']::public.app_role[]))
  or exists(select 1 from public.affaire_access ac where ac.affaire_id=a.id and ac.user_id=auth.uid() and ac.can_edit)
  or exists(select 1 from public.missions m where m.affaire_id=a.id and m.telepilote_id=auth.uid())
 )
 );
$$;
revoke all on function private.can_survey_topo(uuid) from public,anon;
grant execute on function private.can_survey_topo(uuid) to authenticated;
create or replace function private.topo_quality_allowed(p_affaire uuid,p_fix integer,p_h numeric,p_v numeric)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(
  select 1 from public.affaires a
  left join public.topo_quality_rules r on r.organization_id=a.organization_id and r.user_id=auth.uid()
  where a.id=p_affaire
  and (not coalesce(r.require_rtk_fixed,true) or p_fix=4)
  and (p_h is not null and p_h>0 and p_h<=coalesce(r.max_horizontal_m,.05))
  and (p_v is not null and p_v>0 and p_v<=coalesce(r.max_vertical_m,.10))
 );
$$;
revoke all on function private.topo_quality_allowed(uuid,integer,numeric,numeric) from public,anon;
grant execute on function private.topo_quality_allowed(uuid,integer,numeric,numeric) to authenticated;
drop policy if exists topo_points_read on public.topo_points;
create policy topo_points_read on public.topo_points for select to authenticated using(private.can_read_affaire(affaire_id));
drop policy if exists topo_points_insert on public.topo_points;
create policy topo_points_insert on public.topo_points for insert to authenticated with check(
 surveyor_id=auth.uid() and private.can_survey_topo(affaire_id) and
 private.topo_quality_allowed(affaire_id,fix_quality,h_accuracy_m,v_accuracy_m)
);
drop policy if exists topo_quality_read on public.topo_quality_rules;
create policy topo_quality_read on public.topo_quality_rules for select to authenticated using(
 user_id=auth.uid() or private.has_org_role(organization_id,array['admin']::public.app_role[])
);
revoke all on public.topo_quality_rules from anon;
revoke insert,update,delete on public.topo_quality_rules from authenticated;
grant select on public.topo_quality_rules to authenticated;
revoke all on public.topo_points from anon;
revoke update,delete on public.topo_points from authenticated;
grant select,insert on public.topo_points to authenticated;

create or replace function public.admin_set_topo_quality(p_org uuid,p_user uuid,p_fixed boolean,p_h numeric,p_v numeric)
returns void language plpgsql security definer set search_path='' as $$
begin
 if not private.has_org_role(p_org,array['admin']::public.app_role[]) then
  raise exception 'Administrateur requis'; end if;
 if not exists(select 1 from public.memberships where organization_id=p_org and user_id=p_user and active=true) then
  raise exception 'Utilisateur non rattaché à cette organisation';end if;
 if p_h not between .005 and 50 or p_v not between .005 and 100 then
  raise exception 'Seuil de précision invalide';end if;
 insert into public.topo_quality_rules(organization_id,user_id,require_rtk_fixed,max_horizontal_m,max_vertical_m,updated_by,updated_at)
 values(p_org,p_user,p_fixed,p_h,p_v,auth.uid(),now())
 on conflict(organization_id,user_id) do update
 set require_rtk_fixed=excluded.require_rtk_fixed,max_horizontal_m=excluded.max_horizontal_m,
 max_vertical_m=excluded.max_vertical_m,updated_by=excluded.updated_by,updated_at=now();
end $$;
revoke all on function public.admin_set_topo_quality(uuid,uuid,boolean,numeric,numeric) from public,anon;
grant execute on function public.admin_set_topo_quality(uuid,uuid,boolean,numeric,numeric) to authenticated;

-- One-time operation: enable live postgres_change events for the topo survey table.
do $$ begin
 if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='topo_points') then
  alter publication supabase_realtime add table public.topo_points;
 end if;
end $$;
),
 h_accuracy_m numeric(9,3),
 v_accuracy_m numeric(9,3),
 fix_quality integer not null check(fix_quality between 0 and 8),
 satellites integer,
 hdop numeric(8,2),
 code text not null check(length(code) between 2 and 40),
 description text not null default '',
 group_id uuid,
 vertex_no integer check(vertex_no between 1 and 16),
 source text not null check(source in ('nmea_serial','device_gps')),
 raw_sentence text,
 updated_at timestamptz not null default now()
);
create index if not exists topo_points_affaire_idx on public.topo_points(affaire_id,captured_at desc);
create index if not exists topo_points_surveyor_idx on public.topo_points(surveyor_id,received_at desc);
create index if not exists topo_points_geo_idx on public.topo_points using gist(extensions.ST_SetSRID(extensions.ST_MakePoint(lon,lat),4326));
alter table public.topo_points enable row level security;
alter table public.topo_quality_rules enable row level security;
create or replace function private.can_survey_topo(p_affaire uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(
 select 1 from public.affaires a
 where a.id=p_affaire and a.status not in ('supprimee','archivee','realisee')
 and private.is_org_member(a.organization_id)
 and (
  private.has_org_role(a.organization_id,array['admin']::public.app_role[])
  or (a.owner_id=auth.uid() and private.has_org_role(a.organization_id,array['charge_affaires']::public.app_role[]))
  or exists(select 1 from public.affaire_access ac where ac.affaire_id=a.id and ac.user_id=auth.uid() and ac.can_edit)
  or exists(select 1 from public.missions m where m.affaire_id=a.id and m.telepilote_id=auth.uid())
 )
 );
$$;
revoke all on function private.can_survey_topo(uuid) from public,anon;
grant execute on function private.can_survey_topo(uuid) to authenticated;
create or replace function private.topo_quality_allowed(p_affaire uuid,p_fix integer,p_h numeric,p_v numeric)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(
  select 1 from public.affaires a
  left join public.topo_quality_rules r on r.organization_id=a.organization_id and r.user_id=auth.uid()
  where a.id=p_affaire
  and (not coalesce(r.require_rtk_fixed,true) or p_fix=4)
  and (p_h is not null and p_h>0 and p_h<=coalesce(r.max_horizontal_m,.05))
  and (p_v is not null and p_v>0 and p_v<=coalesce(r.max_vertical_m,.10))
 );
$$;
revoke all on function private.topo_quality_allowed(uuid,integer,numeric,numeric) from public,anon;
grant execute on function private.topo_quality_allowed(uuid,integer,numeric,numeric) to authenticated;
drop policy if exists topo_points_read on public.topo_points;
create policy topo_points_read on public.topo_points for select to authenticated using(private.can_read_affaire(affaire_id));
drop policy if exists topo_points_insert on public.topo_points;
create policy topo_points_insert on public.topo_points for insert to authenticated with check(
 surveyor_id=auth.uid() and private.can_survey_topo(affaire_id) and
 private.topo_quality_allowed(affaire_id,fix_quality,h_accuracy_m,v_accuracy_m)
);
drop policy if exists topo_quality_read on public.topo_quality_rules;
create policy topo_quality_read on public.topo_quality_rules for select to authenticated using(
 user_id=auth.uid() or private.has_org_role(organization_id,array['admin']::public.app_role[])
);
revoke all on public.topo_quality_rules from anon;
revoke insert,update,delete on public.topo_quality_rules from authenticated;
grant select on public.topo_quality_rules to authenticated;
revoke all on public.topo_points from anon;
revoke update,delete on public.topo_points from authenticated;
grant select,insert on public.topo_points to authenticated;

create or replace function public.admin_set_topo_quality(p_org uuid,p_user uuid,p_fixed boolean,p_h numeric,p_v numeric)
returns void language plpgsql security definer set search_path='' as $$
begin
 if not private.has_org_role(p_org,array['admin']::public.app_role[]) then
  raise exception 'Administrateur requis'; end if;
 if not exists(select 1 from public.memberships where organization_id=p_org and user_id=p_user and active=true) then
  raise exception 'Utilisateur non rattaché à cette organisation';end if;
 if p_h not between .005 and 50 or p_v not between .005 and 100 then
  raise exception 'Seuil de précision invalide';end if;
 insert into public.topo_quality_rules(organization_id,user_id,require_rtk_fixed,max_horizontal_m,max_vertical_m,updated_by,updated_at)
 values(p_org,p_user,p_fixed,p_h,p_v,auth.uid(),now())
 on conflict(organization_id,user_id) do update
 set require_rtk_fixed=excluded.require_rtk_fixed,max_horizontal_m=excluded.max_horizontal_m,
 max_vertical_m=excluded.max_vertical_m,updated_by=excluded.updated_by,updated_at=now();
end $$;
revoke all on function public.admin_set_topo_quality(uuid,uuid,boolean,numeric,numeric) from public,anon;
grant execute on function public.admin_set_topo_quality(uuid,uuid,boolean,numeric,numeric) to authenticated;

-- One-time operation: enable live postgres_change events for the topo survey table.
do $$ begin
 if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='topo_points') then
  alter publication supabase_realtime add table public.topo_points;
 end if;
end $$;
