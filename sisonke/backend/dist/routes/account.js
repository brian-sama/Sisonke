"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.deletePersonalAccount = deletePersonalAccount;
const express_1 = require("express");
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const express_rate_limit_1 = __importDefault(require("express-rate-limit"));
const zod_1 = require("zod");
const db_1 = require("../db");
const errorHandler_1 = require("../middleware/errorHandler");
const auth_1 = require("../middleware/auth");
const router = (0, express_1.Router)();
const deletionLimiter = (0, express_rate_limit_1.default)({
    windowMs: 15 * 60 * 1000,
    max: 10,
    standardHeaders: true,
    legacyHeaders: false,
});
const STAFF_MESSAGE = 'This account has staff or organisation responsibilities and cannot be deleted from the app. '
    + 'Ask a Serevo administrator to remove it.';
/**
 * Permanently deletes a member account and the personal data linked to it.
 * Staff accounts and organisation owners are refused, because their records
 * (case notes, programmes) belong to other people as well.
 */
async function deletePersonalAccount(userId) {
    return db_1.client.begin(async (sql) => {
        const [user] = await sql `SELECT id FROM users WHERE id = ${userId} FOR UPDATE`;
        if (!user)
            return { ok: false, status: 404, error: 'Account not found.' };
        const roleRows = await sql `
      SELECT r.name FROM user_roles ur JOIN roles r ON r.id = ur.role_id
      WHERE ur.user_id = ${userId}`;
        const staffRoles = roleRows
            .map((row) => (0, auth_1.normalizeRole)(String(row.name)))
            .filter((role) => role !== 'user');
        const [ownership] = await sql `
      SELECT
        (SELECT count(*) FROM organisations WHERE owner_id = ${userId})::int AS organisations,
        (SELECT count(*) FROM counselor_notes WHERE counselor_id = ${userId})::int AS notes`;
        if (staffRoles.length > 0 || ownership.organisations > 0 || ownership.notes > 0) {
            return { ok: false, status: 409, error: STAFF_MESSAGE };
        }
        // Rows that reference the user without ON DELETE CASCADE. Some tables only
        // exist on databases created with `db push`, so skip any that are missing.
        const present = new Set((await sql `
        SELECT table_name FROM information_schema.tables
        WHERE table_schema = current_schema()`).map((row) => String(row.table_name)));
        const removals = [
            ['counseling_messages', 'sender_user_id'],
            ['community_posts', 'user_id'],
            ['security_logs', 'user_id'],
        ];
        const detach = [
            ['counselor_cases', 'counselor_id'],
            ['user_roles', 'assigned_by'],
            ['resources', 'author_id'],
            ['reports', 'reviewed_by'],
            ['community_posts', 'reviewed_by'],
            ['cms_content', 'created_by'],
            ['outreach_campaigns', 'created_by'],
            ['audit_logs', 'actor_id'],
        ];
        for (const [table, column] of removals) {
            if (present.has(table))
                await sql `DELETE FROM ${sql(table)} WHERE ${sql(column)} = ${userId}`;
        }
        for (const [table, column] of detach) {
            if (present.has(table))
                await sql `UPDATE ${sql(table)} SET ${sql(column)} = NULL WHERE ${sql(column)} = ${userId}`;
        }
        // Everything else (profile, journal, moods, bookmarks, chats, cases,
        // circles, trusted contact, programme enrolments, notifications) cascades.
        await sql `DELETE FROM users WHERE id = ${userId}`;
        // No identifiers are kept: the audit row only records that a deletion happened.
        await sql `
      INSERT INTO audit_logs (action, entity_type, metadata)
      VALUES ('account.self_deleted', 'user', ${sql.json({ at: new Date().toISOString() })})`;
        return { ok: true };
    });
}
const InAppDeleteSchema = zod_1.z.object({
    password: zod_1.z.string().max(200).optional(),
    confirm: zod_1.z.literal('DELETE'),
});
// In-app deletion for the signed-in user.
router.post('/delete', deletionLimiter, auth_1.authMiddleware, (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const input = InAppDeleteSchema.parse(req.body);
    const userId = req.user.id;
    if (!req.user.isGuest) {
        const [row] = await (0, db_1.client) `SELECT password_hash FROM users WHERE id = ${userId}`;
        const valid = row?.password_hash && input.password
            ? await bcryptjs_1.default.compare(input.password, row.password_hash)
            : false;
        if (!valid) {
            return res.status(401).json({ success: false, error: 'Password is incorrect.' });
        }
    }
    const result = await deletePersonalAccount(userId);
    if (!result.ok)
        return res.status(result.status).json({ success: false, error: result.error });
    res.json({ success: true, data: { deleted: true } });
}));
const escapeHtml = (value) => value.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const page = (body) => `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Delete your Serevo account</title>
<style>
body{font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;max-width:560px;margin:40px auto;padding:0 20px;color:#1f2937;line-height:1.55}
h1{font-size:1.5rem}label{display:block;margin-top:14px;font-weight:600}
input{width:100%;padding:10px;margin-top:6px;border:1px solid #cbd5e1;border-radius:8px;font-size:1rem;box-sizing:border-box}
button{margin-top:20px;padding:12px 18px;border:0;border-radius:8px;background:#b91c1c;color:#fff;font-size:1rem;cursor:pointer}
.note{background:#f1f5f9;padding:12px 14px;border-radius:8px}.ok{color:#166534}.err{color:#b91c1c}
</style></head><body>${body}</body></html>`;
const formPage = (message = '') => page(`
<h1>Delete your Serevo account</h1>
<p>Use this page to permanently delete your Serevo account if you can no longer open the app.
You can also delete it in the app under <strong>Settings &rarr; Delete my account</strong>.</p>
<div class="note">
<p><strong>What is deleted:</strong> your account, profile, mood check-ins, journal entries, bookmarks,
AI chat history, counselling requests and messages, community posts, circle memberships,
trusted contact, programme enrolments and notifications.</p>
<p><strong>What is kept:</strong> anonymous usage counts that cannot identify you, and anonymous
circle messages, which were never linked to your account. Nothing else is retained.</p>
<p>Deletion happens immediately and cannot be undone. Guest accounts have no password; to delete one,
use the option inside the app or clear the app's data.</p>
</div>
${message}
<form method="post" action="/api/account/delete/web">
<label for="email">Email</label>
<input id="email" name="email" type="email" autocomplete="email" required maxlength="255">
<label for="password">Password</label>
<input id="password" name="password" type="password" autocomplete="current-password" required maxlength="200">
<label><input type="checkbox" name="confirm" value="yes" required style="width:auto"> I understand this permanently deletes my account</label>
<button type="submit">Delete my account</button>
</form>`);
router.get('/delete', (_req, res) => {
    res.type('html').send(formPage());
});
const WebDeleteSchema = zod_1.z.object({
    email: zod_1.z.string().email().max(255),
    password: zod_1.z.string().min(1).max(200),
    confirm: zod_1.z.literal('yes'),
});
router.post('/delete/web', deletionLimiter, (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const parsed = WebDeleteSchema.safeParse(req.body);
    if (!parsed.success) {
        return res.status(400).type('html').send(formPage('<p class="err">Enter your email and password and tick the confirmation box.</p>'));
    }
    const { email, password } = parsed.data;
    const [user] = await (0, db_1.client) `
    SELECT id, password_hash FROM users WHERE lower(email) = lower(${email}) LIMIT 1`;
    const valid = user?.password_hash ? await bcryptjs_1.default.compare(password, user.password_hash) : false;
    if (!user || !valid) {
        return res.status(401).type('html').send(formPage('<p class="err">The email or password is incorrect.</p>'));
    }
    const result = await deletePersonalAccount(user.id);
    if (!result.ok) {
        return res.status(result.status).type('html').send(formPage(`<p class="err">${escapeHtml(result.error)}</p>`));
    }
    res.type('html').send(page(`
<h1>Your account has been deleted</h1>
<p class="ok">Your Serevo account and the personal data linked to it have been permanently deleted.</p>
<p>You can uninstall the app. If you sign up again later, you will start with a new, empty account.</p>`));
}));
exports.default = router;
//# sourceMappingURL=account.js.map