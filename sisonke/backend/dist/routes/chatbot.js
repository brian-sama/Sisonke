"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const drizzle_orm_1 = require("drizzle-orm");
const db_1 = require("../db");
const schema_1 = require("../db/schema");
const zod_1 = require("zod");
const auth_1 = require("../middleware/auth");
const errorHandler_1 = require("../middleware/errorHandler");
const types_1 = require("../types");
const riskService_1 = require("../services/riskService");
const socketService_1 = require("../services/socketService");
const express_1 = require("express");
const graph_1 = require("../ai/graph");
const router = (0, express_1.Router)();
router.use(auth_1.optionalAuth);
router.post('/message', (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const input = types_1.ChatbotMessageSchema.parse(req.body);
    const riskLevel = (0, riskService_1.detectRiskLevel)(input.message);
    let sessionOwnerFilter;
    if (req.user?.id) {
        sessionOwnerFilter = (0, drizzle_orm_1.eq)(schema_1.chatbotSessions.userId, req.user.id);
    }
    else {
        const deviceId = input.deviceId;
        if (input.sessionId && !deviceId) {
            return res.status(400).json({
                success: false,
                error: 'deviceId is required to continue a guest chat session.',
            });
        }
        sessionOwnerFilter = deviceId
            ? (0, drizzle_orm_1.and)((0, drizzle_orm_1.isNull)(schema_1.chatbotSessions.userId), (0, drizzle_orm_1.eq)(schema_1.chatbotSessions.deviceId, deviceId))
            : undefined;
    }
    // Read existing session first so we never downgrade a prior high-risk latch.
    const [session] = input.sessionId
        ? await db_1.db
            .select()
            .from(schema_1.chatbotSessions)
            .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema_1.chatbotSessions.id, input.sessionId), sessionOwnerFilter))
            .limit(1)
        : await db_1.db.insert(schema_1.chatbotSessions).values({
            userId: req.user?.id,
            deviceId: input.deviceId,
            persona: input.persona,
            riskLevel,
            updatedAt: new Date(),
        }).returning();
    if (!session) {
        return res.status(404).json({ success: false, error: 'Chat session not found.' });
    }
    const priorSessionRisk = session.riskLevel || undefined;
    // Fetch recent history (10 messages ~= 5 user/bot turns) BEFORE inserting current message
    // so session-level risk belief has the full 5-user-turn window.
    const history = await db_1.db
        .select()
        .from(schema_1.chatbotMessages)
        .where((0, drizzle_orm_1.eq)(schema_1.chatbotMessages.sessionId, session.id))
        .orderBy((0, drizzle_orm_1.desc)(schema_1.chatbotMessages.createdAt))
        .limit(10);
    const formattedHistory = history
        .reverse()
        .map(m => ({ sender: m.sender, content: m.content }));
    await db_1.db.insert(schema_1.chatbotMessages).values({
        sessionId: session.id,
        sender: 'user',
        content: input.message,
        riskLevel,
    });
    const graphResult = await (0, graph_1.invokeSerevoGraph)({
        userId: req.user?.id,
        deviceId: input.deviceId,
        sessionId: session.id,
        message: input.message,
        persona: input.persona,
        riskLevel: priorSessionRisk,
        turnsElapsed: history.length,
        history: formattedHistory,
    });
    const finalRiskLevel = graphResult.riskLevel || riskLevel;
    const fallbackReply = (0, riskService_1.safeBotReply)(input.message, finalRiskLevel, input.persona);
    const decisionTrace = (0, graph_1.buildDecisionTrace)(graphResult);
    // Persist the updated session risk level (monotonic latch enforced by safetyNode).
    await db_1.db
        .update(schema_1.chatbotSessions)
        .set({ riskLevel: finalRiskLevel, updatedAt: new Date() })
        .where((0, drizzle_orm_1.eq)(schema_1.chatbotSessions.id, session.id));
    const reply = {
        ...fallbackReply,
        text: graphResult.response || fallbackReply.text,
    };
    let caseId = session.escalatedCaseId || undefined;
    if (finalRiskLevel === 'high') {
        if (!caseId) {
            const [createdCase] = await db_1.db.insert(schema_1.counselorCases).values({
                userId: req.user?.id,
                issueCategory: graphResult.escalationReason === 'sustained_amber_distress'
                    ? 'Sustained distress chatbot escalation'
                    : 'High-risk chatbot escalation',
                status: 'escalated',
                riskLevel: 'high',
                source: 'chatbot',
                summary: (graphResult.handoffSummary || input.message).slice(0, 2000),
                updatedAt: new Date(),
            }).returning();
            caseId = createdCase.id;
            await db_1.db
                .update(schema_1.chatbotSessions)
                .set({ escalatedCaseId: caseId, updatedAt: new Date() })
                .where((0, drizzle_orm_1.eq)(schema_1.chatbotSessions.id, session.id));
        }
        else if (graphResult.handoffSummary) {
            await db_1.db
                .update(schema_1.counselorCases)
                .set({ summary: graphResult.handoffSummary.slice(0, 2000), updatedAt: new Date() })
                .where((0, drizzle_orm_1.eq)(schema_1.counselorCases.id, caseId));
        }
        await db_1.db.insert(schema_1.analyticsEvents).values({
            event: 'counselor_escalated',
            category: 'chatbot',
            metadata: {
                ...decisionTrace,
                caseId,
            },
        });
        socketService_1.SocketService.broadcastDashboardUpdate({ type: 'counselor_case', action: 'escalated' });
    }
    await db_1.db.insert(schema_1.chatbotMessages).values({
        sessionId: session.id,
        sender: 'bot',
        content: reply.text,
        riskLevel: finalRiskLevel,
    });
    await db_1.db.insert(schema_1.analyticsEvents).values({
        event: 'chatbot_session_started',
        category: finalRiskLevel,
        metadata: {
            persona: input.persona,
            ...decisionTrace,
            // Keep legacy keys alongside trace fields for existing dashboard queries
            emotion: graphResult.detectedPrimaryEmotion,
            localExpressions: decisionTrace.matchedLocalExpressions,
            aiProvider: graphResult.aiProvider || 'rules',
        },
    });
    socketService_1.SocketService.broadcastDashboardUpdate({ type: 'chatbot_session', action: 'created' });
    res.json({
        success: true,
        data: {
            sessionId: session.id,
            reply: reply.text,
            riskLevel: finalRiskLevel,
            conversationState: graphResult.conversationState || (finalRiskLevel === 'high' ? 'ESCALATE' : 'EXPLORE'),
            primaryEmotion: graphResult.detectedPrimaryEmotion || 'unclear',
            intent: graphResult.detectedIntent || 'sharing_feelings',
            intervention: graphResult.interventionId ? {
                id: graphResult.interventionId,
                text: graphResult.interventionText,
            } : null,
            escalationRequired: finalRiskLevel === 'high',
            counselorCaseId: caseId,
            grounded: Boolean(graphResult.approvedContext),
            aiProvider: finalRiskLevel === 'high' ? 'rules' : graphResult.aiProvider || 'rules',
            safetySource: graphResult.safetySource || 'rules',
        },
    });
}));
const AiReportSchema = zod_1.z.object({
    sessionId: zod_1.z.string().uuid().optional(),
    responseText: zod_1.z.string().min(1).max(4000),
    reason: zod_1.z.enum(['harmful', 'inaccurate', 'inappropriate', 'offensive', 'other']),
    details: zod_1.z.string().max(1000).optional(),
    deviceId: zod_1.z.string().max(255).optional(),
});
// Lets people flag an AI reply for review (Google Play AI-generated content policy).
router.post('/report', (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const input = AiReportSchema.parse(req.body);
    const description = [
        `AI response: ${input.responseText}`,
        input.details ? `Reporter note: ${input.details}` : null,
    ].filter(Boolean).join('\n\n');
    await db_1.db.insert(schema_1.reports).values({
        type: 'ai_response',
        resourceId: input.sessionId,
        reason: input.reason,
        description,
        reporterDeviceId: req.user?.id ? null : input.deviceId,
    });
    socketService_1.SocketService.broadcastDashboardUpdate({ type: 'report', action: 'created' });
    res.status(201).json({ success: true, data: { reported: true } });
}));
exports.default = router;
//# sourceMappingURL=chatbot.js.map