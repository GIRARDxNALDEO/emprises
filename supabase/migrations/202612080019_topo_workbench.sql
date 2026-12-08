alter table public.affaires add column topo_mode text not null default 'topo_drone'
 check (topo_mode in ('topo_only','topo_drone'));
alter table public.topo_points
 add column matricule text check (length(matricule) between 1 and 32),
 add column water_depth_cm integer check (water_depth_cm between 0 and 3000);

create function private.topo_guard_mode() returns trigger
 language plpgsql set search_path='' as $$
begin
 if tg_op='INSERT' then
  if new.topo_mode='topo_drone' then return new; end if;
 elsif new.topo_mode is not distinct from old.topo_mode then return new;
 end if;
 if auth.uid() is not null and not private.has_org_role(new.organization_id,array['admin']::public.app_role[]) then
  raise exception 'Seul un administrateur peut modifier le mode de l’affaire';
 end if;
 return new;
end $$;
create trigger topo_guard_affaire_mode before insert or update of topo_mode on public.affaires
 for each row execute function private.topo_guard_mode();

create function public.topo_project_catalog()
 returns table(id uuid,reference text,title text,commune text,organization_id uuid,status text,owner_id uuid,can_manage boolean,configured boolean,topo_mode text)
 language sql stable security definer set search_path='' as $$
 select p.id,p.reference,p.title,p.commune,p.organization_id,p.status,p.owner_id,p.can_manage,p.configured,a.topo_mode
 from public.topo_project_list() p join public.affaires a on a.id=p.id order by p.reference
$$;

create function public.admin_topo_eligible(p_org uuid)
 returns table(user_id uuid,first_name text,last_name text,email text,org_role text)
 language sql stable security definer set search_path='' as $$
 select distinct on (m.user_id) m.user_id,p.first_name,p.last_name,u.email::text,m.role::text
 from public.memberships m join public.profiles p on p.id=m.user_id join auth.users u on u.id=m.user_id
 where m.organization_id=p_org and m.active and private.has_org_role(p_org,array['admin']::public.app_role[])
 order by m.user_id,m.role
$$;

create function public.admin_set_topo_mode(p_affaire uuid,p_mode text)
 returns void language plpgsql security definer set search_path='' as $$
begin
 if not private.topo_project_admin(p_affaire) then raise exception 'Administration requise'; end if;
 update public.affaires set topo_mode=p_mode where id=p_affaire and status not in ('archivee','supprimee');
 if not found then raise exception 'Affaire indisponible'; end if;
 insert into public.topo_projects(affaire_id) values(p_affaire) on conflict do nothing;
end $$;

create function public.admin_create_survey_affaire(p_org uuid,p_ref text,p_title text,p_client text,p_commune text,p_mode text,p_user uuid)
 returns uuid language plpgsql security definer set search_path='' as $$
declare v_id uuid; v_owner uuid:=auth.uid(); v_role public.app_role;
begin
 if not private.has_org_role(p_org,array['admin']::public.app_role[]) then raise exception 'Administration requise'; end if;
 if coalesce(length(btrim(p_ref)),0) not between 1 and 80 or coalesce(length(btrim(p_title)),0) not between 1 and 200 then
  raise exception 'Référence ou nom invalide';
 end if;
 if p_user is not null then
  select m.role into v_role from public.memberships m where m.organization_id=p_org and m.active and m.user_id=p_user order by m.role limit 1;
  if not found then raise exception 'Collaborateur hors organisation'; end if;
  if v_role in ('admin','charge_affaires') then v_owner:=p_user; end if;
 end if;
 insert into public.affaires(organization_id,owner_id,reference,title,client,commune,topo_mode)
 values(p_org,v_owner,btrim(p_ref),btrim(p_title),left(btrim(coalesce(p_client,'')),200),left(btrim(coalesce(p_commune,'')),100),p_mode)
 returning id into v_id;
 insert into public.topo_projects(affaire_id) values(v_id);
 if p_user is not null and p_user<>v_owner then
  insert into public.topo_project_access(affaire_id,user_id,mission_role) values(v_id,p_user,'terrain');
  if p_mode='topo_drone' then
   insert into public.affaire_access(affaire_id,user_id,can_edit) values(v_id,p_user,false);
  end if;
 end if;
 return v_id;
end $$;

create or replace function private.can_edit_affaire(p_id uuid)
 returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.affaires a where a.id=p_id and a.topo_mode<>'topo_only'
 and a.status not in ('archivee','supprimee') and (
  private.has_org_role(a.organization_id,array['admin']::public.app_role[])
  or (private.has_org_role(a.organization_id,array['charge_affaires']::public.app_role[]) and (
   a.owner_id=auth.uid() or exists(select 1 from public.affaire_access x where x.affaire_id=a.id and x.user_id=auth.uid() and x.can_edit)
  ))
 ));
$$;
revoke all on function private.topo_guard_mode() from public,anon;
revoke all on function public.topo_project_catalog(),public.admin_topo_eligible(uuid),public.admin_set_topo_mode(uuid,text),
 public.admin_create_survey_affaire(uuid,text,text,text,text,text,uuid) from public,anon;
grant execute on function public.topo_project_catalog(),public.admin_topo_eligible(uuid),public.admin_set_topo_mode(uuid,text),
 public.admin_create_survey_affaire(uuid,text,text,text,text,text,uuid) to authenticated;
