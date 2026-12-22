import { PrismaClient } from '@prisma/client';
const globalDb = globalThis;
export const db = globalDb.prisma || new PrismaClient();
if (process.env.NODE_ENV !== 'production') globalDb.prisma = db;
export function month() { return new Date().toISOString().slice(0,7); }
export async function lockEngine(tx) {
  await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(72419031)`;
}
export async function transaction(fn) {
  for (let i=0;i<4;i++) {
    try { return await db.$transaction(fn,{maxWait:15000,timeout:30000}); }
    catch(e) {
      if (i===3 || !['P2034','P2028'].includes(e.code)) throw e;
      await new Promise(r=>setTimeout(r,30*(i+1)));
    }
  }
}
