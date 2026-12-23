import { createHmac } from 'node:crypto';
import { isIP } from 'node:net';
import { db } from './db';

// Vercel overwrites this header. Other deployments share one conservative
// bucket until a trusted ingress integration is explicitly implemented.
function clientIdentity(req) {
  if (process.env.VERCEL==='1') {
    const ip=req.headers.get('x-vercel-forwarded-for')?.trim();
    if (ip && isIP(ip)) return ip;
  }
  return 'shared';
}
function bucketKey(scope, identity) {
  const secret=process.env.RATE_LIMIT_SECRET;
  if (!secret || secret.length<32) throw Error('Rate limiting is not configured');
  return createHmac('sha256',secret).update(scope+'\0'+identity).digest('hex');
}
export async function consumeLimit(scope, identity, limit, seconds) {
  const key=bucketKey(scope,identity);
  const [row]=await db.$queryRaw`
    INSERT INTO "RateLimitBucket" ("key","hits","expiresAt","updatedAt")
    VALUES (${key},1,(CURRENT_TIMESTAMP AT TIME ZONE 'UTC') + ${seconds}::int * INTERVAL '1 second',CURRENT_TIMESTAMP AT TIME ZONE 'UTC')
    ON CONFLICT ("key") DO UPDATE SET
      "hits" = CASE WHEN "RateLimitBucket"."expiresAt" <= (CURRENT_TIMESTAMP AT TIME ZONE 'UTC') THEN 1 ELSE LEAST("RateLimitBucket"."hits"+1,${limit+1}::int) END,
      "expiresAt" = CASE WHEN "RateLimitBucket"."expiresAt" <= (CURRENT_TIMESTAMP AT TIME ZONE 'UTC') THEN EXCLUDED."expiresAt" ELSE "RateLimitBucket"."expiresAt" END,
      "updatedAt" = CURRENT_TIMESTAMP AT TIME ZONE 'UTC'
    RETURNING "hits", GREATEST(1,CEIL(EXTRACT(EPOCH FROM ("expiresAt" - (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')))))::int AS "retryAfter"
  `;
  return {allowed:row.hits<=limit,retryAfter:row.retryAfter};
}
export function requestLimit(req, kind) {
  const [limit,seconds]=kind==='login'?[10,900]:[60,60];
  return consumeLimit(kind+'-ip',clientIdentity(req),limit,seconds);
}
