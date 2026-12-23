import './globals.css';
import Link from 'next/link';
import { Layers3 } from 'lucide-react';
import { testToolsEnabled } from '@/lib/test-access';
export const metadata={title:'Prowider | Lead workspace',description:'Lead generation and provider distribution workspace'};
export default function Layout({children}) {
  return <html lang="en"><body><header className="top"><div className="nav"><Link href="/" className="brand"><span className="logo"><Layers3 size={22}/></span>Prowider</Link><nav><Link href="/request-service">Request service</Link><Link href="/dashboard">Dashboard</Link>{testToolsEnabled()&&<Link href="/test-tools">Test tools</Link>}<Link href="/login" className="navLogin">Sign in</Link></nav></div></header><main>{children}</main><footer>PROWIDER <span>Lead distribution workspace</span></footer></body></html>;
}
