import { SignJWT, jwtVerify } from 'jose';
import { cookies } from 'next/headers';
import { db } from './db';
function key() {
  if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length<32) throw Error('Session secret is not configured');
  return new TextEncoder().encode(process.env.SESSION_SECRET);
}
export async function signSession(user) {
  return new SignJWT({}).setProtectedHeader({alg:'HS256'}).setSubject(user.id).setIssuedAt().setExpirationTime('8h').sign(key());
}
export async function currentUser() {
  try {
    const token=(await cookies()).get('prowider_session')?.value;
    if (!token) return null;
    const {payload}=await jwtVerify(token,key(),{algorithms:['HS256']});
    const user=await db.user.findUnique({where:{id:payload.sub}});
    return user && ['ADMIN','TESTER'].includes(user.role) ? user : null;
  } catch { return null; }
}
export const sessionOptions={httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'lax',path:'/',maxAge:28800};
