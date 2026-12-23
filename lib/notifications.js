import { db } from './db';
import nodemailer from 'nodemailer';
// Claim each row before sending so concurrent retry requests cannot send it twice.
export async function deliverNotifications({simulateFailure=false,leadId,limit=100}={}) {
  const stale=new Date(Date.now()-5*60*1000);
  const rows=await db.notification.findMany({
    where:{OR:[{status:{in:['PENDING','FAILED']}},{status:'SENDING',updatedAt:{lt:stale}}],...(leadId?{assignment:{leadId}}:{})},
    include:{provider:true,assignment:{include:{lead:{include:{service:true}}}}},take:limit,orderBy:{createdAt:'asc'}
  });
  const results=[];
  async function deliver(row) {
    const claim=await db.notification.updateMany({where:{id:row.id,status:row.status,...(row.status==='SENDING'?{updatedAt:{lt:stale}}:{})},data:{status:'SENDING',attempts:{increment:1}}});
    if (!claim.count) return;
    try {
      if (simulateFailure) throw Error('Simulated delivery failure');
      if (process.env.NOTIFICATION_MODE!=='development') {
        if (!process.env.SMTP_HOST || !process.env.SMTP_FROM) throw Error('SMTP is not configured');
        const transport=nodemailer.createTransport({host:process.env.SMTP_HOST,port:Number(process.env.SMTP_PORT||587),secure:Number(process.env.SMTP_PORT)===465,connectionTimeout:5000,greetingTimeout:5000,socketTimeout:10000,auth:process.env.SMTP_USER?{user:process.env.SMTP_USER,pass:process.env.SMTP_PASS}:undefined});
        const l=row.assignment.lead;
        await transport.sendMail({messageId:'<'+row.id+'@prowider.invalid>',from:process.env.SMTP_FROM,to:row.provider.email,subject:'New Prowider enquiry',text:[l.customerName,l.mobileNumber,l.city,l.service.name,l.description].join('\n')});
      }
      await db.notification.update({where:{id:row.id},data:{status:'SENT',error:null}});
      results.push({id:row.id,status:'SENT'});
    } catch(e) {
      await db.notification.update({where:{id:row.id},data:{status:'FAILED',error:simulateFailure?'Simulated delivery failure':'Delivery failed; retry available'}});
      results.push({id:row.id,status:'FAILED'});
    }
  }
  for (let i=0;i<rows.length;i+=3) await Promise.all(rows.slice(i,i+3).map(deliver));
  return results;
}
