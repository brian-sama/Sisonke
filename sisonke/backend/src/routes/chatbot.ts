import { and, desc, eq, isNull } from 'drizzle-orm';
import { db } from '../db';
import { analyticsEvents, chatbotMessages, chatbotSessions, counselorCases, reports } from '../db/schema';
import { z } from 'zod';
import { optionalAuth } from '../middleware/auth';
import { asyncHandler } from '../middleware/errorHandler';
import { ChatbotMessageSchema } from '../types';
import { detectRiskLevel, RiskLevel, safeBotReply } from '../services/riskService';
import { SocketService } from '../services/socketService';
import { Router } from 'express';
import { buildDecisionTrace, invokeSerevoGraph } from '../ai/graph';

const router = Router();

router.use(optionalAuth);

router.post('/message', asyncHandler(async (req, res) => {
  const input = ChatbotMessageSchema.parse(req.body);
  const riskLevel = detectRiskLevel(input.message);
  let sessionOwnerFilter;
  if (req.user?.id) {
    sessionOwnerFilter = eq(chatbotSessions.userId, req.user.id);
  } else {
    const deviceId = input.deviceId;
    if (input.sessionId && !deviceId) {
      return res.status(400).json({
        success: false,
        error: 'deviceId is required to continue a guest chat session.',
      });
    }
    sessionOwnerFilter = deviceId
      ? and(isNull(chatbotSessions.userId), eq(chatbotSessions.deviceId, deviceId))
      : undefined;
  }

  // Read existing session first so we never downgrade a prior high-risk latch.
  const [session] = input.sessionId
    ? await db
      .select()
      .from(chatbotSessions)
      .where(and(
        eq(chatbotSessions.id, input.sessionId),
        sessionOwnerFilter!,
      ))
      .limit(1)
    : await db.insert(chatbotSessions).values({
      userId: req.user?.id,
      deviceId: input.deviceId,
      persona: input.persona,
      riskLevel,
      updatedAt: new Date(),
    }).returning();

  if (!session) {
    return res.status(404).json({ success: false, error: 'Chat session not found.' });
  }

  const priorSessionRisk = (session.riskLevel as RiskLevel | null) || undefined;

  // Fetch recent history (10 messages ~= 5 user/bot turns) BEFORE inserting current message
  // so session-level risk belief has the full 5-user-turn window.
  const history = await db
    .select()
    .from(chatbotMessages)
    .where(eq(chatbotMessages.sessionId, session.id))
    .orderBy(desc(chatbotMessages.createdAt))
    .limit(10);

  const formattedHistory = history
    .reverse()
    .map(m => ({ sender: m.sender as 'user' | 'bot', content: m.content }));

  await db.insert(chatbotMessages).values({
    sessionId: session.id,
    sender: 'user',
    content: input.message,
    riskLevel,
  });

  const graphResult = await invokeSerevoGraph({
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
  const fallbackReply = safeBotReply(input.message, finalRiskLevel, input.persona);
  const decisionTrace = buildDecisionTrace(graphResult);

  // Persist the updated session risk level (monotonic latch enforced by safetyNode).
  await db
    .update(chatbotSessions)
    .set({ riskLevel: finalRiskLevel, updatedAt: new Date() })
    .where(eq(chatbotSessions.id, session.id));

  const reply = {
    ...fallbackReply,
    text: graphResult.response || fallbackReply.text,
  };
  let caseId: string | undefined = session.escalatedCaseId || undefined;

  if (finalRiskLevel === 'high') {
    if (!caseId) {
      const [createdCase] = await db.insert(counselorCases).values({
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
      await db
        .update(chatbotSessions)
        .set({ escalatedCaseId: caseId, updatedAt: new Date() })
        .where(eq(chatbotSessions.id, session.id));
    } else if (graphResult.handoffSummary) {
      await db
        .update(counselorCases)
        .set({ summary: graphResult.handoffSummary.slice(0, 2000), updatedAt: new Date() })
        .where(eq(counselorCases.id, caseId));
    }
    await db.insert(analyticsEvents).values({
      event: 'counselor_escalated',
      category: 'chatbot',
      metadata: {
        ...decisionTrace,
        caseId,
      },
    });
    SocketService.broadcastDashboardUpdate({ type: 'counselor_case', action: 'escalated' });
  }

  await db.insert(chatbotMessages).values({
    sessionId: session.id,
    sender: 'bot',
    content: reply.text,
    riskLevel: finalRiskLevel,
  });

  await db.insert(analyticsEvents).values({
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
  
  SocketService.broadcastDashboardUpdate({ type: 'chatbot_session', action: 'created' });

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

const AiReportSchema = z.object({
  sessionId: z.string().uuid().optional(),
  responseText: z.string().min(1).max(4000),
  reason: z.enum(['harmful', 'inaccurate', 'inappropriate', 'offensive', 'other']),
  details: z.string().max(1000).optional(),
  deviceId: z.string().max(255).optional(),
});

// Lets people flag an AI reply for review (Google Play AI-generated content policy).
router.post('/report', asyncHandler(async (req, res) => {
  const input = AiReportSchema.parse(req.body);
  const description = [
    `AI response: ${input.responseText}`,
    input.details ? `Reporter note: ${input.details}` : null,
  ].filter(Boolean).join('\n\n');

  await db.insert(reports).values({
    type: 'ai_response',
    resourceId: input.sessionId,
    reason: input.reason,
    description,
    reporterDeviceId: req.user?.id ? null : input.deviceId,
  });
  SocketService.broadcastDashboardUpdate({ type: 'report', action: 'created' });
  res.status(201).json({ success: true, data: { reported: true } });
}));

export default router;
