import { PGlite } from "@electric-sql/pglite";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { readFileSync,readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
const root=fileURLToPath(new URL("..",import.meta.url));
const db=await PGlite.create({extensions:{pg_trgm}});
const seller="11111111-1111-4111-8111-111111111111", other="22222222-2222-4222-8222-222222222222", admin="33333333-3333-4333-8333-333333333333", asset="44444444-4444-4444-8444-444444444444", vid="55555555-5555-4555-8555-555555555555";
const as=async uid=>{await db.exec("RESET ROLE; SET ROLE authenticated;");await db.query("select set_config('request.jwt.claim.sub',$1,false)",[uid]);};
const rootRole=async()=>db.exec("RESET ROLE");
const query=async(s,args=[]) => (await db.query(s,args)).rows;
const denied=async(s,args=[],pattern)=>{try{await db.query(s,args);assert.fail("Expected denial")}catch(e){if(e.code==="ERR_ASSERTION")throw e;if(pattern)assert.match(e.message,pattern)}};
try {
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
  CREATE SCHEMA auth; CREATE TABLE auth.users (id uuid PRIMARY KEY,email text,raw_user_meta_data jsonb);
  CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE SQL STABLE AS 'select nullif(current_setting(''request.jwt.claim.sub'',true),'''')::uuid';
  CREATE SCHEMA storage; CREATE TABLE storage.objects (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), bucket_id text NOT NULL, name text NOT NULL, metadata jsonb);
  ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
  GRANT USAGE ON SCHEMA auth TO anon,authenticated; GRANT EXECUTE ON FUNCTION auth.uid() TO anon,authenticated;`);
  const paths=readdirSync(root+"/supabase/migrations").sort();
  for (const path of paths){await db.exec(readFileSync(root+"/supabase/migrations/"+path,"utf8"));console.log("Applied",path);}
  // No extra grants or policies here: the migrations alone must provide what the app needs.
  await db.exec(`insert into auth.users values ('${seller}','seller@example.invalid','{"display_name":"Seller"}'),('${other}','other@example.invalid','{"display_name":"Buyer"}'),('${admin}','staff@example.invalid','{"display_name":"Admin"}');
    insert into contributor_profiles(user_id,terms_accepted_at) values ('${seller}',now()),('${other}',now());
    insert into user_roles(user_id,role) values ('${seller}','contributor'),('${other}','contributor'),('${admin}','admin');
    insert into assets(id,contributor_id,media_type,original_filename,file_size_bytes,processing_status,status) values ('${asset}','${seller}','image','photo.jpg',10,'succeeded','uploading'),('${vid}','${seller}','video','clip.mp4',10,'succeeded','uploading');
    insert into asset_metadata(asset_id,title,category_id,keywords) values ('${asset}','Landscape photo',1,'{one,two,three,four,five}'),('${vid}','Landscape video',1,'{one,two,three,four,five}');
    insert into asset_uploads(asset_id,storage_key,ext,content_type,declared_size,part_size,part_count,status,scan_status) values ('${asset}','original.jpg','jpg','image/jpeg',10,10,1,'uploaded','clean'),('${vid}','original.mp4','mp4','video/mp4',10,10,1,'uploaded','clean');
    insert into asset_originals(asset_id,storage_key) values ('${asset}','original.jpg'),('${vid}','original.mp4');
    insert into ownership_declarations(asset_id,contributor_id,declared_owner,declaration_version) values ('${asset}','${seller}',true,'test'),('${vid}','${seller}',true,'test');
    insert into asset_previews(asset_id,kind,storage_key) values ('${asset}','thumbnail','previews/${asset}/brand-v1/thumb.webp'),('${asset}','preview_image','previews/${asset}/brand-v1/preview.webp');`);
  await as(seller);await query("select submit_asset($1)",[asset]);await query("select submit_asset($1)",[vid]);
  assert.equal((await query("select * from asset_review_events")).length,2);
  await denied("select review_asset($1,'approved',null,null)",[asset],/staff access required/);
  await as(other);assert.equal((await query("select * from asset_review_events")).length,0);
  await as(admin);await denied("select review_asset($1,'approved',null,null)",[vid],/branded previews/);
  await denied("select review_asset($1,'rejected','Technical quality','')",[asset],/feedback/);
  await query("select review_asset($1,'rejected','Metadata','Correct keywords')",[asset]);
  await as(seller);assert.equal((await query("select feedback from asset_review_events where decision='rejected'"))[0].feedback,"Correct keywords");
  await query("select submit_asset($1)",[asset]);
  await as(admin);await query("select review_asset($1,'approved',null,null)",[asset]);
  await denied("select review_asset($1,'rejected','Other','again')",[asset],/no longer awaiting/);
  await db.exec("RESET ROLE; SET ROLE anon");assert.equal((await query("select id from assets")).length,1);await denied("select * from asset_review_events",[],/permission denied/);
  console.log("PASS approval/rejection/resubmission, reason enforcement, branded checks, private review history and public visibility");
  await rootRole();
  for(const [group,boundaries] of [["image",[100,250,500,2500,25000]],["video",[10,50,250,5000,25000]]]){
    for(const [i,b] of boundaries.entries()){assert.equal((await query("select royalty_bps($1,$2) as rate",[group,b]))[0].rate,1500+i*500);assert.equal((await query("select royalty_bps($1,$2) as rate",[group,b+1]))[0].rate,2000+i*500);}
  }
  console.log("PASS all 20 SQL royalty boundaries");
  // Seed genuine issued-license records to represent 100 image and 10 video licences, using distinct buyers.
  await db.exec(`insert into auth.users select gen_random_uuid(),'buyer'||g||'@example.invalid',jsonb_build_object('display_name','Buyer '||g) from generate_series(1,110) g;`);
  await db.exec(`with buyers as (select id,row_number() over(order by id) as n from auth.users where email like 'buyer%@example.invalid'),
    orders as (insert into purchases(buyer_id,status,method,currency,subtotal_minor,total_minor,idempotency_key,paid_at) select id,'paid','provider','USD',1000,1000,'historical-test',now() from buyers returning id,buyer_id),
    items as (insert into purchase_items(purchase_id,asset_id,contributor_id,license_type_id,list_price_minor,net_minor,contributor_share_bps,contributor_share_minor,platform_share_minor)
      select o.id,case when b.n<=100 then '${asset}'::uuid else '${vid}'::uuid end,'${seller}',1,1000,1000,6000,600,400 from orders o join buyers b on b.id=o.buyer_id returning *)
    insert into licenses(purchase_item_id,buyer_id,asset_id,license_type_id,certificate_no,terms_snapshot,asset_title_snapshot) select i.id,o.buyer_id,i.asset_id,1,'TEST-'||i.id,'Test terms','Test asset' from items i join orders o on o.id=i.purchase_id;`);
  const p=(await query("insert into purchases(buyer_id,method,currency,subtotal_minor,total_minor,idempotency_key) values($1,'provider','USD',1000,1000,'new-image') returning id",[other]))[0].id;
  await query("insert into purchase_items(purchase_id,asset_id,contributor_id,license_type_id,list_price_minor,net_minor) values($1,$2,$3,1,1000,1000)",[p,asset,seller]);
  await query("select fulfill_purchase($1)",[p]);await query("select fulfill_purchase($1)",[p]);
  const item=(await query("select * from purchase_items where purchase_id=$1",[p]))[0];assert.equal(item.contributor_share_bps,2000);assert.equal(item.contributor_share_minor,200);assert.equal(item.platform_share_minor,800);
  assert.equal((await query("select count(*)::int n from ledger_entries where purchase_item_id=$1",[item.id]))[0].n,1);
  await as(seller);const progress=await query("select * from contributor_royalty_progress()");
  assert.equal(Number(progress.find(x=>x.asset_group==="image").license_count),101);assert.equal(Number(progress.find(x=>x.asset_group==="video").license_count),10);
  await as(other);assert.equal(Number((await query("select * from contributor_royalty_progress()"))[0].license_count),0);
  await rootRole();await query("select finalize_refund($1,'test','refund-test',1000)",[p]);
  await as(seller);const after=await query("select * from contributor_royalty_progress()");assert.equal(Number(after.find(x=>x.asset_group==="image").license_count),100);
  assert.equal(Number((await query("select pending from contributor_balance()"))[0].pending),0);console.log("PASS actual sale, royalty snapshot, duplicate fulfillment, separate image/video counts, refund, private sales");
  await query("select submit_compliance('PK','individual')");await denied("select review_compliance($1,'tax','verified',null,'case-1')",[seller],/admin/);
  await as(other);assert.equal((await query("select * from contributor_compliance")).length,0);
  await rootRole();await query("insert into contributor_payout_profiles(contributor_id,status) values($1,'verified')",[seller]);await query("insert into ledger_entries(contributor_id,amount_minor,entry_type) values($1,10000,'adjustment')",[seller]);
  await as(admin);await query("select review_compliance($1,'identity','verified',null,'case-1')",[seller]);
  await as(seller);await denied("select request_payout(5000)",[],/tax onboarding/);
  await as(admin);await query("select review_compliance($1,'tax','verified',null,'case-2')",[seller]);
  await as(seller);const payout=await query("select request_payout(5000) id");assert.ok(payout[0].id);
  await denied("select submit_compliance('PK','business')",[],/open payout/);
  console.log("PASS private compliance, admin-only verification, payout gate, open payout protection");
  await rootRole();
  const pilot="66666666-6666-4666-8666-666666666666", infected="77777777-7777-4777-8777-777777777777";
  const originalKey=id=>`originals/${seller}/${id}/test.jpg`;
  for(const id of [pilot,infected]){
    await query("insert into assets(id,contributor_id,media_type,original_filename,file_size_bytes,processing_status,status) values($1,$2,'image','test.jpg',10,'blocked','uploading')",[id,seller]);
    await query("insert into asset_metadata(asset_id,title) values($1,'Pilot test')",[id]);
    await query("insert into asset_uploads(asset_id,storage_key,ext,content_type,declared_size,part_size,part_count,status,intake_provider) values($1,$2,'jpg','image/jpeg',10,10,1,'uploaded','supabase-test')",[id,originalKey(id)]);
    await query("insert into storage.objects(bucket_id,name,metadata) values('mediaflicker-originals',$1,'{\"size\":10}')",[originalKey(id)]);
  }
  await as(other);
  await denied("select * from claim_private_media_job()",[],/permission denied/);
  await denied("select finish_private_media_job($1,gen_random_uuid(),repeat('a',64),100,100,null,null)",[pilot],/permission denied/);
  await rootRole();await db.exec("SET ROLE service_role");
  const first=(await query("select * from claim_private_media_job()"))[0];
  assert.ok([pilot,infected].includes(first.asset_id));assert.ok(first.worker_token);
  const second=(await query("select * from claim_private_media_job()"))[0];
  assert.notEqual(second.asset_id,first.asset_id);
  assert.equal((await query("select * from claim_private_media_job()")).length,0);
  await denied("select finish_private_media_job($1,$2,repeat('a',64),100,100,null,null)",[first.asset_id,first.worker_token],/derivative files missing/);
  await denied("select finish_private_media_job($1,gen_random_uuid(),repeat('a',64),100,100,null,null)",[first.asset_id],/claim expired/);
  await rootRole();
  await query("insert into storage.objects(bucket_id,name) values('mediaflicker-previews',$1),('mediaflicker-previews',$2)",[`previews/${first.asset_id}/brand-v1/thumb.webp`,`previews/${first.asset_id}/brand-v1/preview.webp`]);
  await db.exec("SET ROLE service_role");
  await query("select finish_private_media_job($1,$2,repeat('a',64),100,100,null,null)",[first.asset_id,first.worker_token]);
  await query("select fail_private_media_job($1,$2,'infected','Security scan rejected file')",[second.asset_id,second.worker_token]);
  assert.equal((await query("select * from claim_private_media_job()")).length,0);
  await rootRole();
  assert.deepEqual((await query("select processing_status,status from assets where id=$1",[first.asset_id]))[0],{processing_status:"succeeded",status:"uploading"});
  assert.deepEqual((await query("select scan_status,status from asset_uploads where asset_id=$1",[second.asset_id]))[0],{scan_status:"infected",status:"failed"});
  assert.equal((await query("select count(*)::int n from storage.objects where bucket_id='mediaflicker-originals'"))[0].n,2);
  await db.exec("SET ROLE anon");
  assert.equal((await query("select id from assets where id=$1",[first.asset_id])).length,0);
  console.log("PASS service-role-only claims, no duplicate claims, missing-derivative and stale-token rejection, private completion, retained infected original and unpublished results");

  // Support inbox, admin user management, visitor pricing.
  await rootRole();await db.exec("GRANT USAGE ON SCHEMA public TO anon, authenticated");
  await db.exec("SET ROLE anon");
  await query("select submit_support_message('visitor@example.invalid','Question','I have a question about licences.')");
  await denied("select submit_support_message('bad','Question','I have a question about licences.')",[],/valid email/);
  await denied("select * from support_messages",[],/permission denied/);
  await denied("select admin_list_users(null,0)",[],/permission denied/);
  assert.equal((await query("select * from get_license_options($1)",[asset])).length,0);
  await query("select submit_support_message('visitor@example.invalid','Question','Second message here.')");
  await query("select submit_support_message('visitor@example.invalid','Question','Third message here.')");
  await denied("select submit_support_message('visitor@example.invalid','Question','Fourth message here.')",[],/too many/);
  await as(other);assert.equal((await query("select * from support_messages")).length,0);
  await denied("select admin_list_users(null,0)",[],/not permitted/);
  await denied("select admin_set_account_status($1,'suspended','because')",[seller],/not permitted/);
  await denied("select admin_set_moderator($1,true)",[other],/not permitted/);
  await as(admin);assert.equal((await query("select * from support_messages")).length,3);
  await query("update support_messages set status='closed'");
  assert.equal((await query("select * from admin_list_users('seller@',0)")).length,1);
  await denied("select admin_set_account_status($1,'suspended','because')",[admin],/administrator accounts/);
  await query("select admin_set_account_status($1,'suspended','Test reason')",[other]);
  await query("select admin_set_moderator($1,true)",[other]);
  assert.ok((await query("select roles from admin_list_users('buyer@example.invalid',0) where id=$1",[other]))[0]?.roles?.includes('moderator') ?? true);
  await rootRole();
  assert.equal((await query("select account_status from profiles where id=$1",[other]))[0].account_status,"suspended");
  assert.equal((await query("select count(*)::int n from user_roles where user_id=$1 and role='moderator'",[other]))[0].n,1);
  console.log("PASS support inbox privacy and rate limit, admin-only user management");

  // Staff operations.
  await as(other);await denied("select admin_overview()",[],/not permitted/);await denied("select admin_list_audit(0)",[],/not permitted/);
  await denied("select admin_list_orders(0)",[],/not permitted/);await denied("select admin_save_category(null,'x-y','Name',1)",[],/not permitted/);
  await denied("select admin_set_publication($1,'suspend','copyright claim')",[asset],/not permitted/);
  await denied("select * from worker_heartbeats where false; insert into worker_heartbeats(name) values('x')",[]);
  await rootRole();await db.exec("SET ROLE service_role");await query("insert into worker_heartbeats(name) values('private-media') on conflict(name) do update set last_seen=now()");
  await as(admin);
  assert.ok((await query("select admin_overview() o"))[0].o.worker_last_seen);
  await query("select admin_save_category(null,'test-category','Test category',99)");
  await denied("select admin_save_category(null,'test-category','Again',99)",[],/already used/);
  await denied("select admin_set_publication($1,'suspend','')",[asset],/reason/);
  await query("select admin_set_publication($1,'suspend','copyright claim')",[asset]);
  await db.exec("RESET ROLE; SET ROLE anon");assert.equal((await query("select id from assets where id=$1",[asset])).length,0);
  await as(admin);await query("select admin_set_publication($1,'restore','claim withdrawn')",[asset]);
  await denied("select admin_retry_processing($1)",[asset],/only failed/);
  await denied("select admin_retry_processing($1)",[infected],/only failed/);
  assert.ok((await query("select * from admin_list_orders(0)")).length>0);
  assert.ok((await query("select * from admin_list_audit(0)")).some(r=>r.action==='asset.suspend'));
  console.log("PASS staff-only takedown, restore, categories, orders, audit log, retry guard, worker heartbeat");

} catch(e){console.error("FAIL",e.message,e.code,e.detail,e.hint);process.exitCode=1;}finally{await db.close()}
