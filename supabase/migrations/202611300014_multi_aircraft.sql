-- EMPRISES V3: multi-aircraft per mission with organization-aware authorization.
-- Apply ONCE after migration 011. No existing affair or aircraft assignment is lost.
alter table public.affaires add column if not exists selected_aircraft_ids uuid[] not null default '{}'::uuid[];
update public.affaires
 set selected_aircraft_ids=array[selected_aircraft_id]
 where selected_aircraft_id is not null and cardinality(selected_aircraft_ids)=0;

-- Only the server-side RPC can update aircraft selections.
revoke update(selected_aircraft_ids) on public.affaires from authenticated;
create or replace function public.admin_set_mission_aircraft(p_affaire uuid,p_aircraft_ids uuid[])
returns void
language plpgsql security definer set search_path='' as $$
declare
 v_org uuid;
 v_status public.affaire_status;
 v_ids uuid[]:=coalesce(p_aircraft_ids,'{}'::uuid[]);
 v_id uuid;
 v_item public.aircraft_catalog%rowtype;
begin
 select organization_id,status into v_org,v_status from public.affaires
 where id=p_affaire for update;
 if v_org is null or not private.has_org_role(v_org,array['admin']::public.app_role[]) then
  raise exception 'Administrateur de cette organisation requis';
 end if;
 if v_status in ('archivee','supprimee','realisee') then
  raise exception 'Impossible de modifier les aeronefs de cette affaire';
 end if;
 if cardinality(v_ids)>15 then raise exception 'Selection limitee a 15 aeronefs'; end if;
 if cardinality(v_ids)<>(select count(distinct value) from unnest(v_ids) as t(value)) then
  raise exception 'Aeronef selectionne en double';
 end if;
 foreach v_id in array v_ids loop
  select * into v_item from public.aircraft_catalog where id=v_id and active=true;
  if not found or
    not private.has_org_role(v_item.organization_id,array['admin']::public.app_role[]) then
   raise exception 'Aeronef invalide ou non autorise';
  end if;
 end loop;
 if v_status='a_preparer' and cardinality(v_ids)=0 then
  raise exception 'Conserver au moins un aeronef sur une mission validee';
 end if;
 update public.affaires set selected_aircraft_ids=v_ids,
 selected_aircraft_id=case when cardinality(v_ids)>0 then v_ids[1] else null end
 where id=p_affaire;
 insert into public.activity_logs(affaire_id,actor_id,action,details)
 values(p_affaire,auth.uid(),'aircraft_selection_updated',
  jsonb_build_object('aircraft_ids',v_ids));
end $$;
revoke all on function public.admin_set_mission_aircraft(uuid,uuid[]) from public,anon;
grant execute on function public.admin_set_mission_aircraft(uuid,uuid[]) to authenticated;
