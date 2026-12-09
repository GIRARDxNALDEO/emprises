-- Keep the ID of removed points so that delayed offline drafts cannot recreate them.
alter table public.topo_points add column deleted_at timestamptz;
alter table public.topo_points add column deleted_by uuid references auth.users(id) on delete set null;

create policy topo_points_insert_active on public.topo_points
as restrictive for insert to authenticated
with check (deleted_at is null and deleted_by is null);

create function public.admin_delete_topo_point(p_id uuid, p_affaire uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or not exists(
  select 1 from public.affaires a where a.id=p_affaire
  and private.has_org_role(a.organization_id,array['admin']::public.app_role[])
 ) then raise exception 'Action réservée à l’administrateur du chantier.' using errcode='42501'; end if;

 update public.topo_points
 set deleted_at=coalesce(deleted_at,now()), deleted_by=coalesce(deleted_by,auth.uid())
 where id=p_id and affaire_id=p_affaire;
 if not found then raise exception 'Point introuvable dans ce chantier.' using errcode='P0002'; end if;
end $$;

revoke all on function public.admin_delete_topo_point(uuid,uuid) from public,anon;
grant execute on function public.admin_delete_topo_point(uuid,uuid) to authenticated;
