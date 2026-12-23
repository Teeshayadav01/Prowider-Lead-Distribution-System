import { currentUser } from '@/lib/auth';
import { redirect, notFound } from 'next/navigation';
import { testToolsEnabled } from '@/lib/test-access';
import TestTools from '@/components/test-tools';
export const dynamic='force-dynamic';
export default async function Page(){if(!testToolsEnabled()) notFound();if(!await currentUser()) redirect('/login?next=/test-tools');return <TestTools/>;}
