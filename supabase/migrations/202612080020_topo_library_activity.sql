alter table public.topo_layers add column style jsonb
 check(style is null or (jsonb_typeof(style) = 'object' and pg_column_size(style) <= 1024));
grant update(style) on public.topo_layers to authenticated;

alter table public.topo_projects add column symbol_library jsonb
 check(symbol_library is null or (jsonb_typeof(symbol_library) = 'object' and pg_column_size(symbol_library) <= 500000));

alter table public.topo_photos add column operator_name text check(length(operator_name) <= 160);

create table public.topo_presence (
 affaire_id uuid not null references public.topo_projects(affaire_id) on delete cascade,
 user_id uuid not null references public.profiles(id) on delete cascade,
 last_seen timestamptz not null default now(),
 primary key(affaire_id,user_id)
);
alter table public.topo_presence enable row level security;
revoke all on public.topo_presence from anon, authenticated;
grant select,insert,update on public.topo_presence to authenticated;
create policy topo_presence_read on public.topo_presence for select to authenticated
 using (user_id=(select auth.uid()) or private.topo_project_admin(affaire_id));
create policy topo_presence_insert on public.topo_presence for insert to authenticated
 with check (user_id=(select auth.uid()) and private.topo_project_reader(affaire_id) and abs(extract(epoch from (last_seen-now()))) < 90);
create policy topo_presence_update on public.topo_presence for update to authenticated
 using (user_id=(select auth.uid()) and private.topo_project_reader(affaire_id))
 with check (user_id=(select auth.uid()) and private.topo_project_reader(affaire_id) and abs(extract(epoch from (last_seen-now()))) < 90);

create function public.topo_project_activity(p_id uuid)
returns table(user_id uuid, name text, last_seen timestamptz, last_change timestamptz)
language sql stable security invoker set search_path='' as $$
 select member.user_id, trim(concat_ws(' ',member.first_name,member.last_name)),presence.last_seen,changes.last_change
 from public.topo_project_members(p_id) member
 left join public.topo_presence presence on presence.affaire_id=p_id and presence.user_id=member.user_id
 left join lateral (
  select greatest(
   (select max(p.updated_at) from public.topo_points p where p.affaire_id=p_id and p.surveyor_id=member.user_id),
   (select max(p.captured_at) from public.topo_photos p where p.affaire_id=p_id and p.operator_id=member.user_id)
  ) as last_change
 ) changes on true
 where private.topo_project_admin(p_id) and
 (presence.last_seen is not null or changes.last_change is not null or member.mission_role is not null)
 order by presence.last_seen desc nulls last, member.last_name, member.first_name
$$;
revoke all on function public.topo_project_activity(uuid) from public, anon;
grant execute on function public.topo_project_activity(uuid) to authenticated;

-- Keep existing rows readable while enforcing the new dedicated code for new writes.
alter table public.topo_points add constraint topo_drtk_requirements check (
 code <> 'DRTK' or (
  (source='nmea_serial' and fix_quality=4 and observations_retained>=5 and
   geodetic_reference_verified and vertical_datum='NGF-IGN69_RAF20' and
   z_orthometric_m is not null and raf20_correction_m is not null) is true
 )
) not valid;
