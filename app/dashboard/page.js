import { currentUser } from '@/lib/auth';
import { redirect } from 'next/navigation';
import Dashboard from '@/components/dashboard';
export const dynamic='force-dynamic';
export default async function Page(){if(!await currentUser()) redirect('/login');return <Dashboard/>;}
