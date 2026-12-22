import Link from 'next/link';
import { ArrowRight, Activity, ShieldCheck, Network } from 'lucide-react';
export default function Home() {
  return <div className="wrap"><section className="hero"><div className="eyebrow">PROWIDER WORKSPACE</div><h1>Every enquiry, in the right hands.</h1><p>Submit service requests and monitor provider allocation from one connected workspace.</p><div className="actions"><Link className="btn" href="/request-service">Request service <ArrowRight size={17}/></Link><Link className="secondary" href="/dashboard">Open dashboard</Link></div></section><div className="features">{[[Network,'Automatic distribution','Rules-based allocation across eight providers.'],[Activity,'Live visibility','Track provider quotas and incoming enquiries.'],[ShieldCheck,'Reliable processing','Secure payments and recoverable notifications.']].map(([Icon,title,desc])=><article className="card" key={title}><Icon className="accent"/><h3>{title}</h3><p>{desc}</p></article>)}</div></div>;
}
