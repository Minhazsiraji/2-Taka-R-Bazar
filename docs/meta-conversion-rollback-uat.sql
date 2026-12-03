begin;
do $$
declare u uuid:=gen_random_uuid(); other uuid:=gen_random_uuid(); p uuid:=gen_random_uuid(); oid uuid; testid uuid; admin uuid; r jsonb; suffix text:=left(replace(gen_random_uuid()::text,'-',''),12);
begin
 select user_id into admin from public.user_roles where role='super_admin' limit 1;
 insert into auth.users(id,email,created_at,updated_at) values(u,'meta-rollback-'||suffix||'@example.invalid',now(),now()),(other,'meta-rollback-other-'||suffix||'@example.invalid',now(),now());
 insert into public.products(id,name,category,package_size,unit,sku,source_type,active,is_demo) values(p,'Meta rollback fixture '||suffix,'Rice','1 kg','kg','META-ROLLBACK-'||suffix,'SUPPLIER_POOL',true,false);
 insert into public.launch_orders(customer_id,request_key,payload_hash,contact_name,contact_phone,address,fulfillment,subtotal,delivery_fee) values(u,gen_random_uuid(),md5(suffix),'Synthetic','01700000000','Synthetic address','home_delivery',100,10) returning id into oid;
 insert into public.launch_orders(customer_id,request_key,payload_hash,contact_name,contact_phone,address,fulfillment,subtotal,delivery_fee,is_test) values(u,gen_random_uuid(),md5(suffix||'test'),'Synthetic','01700000000','Synthetic address','home_delivery',100,10,true) returning id into testid;
 insert into public.launch_order_items(order_id,product_id,product_name,package_size,quantity,unit_price) values(oid,p,'Synthetic product','1 kg',1,100),(testid,p,'Synthetic product','1 kg',1,100);
 perform set_config('request.jwt.claim.sub',other::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',other,'role','authenticated')::text,true);
 execute 'set local role authenticated';if public.meta_claim_order_event(oid,'Lead') is not null then raise exception 'Cross-account lead accepted';end if;execute 'reset role';
 perform set_config('request.jwt.claim.sub',u::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'role','authenticated')::text,true);
 execute 'set local role authenticated';
 if public.meta_claim_order_event(testid,'Lead') is not null then raise exception 'Test record accepted';end if;
 if public.meta_claim_order_event(oid,'Purchase') is not null then raise exception 'Unpaid purchase accepted';end if;
 r=public.meta_claim_order_event(oid,'Lead');if r->>'event_id' is null then raise exception 'Lead not claimed';end if;
 if public.meta_claim_order_event(oid,'Lead') is not null then raise exception 'Duplicate lead accepted';end if;execute 'reset role';
 update public.launch_orders set status='confirmed',payment_method='cod',payment_status='verified',fulfillment_stage='delivered',reviewed_by=admin where id=oid;
 insert into public.launch_fulfillment_events(order_id,actor,action,note) values(oid,admin,'delivered','Synthetic rollback test');
 execute 'set local role authenticated';
 r=public.meta_claim_order_event(oid,'Purchase');if r->>'event_id' is null or (r->>'value')::numeric<>110 then raise exception 'Verified total or purchase eligibility failed';end if;
 if public.meta_claim_order_event(oid,'Purchase') is not null then raise exception 'Duplicate purchase accepted';end if;execute 'reset role';
 if (select count(*) from private.meta_conversion_claims where order_id=oid)<>2 then raise exception 'Claim count mismatch';end if;
end $$;
rollback;
select 'PASS: ownership, test exclusion, premature purchase rejection, exactly-once lead and purchase claims, BDT value; rollback; zero Meta events sent' as result;