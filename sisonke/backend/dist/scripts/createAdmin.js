"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
require("dotenv/config");
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const db_1 = require("../db");
const schema_1 = require("../db/schema");
const drizzle_orm_1 = require("drizzle-orm");
const env_1 = require("../env");
const authService_1 = require("../services/authService");
async function main() {
    (0, env_1.validateEnv)();
    const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
    const password = process.env.ADMIN_PASSWORD || '';
    if (!email || !password) {
        throw new Error('ADMIN_EMAIL and ADMIN_PASSWORD are required.');
    }
    if (password.length < 14) {
        throw new Error('ADMIN_PASSWORD must be at least 14 characters.');
    }
    const existing = await db_1.db.select({ id: schema_1.users.id }).from(schema_1.users).where((0, drizzle_orm_1.eq)(schema_1.users.email, email)).limit(1);
    if (existing.length > 0) {
        // Never silently take over an existing account: promotion must be an explicit,
        // deliberate act by whoever runs the bootstrap.
        if (process.env.ADMIN_ALLOW_EXISTING !== 'true') {
            throw new Error(`User ${email} already exists. Set ADMIN_ALLOW_EXISTING=true to promote it and reset its password.`);
        }
        const passwordHash = await bcryptjs_1.default.hash(password, 12);
        await db_1.db.update(schema_1.users).set({
            passwordHash,
            isGuest: false,
            mustChangePassword: true,
            updatedAt: new Date()
        }).where((0, drizzle_orm_1.eq)(schema_1.users.id, existing[0].id));
        // Assign SUPER_ADMIN and ADMIN roles to existing user
        await authService_1.AuthService.assignRole(existing[0].id, 'SUPER_ADMIN');
        await authService_1.AuthService.assignRole(existing[0].id, 'ADMIN');
        console.log(`[audit] ${new Date().toISOString()} Promoted existing user ${email} to super admin; password change required at next login.`);
        return;
    }
    const passwordHash = await bcryptjs_1.default.hash(password, 12);
    const [newUser] = await db_1.db.insert(schema_1.users).values({
        email,
        passwordHash,
        isGuest: false,
        mustChangePassword: true,
        updatedAt: new Date(),
    }).returning();
    // Assign SUPER_ADMIN and ADMIN roles to new user
    await authService_1.AuthService.assignRole(newUser.id, 'SUPER_ADMIN');
    await authService_1.AuthService.assignRole(newUser.id, 'ADMIN');
    console.log(`[audit] ${new Date().toISOString()} Created super admin ${email}; password change required at first login.`);
}
main().catch((error) => {
    console.error(error);
    process.exit(1);
});
//# sourceMappingURL=createAdmin.js.map