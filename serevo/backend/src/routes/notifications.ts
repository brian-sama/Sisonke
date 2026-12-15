import { Router } from 'express';
import { z } from 'zod';
import { and, eq, desc, ne, sql } from 'drizzle-orm';
import { db } from '../db';
import { notifications } from '../db/schema';
import { authMiddleware } from '../middleware/auth';
import { asyncHandler } from '../middleware/errorHandler';

const router = Router();

router.use(authMiddleware);

router.get('/', asyncHandler(async (req, res) => {
  const list = await db
    .select()
    .from(notifications)
    .where(and(eq(notifications.userId,req.user!.id),ne(notifications.channel,'push-token')))
    .orderBy(desc(notifications.createdAt))
    .limit(100);

  res.json({ success: true, data: list });
}));

router.post('/:id/read', asyncHandler(async (req, res) => {
  await db
    .update(notifications)
    .set({ readAt: new Date() })
    .where(and(
      eq(notifications.id, req.params.id),
      eq(notifications.userId, req.user!.id),
    ));

  res.json({ success: true });
}));

const PushTokenSchema = z.object({
  token: z.string().min(20),
  platform: z.string().min(2).max(40),
});

router.post('/push-token', asyncHandler(async (req, res) => {
  const input = PushTokenSchema.parse(req.body);

  await db.transaction(async tx=>{
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${input.token}))`);
  await tx.execute(sql`DELETE FROM notifications WHERE channel='push-token' AND
    (CASE WHEN jsonb_typeof(metadata)='string' AND (metadata #>> '{}') LIKE '{%' THEN (metadata #>> '{}')::jsonb ELSE metadata END)->>'token' = ${input.token}`);
  await tx.execute(sql`INSERT INTO notifications(user_id,channel,title,body,metadata) VALUES(
    ${req.user!.id},'push-token','Device registration','App notifications',
    jsonb_build_object('token',${input.token}::text,'platform',${input.platform}::text,'updatedAt',now()))`);
  });
  res.status(204).send();
}));

export default router;
