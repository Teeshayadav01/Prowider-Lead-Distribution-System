import { NextResponse, after } from 'next/server';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { db, month } from '@/lib/db';
import { currentUser, signSession, sessionOptions } from '@/lib/auth';
import { submitLead, retryPendingAllocation } from '@/lib/allocation';
import { deliverNotifications } from '@/lib/notifications';
import { subscribe, validSignature, processPayment, signature } from '@/lib/payments';
import { randomUUID, randomInt } from 'node:crypto';
import { requestLimit, consumeLimit } from '@/lib/rate-limit';
import { testToolsEnabled } from '@/lib/test-access';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const json=(data,status=200)=>NextResponse.json(data,{status,headers:{'Cache-Control':'no-store'}});
function limited(result) {
  return NextResponse.json({error:'Too many requests. Please try again later.'},{status:429,headers:{'Cache-Control':'no-store','Retry-After':String(result.retryAfter)}});
}
function notifyAfterResponse(leadId) {
  after(async()=>{
    try { await deliverNotifications({leadId}); }
    catch { console.error('Notification delivery deferred for retry'); }
  });
}
async function handle(req,ctx) {
  const path=(await ctx.params).path.join('/');
  const method=req.method;
  try {
    // Browser mutations must originate on this site. Webhooks authenticate by HMAC.
    if (method==='POST' && path!=='webhook/payment-success') {
      const origin=req.headers.get('origin');
      if (origin && new URL(origin).host!==req.headers.get('host')) return json({error:'Invalid origin'},403);
    }
    if (method==='POST' && path==='login') {
      const ipLimit=await requestLimit(req,'login');
      if (!ipLimit.allowed) return limited(ipLimit);
      const data=z.object({email:z.string().email(),password:z.string().min(1).max(200)}).parse(await req.json());
      const accountLimit=await consumeLimit('login-account',data.email.toLowerCase(),30,900);
      if (!accountLimit.allowed) return limited(accountLimit);
      const user=await db.user.findUnique({where:{email:data.email.toLowerCase()}});
      if (!user || !['ADMIN','TESTER'].includes(user.role) || !await bcrypt.compare(data.password,user.passwordHash)) return json({error:'Invalid credentials'},401);
      const res=json({ok:true});
      res.cookies.set('prowider_session',await signSession(user),sessionOptions);
      return res;
    }
    if (method==='POST' && path==='leads') {
      const limit=await requestLimit(req,'enquiry');
      if (!limit.allowed) return limited(limit);
      const result=await submitLead(await req.json());
      if (result.status==='ALLOCATED') notifyAfterResponse(result.id);
      return json(result,201);
    }
    if (method==='POST' && path==='webhook/payment-success') {
      const raw=await req.text();
      if (!validSignature(raw,req.headers.get('x-webhook-signature'))) return json({error:'Invalid signature'},401);
      return json(await processPayment(JSON.parse(raw)));
    }
    const user=await currentUser();
    if (!user) return json({error:'Authentication required'},401);
    if ((path==='ops' || path.startsWith('ops/')) && !testToolsEnabled()) return json({error:'Not found'},404);
    if (method==='POST' && path==='logout') {
      const res=json({ok:true});res.cookies.set('prowider_session','',{...sessionOptions,maxAge:0});return res;
    }
    if (path==='notifications/retry') {
      if (user.role!=='ADMIN') return json({error:'Forbidden'},403);
      if (method==='POST') {
        after(async()=>{try { await deliverNotifications({limit:3}); } catch { console.error('Notification retry failed'); }});
        return json({status:'Retry scheduled'},202);
      }
    }
    if (method==='GET' && path==='dashboard') {
      const params=new URL(req.url).searchParams;
      const search=(params.get('search')||'').slice(0,100);
      const service=Number(params.get('service')||0);
      const page=Math.max(1,Math.min(100000,Number(params.get('page'))||1));
      const leadSearch={OR:[
        {customerName:{contains:search,mode:'insensitive'}},
        {mobileNumber:{contains:search}},
        {city:{contains:search,mode:'insensitive'}}
      ]};
      const where={
        ...(service>=1&&service<=3?{services:{some:{serviceId:service}}}:{}),
        ...(search?{OR:[{name:{contains:search,mode:'insensitive'}},{assignments:{some:{lead:leadSearch}}}]}:{})
      };
      const [providers,total]=await Promise.all([
        db.provider.findMany({
          where,orderBy:{id:'asc'},skip:(page-1)*4,take:4,
          include:{
            services:{include:{service:true}},
            quotas:{where:{month:month()}},
            assignments:{orderBy:{createdAt:'desc'},include:{lead:{include:{service:true}}}}
          }
        }),
        db.provider.count({where})
      ]);
      return json({providers,total,page,month:month()});
    }
    if (method==='GET' && path==='ops') {
      const [providers,pending,notifications]=await Promise.all([
        db.provider.findMany({orderBy:{id:'asc'},include:{quotas:{where:{month:month()}}}}),
        db.lead.findMany({where:{status:'PENDING_ALLOCATION'},orderBy:{createdAt:'desc'},take:100}),
        db.notification.findMany({where:{status:{in:['FAILED','PENDING']}},take:100})
      ]);
      return json({providers,pending,notifications});
    }
    if (method==='POST' && path==='subscribe') {
      const {providerId}=z.object({providerId:z.number().int().min(1).max(8)}).parse(await req.json());
      return json(await subscribe(providerId),201);
    }
    if (method==='POST' && path==='ops/retry-allocation') {
      const {id}=z.object({id:z.string().min(1)}).parse(await req.json());
      const result=await retryPendingAllocation(id);
      if (result.status==='ALLOCATED') notifyAfterResponse(result.id);
      return json(result);
    }
    if (method==='POST' && path==='ops/notifications') {
      const {simulateFailure}=z.object({simulateFailure:z.boolean().optional()}).parse(await req.json());
      return json({results:await deliverNotifications({simulateFailure})});
    }
    if (method==='POST' && path==='ops/payment') {
      const {providerId,mode}=z.object({providerId:z.number().int().min(1).max(8),mode:z.enum(['SUCCESS','FAILED','DUPLICATE','INVALID'])}).parse(await req.json());
      const {reference}=await subscribe(providerId);
      const event={eventId:randomUUID(),reference,outcome:mode==='FAILED'?'FAILED':'SUCCESS'};
      const raw=JSON.stringify(event);
      const sig=mode==='INVALID'?'0'.repeat(64):signature(raw);
      if (!validSignature(raw,sig)) return json({result:'Invalid signature rejected',reference});
      const result=await processPayment(event);
      const repeat=mode==='DUPLICATE'?await processPayment(event):undefined;
      return json({reference,result,repeat});
    }
    if (method==='POST' && path==='ops/notification-failure') {
      const {serviceId}=z.object({serviceId:z.number().int().min(1).max(3)}).parse(await req.json());
      const lead=await submitLead({customerName:'Notification test',mobileNumber:'9'+String(randomInt(1000000000)).padStart(9,'0'),city:'Test city',serviceId,description:'Notification failure simulation'});
      const results=lead.status==='ALLOCATED'?await deliverNotifications({simulateFailure:true,leadId:lead.id}):[];
      return json({lead,results});
    }
    return json({error:'Not found'},404);
  } catch(e) {
    if (e instanceof z.ZodError || e instanceof SyntaxError) return json({error:'Please check the submitted fields.',fields:e instanceof z.ZodError?e.flatten().fieldErrors:undefined},400);
    if (e.code==='P2002') return json({error:'This mobile number has already submitted an enquiry for this service.'},409);
    console.error('API error',path,e.message);
    return json({error:'Unable to complete the request. Please try again.'},500);
  }
}
export const GET=handle;
export const POST=handle;
