'use client';
import { useState, useEffect } from 'react';
import { api } from './client';
export default function TestTools() {
  const [ops,setOps]=useState(null),[result,setResult]=useState(null),[busy,setBusy]=useState(false),[service,setService]=useState(1),[provider,setProvider]=useState(1);
  async function refresh(){try{setOps(await api('ops'));}catch(e){setResult({error:e.message});}}
  useEffect(()=>{refresh();},[]);
  async function run(fn){setBusy(true);try{setResult(await fn());}catch(e){setResult({error:e.message});}finally{setBusy(false);await refresh();}}
  function generate(n) {
    return run(async()=>{
      const base=Date.now();
      const results=await Promise.all(Array.from({length:n},(_,i)=>api('leads',{customerName:'Test customer '+(i+1),mobileNumber:'9'+String((base+i)%1000000000).padStart(9,'0'),city:'Test city',serviceId:service,description:'Concurrent assessment enquiry'}).catch(e=>({error:e.message,status:e.status}))));
      return {requests:n,allocated:results.filter(r=>r.status==='ALLOCATED').length,pending:results.filter(r=>r.status==='PENDING_ALLOCATION').length,failed:results.filter(r=>r.error).length,results};
    });
  }
  return <div className="wrap"><div className="eyebrow">STAFF WORKSPACE</div><h1>Testing tools</h1><p>Run real database operations against this environment. Test enquiries and payments persist.</p>
    <div className="features">
      <section className="card form"><h2>Concurrent enquiries</h2><label>Service<select value={service} onChange={e=>setService(Number(e.target.value))}>{[1,2,3].map(i=><option key={i} value={i}>Service {i}</option>)}</select></label><div className="actions">{[1,10,20].map(n=><button className="secondary" disabled={busy} key={n} onClick={()=>generate(n)}>Generate {n}</button>)}</div></section>
      <section className="card form"><h2>Payment simulation</h2><label>Provider<select value={provider} onChange={e=>setProvider(Number(e.target.value))}>{Array.from({length:8},(_,i)=><option value={i+1} key={i}>Provider {i+1}</option>)}</select></label><div className="actions">{[['SUCCESS','Success'],['FAILED','Failure'],['DUPLICATE','Duplicate event'],['INVALID','Invalid signature']].map(([mode,label])=><button className="secondary" disabled={busy} key={mode} onClick={()=>run(()=>api('ops/payment',{providerId:provider,mode}))}>{label}</button>)}</div></section>
      <section className="card form"><h2>Notification outbox</h2><p>{ops?.notifications.length??'…'} waiting or failed (up to 100).</p><div className="actions"><button className="secondary" disabled={busy} onClick={()=>run(()=>api('ops/notification-failure',{serviceId:service}))}>Simulate failure</button><button className="btn" disabled={busy} onClick={()=>run(()=>api('ops/notifications',{}))}>Retry notifications</button></div></section>
    </div>
    <section className="card form"><h2>Provider quotas</h2>{ops?ops.providers.map(p=><div className="row line" key={p.id}><span>{p.name}</span><strong>{p.quotas[0]?.used||0} / {p.monthlyQuota}</strong></div>):<p>Loading…</p>}</section>
    <section className="card form"><h2>Pending allocations</h2>{ops?.pending.length===0&&<p>No pending allocations.</p>}{ops?.pending.map(l=><div className="row line" key={l.id}><div><strong>{l.customerName}</strong><small>{l.pendingReason}</small></div><button className="secondary" disabled={busy} onClick={()=>run(()=>api('ops/retry-allocation',{id:l.id}))}>Retry</button></div>)}</section>
    <section className="card form"><h2>Operation results</h2>{busy?<p>Processing…</p>:result?<pre>{JSON.stringify(result,null,2)}</pre>:<p>Run an operation to see its results.</p>}</section>
  </div>;
}
