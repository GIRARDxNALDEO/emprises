-- EMPRISES 015: linear flight paths stored apart from polygon flight envelopes.
-- Existing polygon zones / estimates remain unchanged.
create table if not exists public.flight_tracks (
 id uuid primary key default gen_random_uuid(),
 affaire_id uuid not null references public.affaires(id) on delete cascade,
 name text not null check(length(trim(name)) between 1 and 160),
 survey_type public.survey_type not null default 'lidar',
 geom extensions.geometry(LineString,4326) not null,
 corridor_half_width_m numeric(8,2) not null default 10 check(corridor_half_width_m between 1 and 500),
 length_m numeric(14,2) not null default 0,
 created_by uuid not null references public.profiles(id),
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 constraint flight_tracks_valid check(extensions.ST_IsValid(geom) and not extensions.ST_IsEmpty(geom) and extensions.ST_NPoints(geom)>=2)
);
create index if not exists flight_tracks_affaire_idx on public.flight_tracks(affaire_id);
create index if not exists flight_tracks_geom_idx on public.flight_tracks using gist(geom);
alter table public.flight_tracks enable row level security;
drop policy if exists flight_tracks_read on public.flight_tracks;
create policy flight_tracks_read on public.flight_tracks for select to authenticated using(private.can_read_affaire(affaire_id));
revoke all on public.flight_tracks from anon;
revoke insert,update,delete on public.flight_tracks from authenticated;
grant select on public.flight_tracks to authenticated;
create or replace function public.save_flight_track(p_affaire uuid,p_name text,p_geojson jsonb,p_survey_type public.survey_type default 'lidar',p_half_width_m numeric default 10,p_track uuid default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_geom extensions.geometry;v_id uuid;v_length numeric;
begin
 if not private.can_edit_affaire(p_affaire) then raise exception 'Édition de cette mission non autorisée';end if;
 if length(trim(p_name)) not between 1 and 160 then raise exception 'Nom de trajet invalide';end if;
 if p_half_width_m not between 1 and 500 then raise exception 'Demi-largeur du couloir invalide';end if;
 v_geom=extensions.ST_SetSRID(extensions.ST_GeomFromGeoJSON(p_geojson::text),4326);
 if extensions.ST_GeometryType(v_geom)<>'ST_LineString' or not extensions.ST_IsValid(v_geom) or extensions.ST_IsEmpty(v_geom) or extensions.ST_NPoints(v_geom)<2 then
  raise exception 'Le tracé doit contenir au moins deux points distincts';end if;
 v_length=extensions.ST_Length(v_geom::extensions.geography);
 if v_length<=0.01 then raise exception 'Linéaire de longueur nulle';end if;
 if p_track is null then
  insert into public.flight_tracks(affaire_id,name,survey_type,geom,corridor_half_width_m,length_m,created_by)
  values(p_affaire,trim(p_name),p_survey_type,v_geom,p_half_width_m,v_length,auth.uid()) returning id into v_id;
 else
  update public.flight_tracks set name=trim(p_name),survey_type=p_survey_type,geom=v_geom,corridor_half_width_m=p_half_width_m,length_m=v_length,updated_at=now()
  where id=p_track and affaire_id=p_affaire returning id into v_id;
  if v_id is null then raise exception 'Tracé introuvable';end if;
 end if;
 return v_id;
end $$;
revoke all on function public.save_flight_track(uuid,text,jsonb,public.survey_type,numeric,uuid) from public,anon;
grant execute on function public.save_flight_track(uuid,text,jsonb,public.survey_type,numeric,uuid) to authenticated;
create or replace function public.get_affaire_flight_tracks(p_affaire uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not private.can_read_affaire(p_affaire) then raise exception 'Lecture de cette mission non autorisée';end if;
 return coalesce((select jsonb_agg(jsonb_build_object(
 'id',t.id,'name',t.name,'type',t.survey_type,'surface_m2',0,
 'length_m',t.length_m,'corridor_half_width_m',t.corridor_half_width_m,
 'geometry',extensions.ST_AsGeoJSON(t.geom)::jsonb) order by t.created_at)
 from public.flight_tracks t where t.affaire_id=p_affaire),'[]'::jsonb);
end $$;
revoke all on function public.get_affaire_flight_tracks(uuid) from public,anon;
grant execute on function public.get_affaire_flight_tracks(uuid) to authenticated;
create or replace function public.delete_flight_track(p_track uuid)
returns void language plpgsql security definer set search_path='' as $$
declare v_affaire uuid;
begin
 select affaire_id into v_affaire from public.flight_tracks where id=p_track;
 if v_affaire is null or not private.can_edit_affaire(v_affaire) then raise exception 'Suppression non autorisée';end if;
 delete from public.flight_tracks where id=p_track and affaire_id=v_affaire;
end $$;
revoke all on function public.delete_flight_track(uuid) from public,anon;
grant execute on function public.delete_flight_track(uuid) to authenticated;
