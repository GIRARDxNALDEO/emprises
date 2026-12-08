-- Keep measurements and attachments while discarding a wrong point or object coding.
create function public.clear_topo_coding(p_id uuid, p_expected_code text)
returns integer language plpgsql security definer set search_path='' as $$
declare
 v_point public.topo_points%rowtype;
 v_count integer;
begin
 select p.* into v_point
 from public.topo_points p
 join public.affaires a on p.affaire_id=a.id
 where p.id=p_id and p.code=p_expected_code and p.code<>'SANS_CODE'
   and private.can_survey_topo(a.id)
   and (p.surveyor_id=auth.uid() or private.has_org_role(a.organization_id,array['admin']::public.app_role[]));
 if not found then
  raise exception 'Point modifié, introuvable ou action interdite.';
 end if;

 update public.topo_points p
 set code='SANS_CODE',coding=null,group_id=null,vertex_no=null,updated_at=now()
 where p.affaire_id=v_point.affaire_id and p.surveyor_id=v_point.surveyor_id and p.code<>'SANS_CODE'
   and (v_point.group_id is not null or p.code=p_expected_code)
   and (p.id=v_point.id or (v_point.group_id is not null and p.group_id=v_point.group_id));
 get diagnostics v_count = row_count;
 if v_count=0 then raise exception 'La codification a déjà changé.'; end if;
 return v_count;
end $$;

revoke all on function public.clear_topo_coding(uuid,text) from public, anon;
grant execute on function public.clear_topo_coding(uuid,text) to authenticated;
