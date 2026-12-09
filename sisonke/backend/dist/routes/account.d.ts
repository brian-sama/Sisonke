declare const router: import("express-serve-static-core").Router;
type DeletionResult = {
    ok: true;
} | {
    ok: false;
    status: number;
    error: string;
};
/**
 * Permanently deletes a member account and the personal data linked to it.
 * Staff accounts and organisation owners are refused, because their records
 * (case notes, programmes) belong to other people as well.
 */
export declare function deletePersonalAccount(userId: string): Promise<DeletionResult>;
export default router;
//# sourceMappingURL=account.d.ts.map