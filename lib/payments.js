import { createHmac, timingSafeEqual } from 'node:crypto';
import { db, transaction, lockEngine, month } from './db';
import { z } from 'zod';
export function signature(raw) {
  if (!process.env.WEBHOOK_SECRET) throw Error('Webhook secret missing');
  return createHmac('sha256',process.env.WEBHOOK_SECRET).update(raw).digest('hex');
}
export function validSignature(raw, supplied) {
  if (!supplied || !/^[a-f0-9]{64}$/i.test(supplied)) return false;
  return timingSafeEqual(Buffer.from(signature(raw),'hex'),Buffer.from(supplied,'hex'));
}
export async function subscribe(providerId) {
  return transaction(async tx=>{
    const provider=await tx.provider.findUnique({where:{id:providerId}});
    if (!provider) throw Error('Provider not found');
    const sub=await tx.subscription.create({data:{providerId}});
    const payment=await tx.payment.create({data:{subscriptionId:sub.id}});
    return {subscriptionId:sub.id,reference:payment.reference,status:'PENDING'};
  });
}
export const eventSchema=z.object({eventId:z.string().min(1).max(120),reference:z.string().min(1).max(120),outcome:z.enum(['SUCCESS','FAILED'])});
export async function processPayment(input) {
  const event=eventSchema.parse(input);
  return transaction(async tx=>{
    await lockEngine(tx);
    const existing=await tx.paymentEvent.findUnique({where:{id:event.eventId}});
    const payment=await tx.payment.findUnique({where:{reference:event.reference},include:{subscription:true}});
    if (!payment) throw Error('Payment not found');
    if (existing) {
      if (existing.paymentId!==payment.id || existing.outcome!==event.outcome) throw Error('Event identifier conflict');
      return {duplicate:true,status:payment.status};
    }
    if (payment.status!=='PENDING') throw Error('Payment already finalized');
    await tx.paymentEvent.create({data:{id:event.eventId,paymentId:payment.id,outcome:event.outcome}});
    await tx.payment.update({where:{id:payment.id},data:{status:event.outcome}});
    if (event.outcome==='SUCCESS') {
      await tx.subscription.update({where:{id:payment.subscriptionId},data:{status:'ACTIVE'}});
      const providerId=payment.subscription.providerId;
      await tx.monthlyQuota.upsert({where:{providerId_month:{providerId,month:month()}},create:{providerId,month:month(),used:0},update:{used:0}});
    } else await tx.subscription.update({where:{id:payment.subscriptionId},data:{status:'FAILED'}});
    return {duplicate:false,status:event.outcome};
  });
}
