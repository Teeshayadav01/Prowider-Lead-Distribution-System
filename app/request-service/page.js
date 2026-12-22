'use client';
import { useState } from 'react';
import { api } from '@/components/client';
export default function RequestService() {
  const [busy,setBusy]=useState(false),[message,setMessage]=useState(null),[fields,setFields]=useState({});
  async function submit(e) {
    e.preventDefault();const form=e.currentTarget;const data=Object.fromEntries(new FormData(form));
    setBusy(true);setMessage(null);setFields({});
    try {const r=await api('leads',data);setMessage({ok:true,text:r.status==='ALLOCATED'?'Your enquiry was submitted and distributed to providers.':'Your enquiry was saved and is pending provider allocation.'});form.reset();}
    catch(err){setMessage({text:err.message});setFields(err.fields||{});} finally {setBusy(false);}
  }
  return <div className="narrow"><div className="eyebrow">CUSTOMER PORTAL</div><h1>Request a service</h1><p>Tell us what you need. We’ll connect your enquiry with eligible providers.</p><form className="card form" onSubmit={submit}>
    {[['customerName','Customer name','text'],['mobileNumber','Mobile number','tel'],['city','City','text']].map(([name,label,type])=><label key={name}>{label}<input name={name} type={type} required maxLength={100} placeholder={name==='mobileNumber'?'10-digit mobile number':label}/>{fields[name]&&<small>{fields[name].join(', ')}</small>}</label>)}
    <label>Service type<select name="serviceId" required defaultValue=""><option value="" disabled>Select a service</option>{[1,2,3].map(i=><option key={i} value={i}>Service {i}</option>)}</select></label>
    <label>Description of requirement<textarea name="description" required minLength={5} maxLength={2000} rows={4} placeholder="Describe your requirement"/></label>
    {message&&<div role="status" className={'notice '+(message.ok?'good':'bad')}>{message.text}</div>}
    <button className="btn" disabled={busy}>{busy?'Submitting…':'Submit enquiry'}</button>
  </form></div>;
}
