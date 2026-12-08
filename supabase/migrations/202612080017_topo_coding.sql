alter table public.topo_points
 add column if not exists coding jsonb,
 drop constraint if exists topo_points_vertex_no_check;
alter table public.topo_points
 add constraint topo_points_vertex_no_check check(vertex_no > 0),
 add constraint topo_points_coding_check check(
  coding is null or (
   jsonb_typeof(coding) = 'object'
   and (coding->'definition'->>'code' = code) is true
   and (coding->'definition'->>'geometry' in ('point','pair','line','polygon')) is true
   and pg_column_size(coding) <= 150000
  )
 );

create table public.topo_libraries (
 organization_id uuid primary key references public.organizations(id) on delete cascade,
 library jsonb not null check(jsonb_typeof(library)='object' and pg_column_size(library) <= 1100000),
 updated_at timestamptz not null default now()
);
alter table public.topo_libraries enable row level security;
revoke all on public.topo_libraries from anon, authenticated;
grant select,insert,update on public.topo_libraries to authenticated;
create policy topo_library_read on public.topo_libraries for select to authenticated
 using (private.is_org_member(organization_id));
create policy topo_library_insert on public.topo_libraries for insert to authenticated
 with check (private.has_org_role(organization_id,array['admin']::public.app_role[]));
create policy topo_library_update on public.topo_libraries for update to authenticated
 using (private.has_org_role(organization_id,array['admin']::public.app_role[]))
 with check (private.has_org_role(organization_id,array['admin']::public.app_role[]));

-- Edit the coding of an isolated point while retaining its survey coordinates and provenance.
create or replace function public.recode_topo_point(p_id uuid,p_code text,p_coding jsonb,p_description text)
returns void language plpgsql security definer set search_path='' as $$
begin
 if (p_coding->'definition'->>'geometry') is distinct from 'point' then
  raise exception 'Le nouveau code doit correspondre à un point isolé.';
 end if;
 update public.topo_points p set code=p_code,coding=p_coding,description=p_description,updated_at=now()
 from public.affaires a
 where p.id=p_id and p.affaire_id=a.id and p.group_id is null
  and private.can_survey_topo(a.id)
  and (p.surveyor_id=auth.uid() or private.has_org_role(a.organization_id,array['admin']::public.app_role[]));
 if not found then raise exception 'Modification interdite ou point introuvable.'; end if;
end $$;
revoke all on function public.recode_topo_point(uuid,text,jsonb,text) from public,anon;
grant execute on function public.recode_topo_point(uuid,text,jsonb,text) to authenticated;
