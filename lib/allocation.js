import { db, month, lockEngine, transaction } from './db';
import { z } from 'zod';
export const enquirySchema = z.object({
  customerName:z.string().trim().min(2).max(100),
  mobileNumber:z.string().trim().regex(/^[6-9]\d{9}$/, 'Enter a valid 10-digit Indian mobile number'),
  city:z.string().trim().min(2).max(100),
  serviceId:z.coerce.number().int().min(1).max(3),
  description:z.string().trim().min(5).max(2000)
});
const rules = {
  1:{mandatory:[1], pool:[2,3,4], count:2},
  2:{mandatory:[5], pool:[6,7,8], count:2},
  3:{mandatory:[1,4], pool:[2,3,5,6,7,8], count:1}
};
async function pending(tx, leadId, reason) {
  await tx.lead.update({where:{id:leadId},data:{status:'PENDING_ALLOCATION',pendingReason:reason}});
  await tx.allocationHistory.create({data:{leadId,outcome:'PENDING',reason}});
  return {id:leadId,status:'PENDING_ALLOCATION',reason};
}
// All allocation, quota reset and provider mutation paths take the same transaction lock.
export async function distributeLead(tx, leadId) {
  await lockEngine(tx);
  const lead = await tx.lead.findUniqueOrThrow({where:{id:leadId}});
  if (lead.status==='ALLOCATED') return {id:leadId,status:lead.status};
  const rule=rules[lead.serviceId];
  const providers=await tx.provider.findMany({include:{services:true,quotas:{where:{month:month()}}}});
  const eligible=id=>{
    const p=providers.find(x=>x.id===id);
    if (!p || !p.active) return 'Provider '+id+' is inactive or unavailable';
    if (!p.services.some(s=>s.serviceId===lead.serviceId)) return 'Provider '+id+' does not offer this service';
    if ((p.quotas[0]?.used||0)>=p.monthlyQuota) return 'Provider '+id+' has exhausted monthly quota';
    return null;
  };
  for (const id of rule.mandatory) {
    const reason=eligible(id);
    if (reason) return pending(tx,leadId,reason);
  }
  const cursor=await tx.rotation.findUniqueOrThrow({where:{serviceId:lead.serviceId}});
  const ordered=[...rule.pool.filter(id=>id>cursor.lastProviderId),...rule.pool.filter(id=>id<=cursor.lastProviderId)];
  const chosen=ordered.filter(id=>!eligible(id)).slice(0,rule.count);
  if (chosen.length<rule.count) return pending(tx,leadId,'Insufficient active providers with remaining monthly quota');
  for (const providerId of [...rule.mandatory,...chosen]) {
    const assignment=await tx.leadAssignment.create({data:{leadId,providerId}});
    await tx.monthlyQuota.upsert({where:{providerId_month:{providerId,month:month()}},create:{providerId,month:month(),used:1},update:{used:{increment:1}}});
    await tx.notification.create({data:{assignmentId:assignment.id,providerId}});
  }
  await tx.rotation.update({where:{serviceId:lead.serviceId},data:{lastProviderId:chosen.at(-1)}});
  await tx.lead.update({where:{id:leadId},data:{status:'ALLOCATED',pendingReason:null}});
  await tx.allocationHistory.create({data:{leadId,outcome:'ALLOCATED'}});
  return {id:leadId,status:'ALLOCATED'};
}
export async function submitLead(input) {
  const data=enquirySchema.parse(input);
  return transaction(async tx=>{
    await lockEngine(tx);
    const lead=await tx.lead.create({data});
    return distributeLead(tx,lead.id);
  });
}
export async function retryPendingAllocation(id) {
  return transaction(tx=>distributeLead(tx,id));
}
