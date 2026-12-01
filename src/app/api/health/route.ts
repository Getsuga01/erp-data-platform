import { ok } from '@/lib/api-helpers';
import { db } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    await db.$queryRaw`SELECT 1`;
    return ok({ status: 'ok', db: 'up', ts: new Date().toISOString() });
  } catch {
    return ok({ status: 'degraded', db: 'down', ts: new Date().toISOString() });
  }
}
