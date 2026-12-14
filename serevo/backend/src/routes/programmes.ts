import { randomBytes, createHash } from 'node:crypto';
import { Router } from 'express';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db, organisations, programmes, enrolments, users, client } from '../db';
import { authMiddleware, superAdminOnly } from '../middleware/auth';
import { asyncHandler } from '../middleware/errorHandler';

const router = Router();
const name = z.string().trim().min(1).max(120);
const details = { id: programmes.id, programme: programmes.name, organisation: organisations.name };
const digest = (token: string) => createHash('sha256').update(token).digest('hex');
router.get('/reports/completed-referrals', asyncHandler(async (req, res) => {
  const token = req.headers.authorization?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
  if (!token) return res.status(401).json({ error: 'Programme reporting credential required.' });
  const report = await client`WITH period AS (
      SELECT date_trunc('quarter', current_timestamp AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' AS end_date)
    SELECT p.name AS programme, o.name AS organisation, period.end_date - interval '3 months' AS "periodStart",
      period.end_date AS "periodEnd",
      CASE WHEN COUNT(DISTINCT r.participant_id) >= 5 THEN COUNT(r.id)::integer END AS completed
    FROM programmes p JOIN organisations o ON o.id=p.organisation_id CROSS JOIN period
    LEFT JOIN programme_referrals r ON r.programme_id=p.id AND r.completed_at >= period.end_date - interval '3 months'
      AND r.completed_at < period.end_date
    WHERE p.reporting_hash=${digest(token)} GROUP BY p.id,o.name,period.end_date`;
  if (!report.length) return res.status(403).json({ error: 'Programme reporting unavailable.' });
  res.set('Cache-Control', 'no-store').json(report[0]);
}));
router.use(authMiddleware);
router.use((req, res, next) => {
  if (req.user!.isGuest) return res.status(403).json({ error: 'Sign in to a personal account to manage programmes.' });
  next();
});

router.post('/organisations', superAdminOnly, asyncHandler(async (req, res) => {
  const input = z.object({ name, ownerEmail: z.string().email() }).parse(req.body);
  const [owner] = await db.select({ id: users.id }).from(users)
    .where(and(eq(users.email, input.ownerEmail), eq(users.isGuest, false))).limit(1);
  if (!owner) return res.status(404).json({ error: 'Owner account not found' });
  const [org] = await db.insert(organisations).values({ name: input.name, ownerId: owner.id }).returning();
  res.status(201).json({ success: true, data: org });
}));

router.get('/mine', asyncHandler(async (req, res) => {
  const id = req.user!.id;
  const joined = await db.select(details).from(enrolments)
    .innerJoin(programmes, eq(programmes.id, enrolments.programmeId))
    .innerJoin(organisations, eq(organisations.id, programmes.organisationId))
    .where(eq(enrolments.userId, id));
  const owned = await db.select({ id: organisations.id, name: organisations.name }).from(organisations)
    .where(eq(organisations.ownerId, id));
  // Administrators see enrolment numbers and their counsellors, never participant identities or history.
  const managed = await client`
    SELECT p.id, p.name AS programme, o.name AS organisation, p.invite_code AS code,
      (SELECT COUNT(*)::integer FROM programme_enrolments e WHERE e.programme_id=p.id) AS members,
      COALESCE((SELECT json_agg(json_build_object('id',u.id,'name',COALESCE(u.name,u.email)) ORDER BY u.email)
        FROM programme_counsellors c JOIN users u ON u.id=c.user_id WHERE c.programme_id=p.id),'[]'::json) AS counsellors
    FROM programmes p JOIN organisations o ON o.id=p.organisation_id WHERE o.owner_id=${id} ORDER BY o.name,p.name`;
  const counsellors = await client`
    SELECT c.programme_id AS "programmeId", u.id, COALESCE(u.name, u.email) AS name
    FROM programme_counsellors c JOIN users u ON u.id=c.user_id
    JOIN programme_enrolments e ON e.programme_id=c.programme_id AND e.user_id=${id}
    WHERE u.is_suspended IS NOT TRUE AND u.deleted_at IS NULL AND c.user_id <> ${id}`;
  const assigned = await client`
    SELECT r.id, p.name AS programme, u.email AS contact
    FROM programme_referrals r JOIN programmes p ON p.id=r.programme_id
    JOIN users u ON u.id=r.participant_id
    JOIN programme_enrolments e ON e.programme_id=r.programme_id AND e.user_id=r.participant_id
    JOIN programme_counsellors c ON c.programme_id=r.programme_id AND c.user_id=r.counsellor_id
    WHERE r.counsellor_id=${id} AND r.completed_at IS NULL AND r.withdrawn_at IS NULL`;
  const requested = await client`
    SELECT id, programme_id AS "programmeId" FROM programme_referrals
    WHERE participant_id=${id} AND completed_at IS NULL AND withdrawn_at IS NULL`;
  res.json({ success: true, data: { joined, owned, managed, counsellors, assigned, requested } });
}));

router.post('/create', asyncHandler(async (req, res) => {
  const input = z.object({ organisationId: z.string().uuid(), name }).parse(req.body);
  const [org] = await db.select().from(organisations)
    .where(and(eq(organisations.id, input.organisationId), eq(organisations.ownerId, req.user!.id)));
  if (!org) return res.status(403).json({ error: 'Organisation owner access required' });
  const [programme] = await db.insert(programmes).values(input).returning();
  res.status(201).json({ success: true, data: programme });
}));

router.post('/preview', asyncHandler(async (req, res) => {
  const code = z.string().uuid().parse(req.body.code);
  const [item] = await db.select(details).from(programmes)
    .innerJoin(organisations, eq(organisations.id, programmes.organisationId)).where(eq(programmes.inviteCode, code));
  if (!item) return res.status(404).json({ error: 'Invitation not found' });
  res.json({ success: true, data: item });
}));

router.post('/join', asyncHandler(async (req, res) => {
  const input = z.object({ code: z.string().uuid(), programmeId: z.string().uuid() }).parse(req.body);
  const [item] = await db.select({ id: programmes.id }).from(programmes)
    .where(and(eq(programmes.inviteCode, input.code), eq(programmes.id, input.programmeId)));
  if (!item) return res.status(404).json({ error: 'Invitation not found' });
  await db.insert(enrolments).values({ programmeId: item.id, userId: req.user!.id }).onConflictDoNothing();
  res.json({ success: true, data: { joined: true } });
}));

router.post('/leave', asyncHandler(async (req, res) => {
  const id = z.string().uuid().parse(req.body.programmeId);
  await client.begin(async tx => {
    await tx`DELETE FROM programme_enrolments WHERE programme_id=${id} AND user_id=${req.user!.id}`;
    await tx`UPDATE programme_referrals SET withdrawn_at=now() WHERE programme_id=${id}
      AND participant_id=${req.user!.id} AND completed_at IS NULL AND withdrawn_at IS NULL`;
  });
  res.json({ success: true, data: { joined: false } });
}));
router.post('/reporting', asyncHandler(async (req, res) => {
  const input = z.object({ programmeId: z.string().uuid(), enabled: z.boolean() }).parse(req.body);
  const token = input.enabled ? randomBytes(32).toString('hex') : null;
  const result = await client`UPDATE programmes p SET reporting_hash=${token ? digest(token) : null}
    FROM organisations o WHERE p.id=${input.programmeId} AND o.id=p.organisation_id AND o.owner_id=${req.user!.id} RETURNING p.id`;
  if (!result.length) return res.status(404).json({ error: 'Programme unavailable.' });
  res.set('Cache-Control', 'no-store').json({ success: true, data: { token } });
}));

router.post('/counsellors', asyncHandler(async (req, res) => {
  const input = z.object({ programmeId: z.string().uuid(), email: z.string().email() }).parse(req.body);
  const result = await client`INSERT INTO programme_counsellors(programme_id,user_id)
    SELECT p.id,u.id FROM programmes p JOIN organisations o ON o.id=p.organisation_id
    JOIN users u ON u.email=${input.email} AND u.is_guest=false AND u.is_suspended IS NOT TRUE AND u.deleted_at IS NULL
    WHERE p.id=${input.programmeId} AND o.owner_id=${req.user!.id}
    ON CONFLICT (programme_id,user_id) DO UPDATE SET user_id=excluded.user_id RETURNING programme_id`;
  if (!result.length) return res.status(404).json({ error: 'Programme or eligible account unavailable.' });
  res.json({ success: true, data: { assigned: true } });
}));

router.post('/counsellors/remove', asyncHandler(async (req, res) => {
  const input = z.object({ programmeId: z.string().uuid(), userId: z.string().uuid() }).parse(req.body);
  const removed = await client.begin(async tx => {
    const rows = await tx`DELETE FROM programme_counsellors c USING programmes p, organisations o
      WHERE c.programme_id=${input.programmeId} AND c.user_id=${input.userId} AND p.id=c.programme_id
      AND o.id=p.organisation_id AND o.owner_id=${req.user!.id} RETURNING c.programme_id`;
    // Open requests to a removed counsellor are withdrawn so participants can choose someone else.
    if (rows.length) await tx`UPDATE programme_referrals SET withdrawn_at=now() WHERE programme_id=${input.programmeId}
      AND counsellor_id=${input.userId} AND completed_at IS NULL AND withdrawn_at IS NULL`;
    return rows;
  });
  if (!removed.length) return res.status(404).json({ error: 'Programme counsellor unavailable.' });
  res.json({ success: true, data: { removed: true } });
}));

router.post('/referrals', asyncHandler(async (req, res) => {
  const input = z.object({ programmeId: z.string().uuid(), counsellorId: z.string().uuid(), shareEmail: z.literal(true) }).parse(req.body);
  const result = await client.begin(async tx => {
    const members = await tx`SELECT user_id FROM programme_enrolments WHERE programme_id=${input.programmeId}
      AND user_id=${req.user!.id} FOR UPDATE`;
    if (!members.length) return [];
    return tx`INSERT INTO programme_referrals(programme_id,participant_id,counsellor_id)
      SELECT c.programme_id,${req.user!.id},c.user_id FROM programme_counsellors c JOIN users u ON u.id=c.user_id
      WHERE c.programme_id=${input.programmeId} AND c.user_id=${input.counsellorId} AND c.user_id <> ${req.user!.id}
      AND u.is_suspended IS NOT TRUE AND u.deleted_at IS NULL ON CONFLICT DO NOTHING RETURNING id`;
  });
  if (!result.length) return res.status(409).json({ error: 'Check your membership, counsellor and existing requests.' });
  res.status(201).json({ success: true, data: result[0] });
}));

router.post('/referrals/:id/complete', asyncHandler(async (req, res) => {
  const id = z.string().uuid().parse(req.params.id);
  const result = await client`UPDATE programme_referrals r SET completed_at=COALESCE(completed_at,now())
    WHERE id=${id} AND counsellor_id=${req.user!.id} AND withdrawn_at IS NULL AND EXISTS (
      SELECT 1 FROM programme_counsellors c WHERE c.programme_id=r.programme_id AND c.user_id=${req.user!.id})
    RETURNING id`;
  if (!result.length) return res.status(404).json({ error: 'Assigned referral unavailable.' });
  res.json({ success: true, data: result[0] });
}));
export default router;
