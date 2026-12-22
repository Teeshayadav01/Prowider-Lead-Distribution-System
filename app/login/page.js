'use client';
import { useState } from 'react';
import { api } from '@/components/client';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
function LoginForm() {
  const router=useRouter(),params=useSearchParams();
  const [error,setError]=useState(''),[busy,setBusy]=useState(false);
  async function submit(e) {
    e.preventDefault();setBusy(true);setError('');
    try {await api('login',Object.fromEntries(new FormData(e.currentTarget)));router.push(params.get('next')==='/test-tools'?'/test-tools':'/dashboard');router.refresh();}
    catch(err){setError(err.message);}finally{setBusy(false);}
  }
  return <div className="narrow"><div className="eyebrow">STAFF ACCESS</div><h1>Sign in</h1><p>Access the provider dashboard and testing tools.</p><form className="card form" onSubmit={submit}><label>Email<input name="email" type="email" autoComplete="username" required/></label><label>Password<input name="password" type="password" autoComplete="current-password" required/></label>{error&&<div className="notice bad">{error}</div>}<button className="btn" disabled={busy}>{busy?'Signing in…':'Sign in'}</button></form></div>;
}
export default function Login(){return <Suspense><LoginForm/></Suspense>;}
