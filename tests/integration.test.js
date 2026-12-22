const {test,after}=require('node:test');
const assert=require('node:assert/strict');
const {createHmac}=require('node:crypto');
const {PrismaClient}=require('@prisma/client');
const db=new PrismaClient();
const base=process.env.TEST_BASE_URL||'http://127.0.0.1:3100';
if (process.env.RUN_INTEGRATION!=='1') throw Error('Set RUN_INTEGRATION=1 only against a disposable seeded database');
let counter=7000000000;
const input=(serviceId,mobileNumber=String(++counter))=>({customerName:'Test customer',mobileNumber,city:'Test city',serviceId,description:'Integration test enquiry'});
async function request(path,data,cookie,headers={}) {
  const r=await fetch(base+'/api/'+path,{method:data===undefined?'GET':'POST',headers:{...(data===undefined?{}:{'content-type':'application/json'}),...(cookie?{cookie}:{}),...headers},body:data===undefined?undefined:typeof data==='string'?data:JSON.stringify(data)});
  return {status:r.status,body:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]};
}
const lead=data=>request('leads',data);
let cookie;
test('authentication and public submission',async()=>{
  assert.equal((await request('dashboard')).status,401);
  const login=await request('login',{email:process.env.ADMIN_EMAIL,password:process.env.ADMIN_PASSWORD});
  assert.equal(login.status,200);cookie=login.cookie;
  const first=await lead(input(1,'7999999999'));assert.equal(first.body.status,'ALLOCATED');
  assert.equal((await lead(input(1,'7999999999'))).status,409);
  assert.equal((await lead(input(2,'7999999999'))).status,201);
});
test('mandatory providers and fair rotation',async()=>{
  for (const [service,mandatory] of [[1,[1]],[2,[5]],[3,[1,4]]]) {
    const r=await lead(input(service));assert.equal(r.status,201);
    const a=await db.leadAssignment.findMany({where:{leadId:r.body.id}});
    assert.equal(a.length,3);for(const id of mandatory)assert(a.some(x=>x.providerId===id));
  }
  const r1=await lead(input(2)),r2=await lead(input(2));
  if(r1.body.status==='ALLOCATED'&&r2.body.status==='ALLOCATED') {
    const a=await db.leadAssignment.findMany({where:{leadId:r1.body.id,providerId:{not:5}}});
    const b=await db.leadAssignment.findMany({where:{leadId:r2.body.id,providerId:{not:5}}});
    assert.notDeepEqual(a.map(x=>x.providerId).sort(),b.map(x=>x.providerId).sort());
  }
});
test('20 concurrent duplicates and distinct submissions',async()=>{
  const same=await Promise.all(Array.from({length:20},()=>lead(input(3,'7888888888'))));
  assert.equal(same.filter(r=>r.status===201).length,1);assert.equal(same.filter(r=>r.status===409).length,19);
  const distinct=await Promise.all(Array.from({length:20},()=>lead(input(1))));
  assert(distinct.every(r=>r.status===201));
  for(const r of distinct){
    const count=await db.leadAssignment.count({where:{leadId:r.body.id}});
    assert.equal(count,r.body.status==='ALLOCATED'?3:0);
  }
  const quotas=await db.monthlyQuota.findMany();assert(quotas.every(q=>q.used<=10));
});
test('inactive mandatory provider and quota competition',async()=>{
  await db.provider.update({where:{id:5},data:{active:false}});
  const inactive=await lead(input(2));assert.equal(inactive.body.status,'PENDING_ALLOCATION');
  assert.equal(await db.leadAssignment.count({where:{leadId:inactive.body.id}}),0);
  await db.provider.update({where:{id:5},data:{active:true}});
  const month=new Date().toISOString().slice(0,7);
  await db.monthlyQuota.upsert({where:{providerId_month:{providerId:5,month}},create:{providerId:5,month,used:9},update:{used:9}});
  // Ensure the optional pool has capacity for the last mandatory slot.
  for (const providerId of [6,7,8]) await db.monthlyQuota.upsert({where:{providerId_month:{providerId,month}},create:{providerId,month,used:0},update:{used:0}});
  const both=await Promise.all([lead(input(2)),lead(input(2))]);
  assert.equal(both.filter(r=>r.body.status==='ALLOCATED').length,1);
  assert.equal(both.filter(r=>r.body.status==='PENDING_ALLOCATION').length,1);
});
test('signed payments, idempotency and failure',async()=>{
  const sub=await request('subscribe',{providerId:1},cookie);assert.equal(sub.status,201);
  const event={eventId:'test-success',reference:sub.body.reference,outcome:'SUCCESS'};
  const raw=JSON.stringify(event);
  const sign=s=>createHmac('sha256',process.env.WEBHOOK_SECRET).update(s).digest('hex');
  assert.equal((await request('webhook/payment-success',raw,null,{'x-webhook-signature':'0'.repeat(64)})).status,401);
  assert.equal((await request('webhook/payment-success',raw,null,{'x-webhook-signature':sign(raw)})).status,200);
  const month=new Date().toISOString().slice(0,7);
  await db.monthlyQuota.update({where:{providerId_month:{providerId:1,month}},data:{used:1}});
  const repeat=await request('webhook/payment-success',raw,null,{'x-webhook-signature':sign(raw)});
  assert.equal(repeat.body.duplicate,true);
  assert.equal((await db.monthlyQuota.findUnique({where:{providerId_month:{providerId:1,month}}})).used,1);
  const failed=await request('subscribe',{providerId:2},cookie);
  const f=JSON.stringify({eventId:'test-failed',reference:failed.body.reference,outcome:'FAILED'});
  assert.equal((await request('webhook/payment-success',f,null,{'x-webhook-signature':sign(f)})).body.status,'FAILED');
});
test('notification failure and retry preserve assignments',async()=>{
  const assignment=await db.leadAssignment.findFirst();
  const n=await db.notification.findUnique({where:{assignmentId:assignment.id}});
  await db.notification.update({where:{id:n.id},data:{status:'PENDING'}});
  await request('ops/notifications',{simulateFailure:true},cookie);
  assert.equal((await db.notification.findUnique({where:{id:n.id}})).status,'FAILED');
  await request('ops/notifications',{},cookie);
  assert.equal((await db.notification.findUnique({where:{id:n.id}})).status,'SENT');
  assert.equal(await db.leadAssignment.count({where:{id:assignment.id}}),1);
});
test('dashboard reads newly allocated leads without a server restart',async()=>{
  const before=await request('dashboard?search=LiveCheck',undefined,cookie);
  assert.equal(before.body.total,0);
  const month=new Date().toISOString().slice(0,7);
  await db.monthlyQuota.updateMany({where:{month},data:{used:0}});
  const r=await lead({...input(3),customerName:'LiveCheck'});
  assert.equal(r.status,201);
  assert.equal(r.body.status,'ALLOCATED');
  const after=await request('dashboard?search=LiveCheck',undefined,cookie);
  assert(after.body.total>0);
  assert(after.body.providers.some(p=>p.assignments.some(a=>a.lead.id===r.body.id)));
});
after(()=>db.$disconnect());
