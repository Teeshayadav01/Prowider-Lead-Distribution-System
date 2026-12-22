import { currentUser } from '@/lib/auth';
import { redirect } from 'next/navigation';
import TestTools from '@/components/test-tools';
export const dynamic='force-dynamic';
export default async function Page(){if(!await currentUser()) redirect('/login?next=/test-tools');return <TestTools/>;}
