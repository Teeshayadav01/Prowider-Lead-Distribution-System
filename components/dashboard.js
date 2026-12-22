'use client';
import { useEffect, useState } from 'react';
import { api } from './client';
import { Users, Gauge, Inbox } from 'lucide-react';
export default function Dashboard() {
  const [data,setData]=useState(null),[error,setError]=useState(''),[search,setSearch]=useState(''),[service,setService]=useState(''),[page,setPage]=useState(1);
  useEffect(()=>{
    let live=true;
    async function load(){try{const r=await api('dashboard?'+new URLSearchParams({search,service,page:String(page)}));if(live){setData(r);setError('');}}catch(e){if(live)setError(e.message);}}
    load();const timer=setInterval(load,4000);return()=>{live=false;clearInterval(timer);};
  },[search,service,page]);
  async function logout(){await api('logout',{});location.href='/login';}
  return <div className="wrap"><div className="heading"><div><div className="eyebrow">PROVIDER OPERATIONS</div><h1>Provider dashboard</h1><p>Monitor assignments and monthly capacity in real time.</p></div><button className="secondary" onClick={logout}>Sign out</button></div>
    <div className="toolbar"><input placeholder="Search provider, customer or city" value={search} onChange={e=>{setSearch(e.target.value);setPage(1);}}/><select value={service} onChange={e=>{setService(e.target.value);setPage(1);}}><option value="">All services</option>{[1,2,3].map(i=><option value={i} key={i}>Service {i}</option>)}</select><span className="live">● Live updates</span></div>
    {error&&<div className="notice bad">{error}</div>}{!data&&!error&&<p>Loading providers…</p>}
    {data?.providers.length===0&&<div className="card">No providers match your filters.</div>}
    <div className="providerGrid">{data?.providers.map(p=>{const used=p.quotas[0]?.used||0;return <article className="card provider" key={p.id}><div className="row"><div className="iconBox"><Users size={19}/></div><span className={'badge '+(p.active?'good':'bad')}>{p.active?'Active':'Inactive'}</span></div><h2>{p.name}</h2><div className="tags">{p.services.map(s=><span key={s.serviceId}>{s.service.name}</span>)}</div>
      <div className="quota"><Gauge size={16}/> Monthly quota <strong>{used} / {p.monthlyQuota}</strong></div><div className="track"><div style={{width:Math.min(100,used/p.monthlyQuota*100)+'%'}}/></div><small>{Math.max(0,p.monthlyQuota-used)} remaining · {data.month}</small>
      <h3 className="listTitle"><Inbox size={16}/> Received leads</h3>
      {p.assignments.length===0?<p className="empty">No leads received yet.</p>:<div className="leadList">{p.assignments.map(a=><div className="lead" key={a.id}><strong>{a.lead.customerName}</strong><small>{a.lead.mobileNumber} · {a.lead.city}</small><small>{a.lead.service.name} · {new Date(a.createdAt).toLocaleDateString()}</small><p>{a.lead.description}</p></div>)}</div>}
    </article>;})}</div>
    {data&&<div className="pagination"><button className="secondary" disabled={page===1} onClick={()=>setPage(page-1)}>Previous</button><span>Page {page} of {Math.max(1,Math.ceil(data.total/4))}</span><button className="secondary" disabled={page*4>=data.total} onClick={()=>setPage(page+1)}>Next</button></div>}
  </div>;
}
