-- Execute only in the disposable fixture database after the candidate schema.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',true);
do $$
declare i uuid:='20000000-0000-0000-0000-000000000001';
begin
 if public.crm_create_manual_lead(i,'Synthetic Customer','+8801712345678','messenger','Synthetic enquiry')<>i then raise exception 'lead creation failed'; end if;
 perform public.crm_create_manual_lead(i,'Synthetic Customer','+8801712345678','messenger','Synthetic enquiry');
 if (select count(*) from public.crm_contacts)<>1 or (select count(*) from public.crm_leads)<>1 then raise exception 'replay created duplicate'; end if;
 begin
  perform public.crm_create_manual_lead(i,'Synthetic Customer','+8801712345678','whatsapp','Changed payload');
  raise exception 'payload conflict accepted';
 exception when invalid_parameter_value then null; end;
 begin
  perform public.crm_create_manual_lead('20000000-0000-0000-0000-000000000002','Synthetic Customer','invalid','manual','Test');
  raise exception 'invalid phone accepted';
 exception when check_violation then null; end;
 if (select count(*) from public.crm_contacts)<>1 then raise exception 'failed transaction left orphan'; end if;
 update public.crm_leads set stage='qualified',updated_at=now() where id=i;
 if not exists(select 1 from public.crm_leads where id=i and stage='qualified') then raise exception 'stage update failed'; end if;
 begin
  update public.crm_leads set stage='won' where id=i;
  raise exception 'unverified won status accepted';
 exception when check_violation then null; end;
 insert into public.crm_followups(lead_id,due_at,note) values(i,now(),'Synthetic follow-up');
 if (select count(*) from public.crm_followups)<>1 then raise exception 'followup failed'; end if;
 begin
  insert into public.crm_identities(contact_id,channel,account_key,external_id) values(i,'messenger','test','test');
  raise exception 'direct identity insert accepted';
 exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',true);
do $$
begin
 if exists(select 1 from public.crm_leads) or exists(select 1 from public.crm_contacts) or exists(select 1 from public.crm_followups) then raise exception 'customer read leak'; end if;
 begin
  perform public.crm_create_manual_lead('20000000-0000-0000-0000-000000000003','Unauthorized',null,'manual','Test');
  raise exception 'customer RPC accepted';
 exception when insufficient_privilege then null; end;
 update public.crm_leads set stage='lost';
 if found then raise exception 'customer update succeeded'; end if;
end $$;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',true);
do $$
begin
 if exists(select 1 from public.crm_leads) then raise exception 'non-owner admin read leak'; end if;
 begin
  perform public.crm_create_manual_lead('20000000-0000-0000-0000-000000000004','Unauthorized',null,'manual','Test');
  raise exception 'non-owner admin RPC accepted';
 exception when insufficient_privilege then null; end;
end $$;
reset role;
set local role anon;
do $$
begin
 begin
  perform count(*) from public.crm_leads;
  raise exception 'anonymous read accepted';
 exception when insufficient_privilege then null; end;
end $$;
rollback;
select 'CRM isolated fixture assertions passed' as result;
