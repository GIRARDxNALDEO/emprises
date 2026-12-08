alter table public.topo_points
 add column x_m double precision, add column y_m double precision,
 add column antenna_height_m double precision check(antenna_height_m between 0 and 20),
 add column antenna_ellipsoid_m double precision, add column receiver_ground_msl_m double precision,
 add column vdop numeric(8,2), add column pdop numeric(8,2),
 add column correction_age_s numeric(8,2), add column reference_station text, add column gnss_utc text,
 add column observations integer check(observations between 1 and 120),
 add column observations_retained integer check(observations_retained between 1 and observations),
 add column h_spread_m double precision, add column v_spread_m double precision;

create table public.topo_projects (
 affaire_id uuid primary key references public.affaires(id) on delete cascade,
 crs text not null default 'EPSG:9794' check(crs ~ '^EPSG:(2154|9794|394[2-9]|3950|984[2-9]|9850)$'),
 reference_verified boolean not null default false,
 antenna_height_m double precision not null default 0 check(antenna_height_m between 0 and 20),
 observations integer not null default 1 check(observations=1 or observations between 5 and 120),
 min_interval_ms integer not null default 1000 check(min_interval_ms between 200 and 5000),
 target_tolerance_m double precision not null default .05 check(target_tolerance_m between .005 and 10)
);
create table public.topo_project_access (
 affaire_id uuid not null references public.topo_projects(affaire_id) on delete cascade,
 user_id uuid not null references public.profiles(id) on delete cascade,
 mission_role text not null check(mission_role in ('charge_affaires','etudes','terrain','autre')),
 primary key(affaire_id,user_id)
);
create table public.topo_layers (
 id uuid primary key default gen_random_uuid(),
 affaire_id uuid not null references public.topo_projects(affaire_id) on delete cascade,
 label text not null check(length(label) between 1 and 180),
 format text not null check(format in ('geojson','kml','shp','gpkg','dxf')),
 data jsonb not null check(data->>'type' = 'FeatureCollection' and pg_column_size(data)<=7000000)
);
create index topo_layers_project on public.topo_layers(affaire_id);
create table public.topo_photos (
 id uuid primary key,
 affaire_id uuid not null references public.topo_projects(affaire_id) on delete cascade,
 operator_id uuid not null references public.profiles(id),
 captured_at timestamptz not null,
 lon double precision not null check(lon between -180 and 180),
 lat double precision not null check(lat between -90 and 90),
 heading double precision check(heading>=0 and heading<360),
 heading_source text check(heading_source in ('exif_true','device_absolute','device_compass')),
 h_accuracy_m double precision check(h_accuracy_m>=0),
 location_source text not null check(location_source in ('nmea_serial','device_gps','exif')),
 filename text not null check(length(filename) between 1 and 250),
 point_id uuid references public.topo_points(id) on delete set null
);
create index topo_photos_project on public.topo_photos(affaire_id,captured_at);
alter table public.topo_projects enable row level security;
alter table public.topo_project_access enable row level security;
alter table public.topo_layers enable row level security;
alter table public.topo_photos enable row level security;

create function private.topo_project_admin(p_id uuid) returns boolean
 language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.affaires a where a.id=p_id and private.has_org_role(a.organization_id,array['admin']::public.app_role[]))
$$;
create function private.topo_project_manager(p_id uuid) returns boolean
 language sql stable security definer set search_path='' as $$
 select private.topo_project_admin(p_id) or exists(select 1 from public.affaires a where a.id=p_id
   and a.owner_id=auth.uid() and private.has_org_role(a.organization_id,array['charge_affaires']::public.app_role[]))
$$;
create function private.topo_project_reader(p_id uuid) returns boolean
 language sql stable security definer set search_path='' as $$
 select case when exists(select 1 from public.topo_projects p where p.affaire_id=p_id)
 then exists(select 1 from public.affaires a where a.id=p_id and a.status not in ('supprimee','archivee')
  and private.is_org_member(a.organization_id) and (private.topo_project_manager(p_id)
   or exists(select 1 from public.topo_project_access x where x.affaire_id=p_id and x.user_id=auth.uid())))
 else private.can_read_affaire(p_id) end
$$;
revoke all on function private.topo_project_admin(uuid),private.topo_project_manager(uuid),private.topo_project_reader(uuid) from public,anon;
grant execute on function private.topo_project_admin(uuid),private.topo_project_manager(uuid),private.topo_project_reader(uuid) to authenticated;

create or replace function private.can_survey_topo(p_affaire uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.affaires a where a.id=p_affaire and a.status not in ('supprimee','archivee','realisee')
 and private.is_org_member(a.organization_id) and (
   private.topo_project_manager(p_affaire)
   or exists(select 1 from public.topo_project_access x where x.affaire_id=a.id and x.user_id=auth.uid())
   or (not exists(select 1 from public.topo_projects p where p.affaire_id=a.id) and (
     exists(select 1 from public.affaire_access ac where ac.affaire_id=a.id and ac.user_id=auth.uid() and ac.can_edit)
     or exists(select 1 from public.missions m where m.affaire_id=a.id and m.telepilote_id=auth.uid())
   ))))
$$;

drop policy topo_points_read on public.topo_points;
create policy topo_points_read on public.topo_points for select to authenticated using(private.topo_project_reader(affaire_id));
create policy topo_projects_read on public.topo_projects for select to authenticated using(private.topo_project_reader(affaire_id));
create policy topo_projects_write on public.topo_projects for all to authenticated
 using(private.topo_project_admin(affaire_id)) with check(private.topo_project_admin(affaire_id));
create policy topo_access_read on public.topo_project_access for select to authenticated
 using(user_id=auth.uid() or private.topo_project_manager(affaire_id));
create policy topo_layers_read on public.topo_layers for select to authenticated using(private.topo_project_reader(affaire_id));
create policy topo_layers_write on public.topo_layers for all to authenticated
 using(private.topo_project_admin(affaire_id)) with check(private.topo_project_admin(affaire_id));
create policy topo_photos_read on public.topo_photos for select to authenticated using(private.topo_project_reader(affaire_id));
create policy topo_photos_write on public.topo_photos for insert to authenticated
 with check(operator_id=auth.uid() and private.can_survey_topo(affaire_id) and
 (point_id is null or exists(select 1 from public.topo_points p where p.id=point_id and p.affaire_id=topo_photos.affaire_id)));
revoke all on public.topo_projects,public.topo_project_access,public.topo_layers,public.topo_photos from anon,authenticated;
grant select,insert,update on public.topo_projects to authenticated;
grant select on public.topo_project_access to authenticated;
grant select,insert,delete on public.topo_layers to authenticated;
grant select,insert on public.topo_photos to authenticated;

create function public.topo_project_list() returns table(
 id uuid,reference text,title text,commune text,organization_id uuid,status text,owner_id uuid,can_manage boolean,configured boolean
) language sql stable security definer set search_path='' as $$
 select a.id,a.reference,a.title,a.commune,a.organization_id,a.status::text,a.owner_id,private.topo_project_manager(a.id),p.affaire_id is not null
 from public.affaires a left join public.topo_projects p on p.affaire_id=a.id
 where a.status not in ('archivee','supprimee') and private.topo_project_reader(a.id) order by a.reference
$$;

create function public.admin_create_topo_project(p_org uuid,p_ref text,p_title text,p_commune text)
 returns uuid language plpgsql security definer set search_path='' as $$
 declare v_id uuid;
 begin
  if not private.has_org_role(p_org,array['admin']::public.app_role[]) then raise exception 'Administration requise'; end if;
  if length(btrim(p_ref)) not between 1 and 80 or length(btrim(p_title)) not between 1 and 200 then raise exception 'Référence ou nom invalide'; end if;
  insert into public.affaires(organization_id,owner_id,reference,title,commune)
  values(p_org,auth.uid(),btrim(p_ref),btrim(p_title),left(btrim(coalesce(p_commune,'')),100)) returning id into v_id;
  insert into public.topo_projects(affaire_id) values(v_id);
  return v_id;
 end
$$;

create function public.topo_project_members(p_id uuid) returns table(
 user_id uuid,first_name text,last_name text,email text,org_role text,mission_role text
) language sql stable security definer set search_path='' as $$
 select m.user_id,p.first_name,p.last_name,u.email::text,m.role::text,x.mission_role
 from public.affaires a join lateral (
  select distinct on (x.user_id) x.user_id,x.role from public.memberships x
  where x.organization_id=a.organization_id and x.active
  order by x.user_id,x.role
 ) m on true
 join public.profiles p on p.id=m.user_id join auth.users u on u.id=m.user_id
 left join public.topo_project_access x on x.affaire_id=a.id and x.user_id=m.user_id
 where a.id=p_id and private.topo_project_manager(p_id)
 order by p.last_name,p.first_name,u.email
$$;
create function public.topo_set_project_access(p_id uuid,p_user uuid,p_role text)
 returns void language plpgsql security definer set search_path='' as $$
 declare v_org uuid;
 begin
  select a.organization_id into v_org from public.affaires a join public.topo_projects t on t.affaire_id=a.id where a.id=p_id;
  if v_org is null or not private.topo_project_manager(p_id) then raise exception 'Accès chantier non autorisé'; end if;
  if p_role is null then
   delete from public.topo_project_access where affaire_id=p_id and user_id=p_user;
   return;
  end if;
  if not exists(select 1 from public.memberships m where m.organization_id=v_org and m.user_id=p_user and m.active)
   then raise exception 'Opérateur hors organisation'; end if;
  insert into public.topo_project_access(affaire_id,user_id,mission_role) values(p_id,p_user,p_role)
  on conflict(affaire_id,user_id) do update set mission_role=excluded.mission_role;
 end
$$;
create function public.admin_topo_set_manager(p_id uuid,p_user uuid)
 returns void language plpgsql security definer set search_path='' as $$
 declare v_org uuid;
 begin
  select a.organization_id into v_org from public.affaires a join public.topo_projects t on t.affaire_id=a.id where a.id=p_id;
  if v_org is null or not private.topo_project_admin(p_id) then raise exception 'Administration requise'; end if;
  if not exists(select 1 from public.memberships m where m.organization_id=v_org and m.user_id=p_user and m.active and m.role in ('admin','charge_affaires'))
   then raise exception 'Sélectionner un chargé d’affaires actif de l’organisation'; end if;
  update public.affaires set owner_id=p_user where id=p_id;
 end
$$;
revoke all on function public.topo_project_list(),public.admin_create_topo_project(uuid,text,text,text),
 public.topo_project_members(uuid),public.topo_set_project_access(uuid,uuid,text),public.admin_topo_set_manager(uuid,uuid) from public,anon;
grant execute on function public.topo_project_list(),public.admin_create_topo_project(uuid,text,text,text),
 public.topo_project_members(uuid),public.topo_set_project_access(uuid,uuid,text),public.admin_topo_set_manager(uuid,uuid) to authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values('topo-photos','topo-photos',false,12000000,array['image/jpeg','image/png','image/webp','image/heic','image/heif'])
 on conflict(id) do nothing;
create policy topo_photo_objects_read on storage.objects for select to authenticated
 using(bucket_id='topo-photos' and case when split_part(name,'/',1) ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
 then private.topo_project_reader(split_part(name,'/',1)::uuid) else false end);
create policy topo_photo_objects_upload on storage.objects for insert to authenticated
 with check(bucket_id='topo-photos' and split_part(name,'/',2)=auth.uid()::text
 and case when split_part(name,'/',1) ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
 then private.can_survey_topo(split_part(name,'/',1)::uuid)
  and exists(select 1 from public.topo_projects p where p.affaire_id=split_part(name,'/',1)::uuid)
  and split_part(name,'/',3) ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
  and array_length(string_to_array(name,'/'),1)=3
 else false end);
