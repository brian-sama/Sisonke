import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import { db } from '../db';
import { analyticsEvents, chatbotMessages, chatbotSessions, counselorCases, reports, userProfiles } from '../db/schema';
import { z } from 'zod';
import { optionalAuth } from '../middleware/auth';
import { asyncHandler } from '../middleware/errorHandler';
import { ChatbotMessageSchema } from '../types';
import { detectRiskLevel, RiskLevel, safeBotReply } from '../services/riskService';
import { SocketService } from '../services/socketService';
import { proofHash } from '../services/guestProof';
import { Router } from 'express';
import { invokeSerevoGraph } from '../ai/graph';
import { decryptChatText, encryptChatText, isChatEncryptionEnabled } from '../services/chatEncryptionService';
import { OLLAMA_MODEL_PROFILES, resolveOllamaModelConfig } from '../ai/modelProfiles';

const router = Router();

router.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});
router.use(optionalAuth);
router.use((req,res,next)=>{
  // Keep anonymous chat credentials separate from identifiers used in reports.
  const path=req.path.toLowerCase().replace(/\/+$/,'');
  if(!req.user && typeof req.body?.deviceId==='string' && ['/message','/delete-chat','/consent'].includes(path)){
    const id=proofHash(req.get('X-Serevo-Guest'),req.body.deviceId,'history');
    if(!id && path!=='/message')return res.status(403).json({success:false,error:'Guest verification required.'});
    req.body.deviceId=id;
  }
  next();
});

router.get('/models', asyncHandler(async (_req, res) => {
  const active = resolveOllamaModelConfig(process.env.OLLAMA_CHAT_MODEL);
  res.json({
    success: true,
    data: {
      activeModel: active.model,
      tier: active.profile.tier,
      recommendedRamGb: active.profile.recommendedRamGb,
      numCtx: active.options.num_ctx,
      numPredict: active.options.num_predict,
      multilingualEnabled: process.env.MULTILINGUAL_CHAT_ENABLED === 'true',
      hybridVectorRagEnabled: process.env.RAG_VECTOR_ENABLED === 'true',
      embeddingModel: process.env.OLLAMA_EMBED_MODEL || 'bge-m3',
      encryptionAtRest: isChatEncryptionEnabled(),
      availableProfiles: Object.values(OLLAMA_MODEL_PROFILES).map((p) => ({
        id: p.id,
        tier: p.tier,
        recommendedRamGb: p.recommendedRamGb,
        approxDownloadGb: p.approxDownloadGb,
        supportsMultilingual: p.supportsMultilingual,
        notes: p.notes,
      })),
    },
  });
}));

router.get('/consent', asyncHandler(async (req, res) => {
  let storageConsent = false;
  if (req.user?.id) {
    const [profile] = await db
      .select({ chatStorageConsent: userProfiles.chatStorageConsent })
      .from(userProfiles)
      .where(eq(userProfiles.userId, req.user.id))
      .limit(1);
    storageConsent = Boolean(profile?.chatStorageConsent);
  }
  res.json({
    success: true,
    data: {
      storageConsent,
      encryptionAtRest: isChatEncryptionEnabled(),
    },
  });
}));

router.put('/consent', asyncHandler(async (req, res) => {
  const input = z.object({
    storageConsent: z.boolean(),
    purgeExisting: z.boolean().optional(),
    deviceId: z.string().min(10).max(255).optional(),
  }).strict().parse(req.body);

  if (input.purgeExisting && (input.storageConsent || (!req.user?.id && !input.deviceId))) {
    return res.status(400).json({success:false, error:'Turn off saving and identify the chat owner first.'});
  }
  if (input.storageConsent && !isChatEncryptionEnabled()) {
    return res.status(503).json({success:false, error:'Encrypted chat history is unavailable.'});
  }
  if (req.user?.id) {
    const updated = await db.update(userProfiles)
      .set({chatStorageConsent:input.storageConsent, updatedAt:new Date()})
      .where(eq(userProfiles.userId,req.user.id)).returning({id:userProfiles.id});
    if (input.storageConsent && !updated.length) {
      return res.status(409).json({success:false,error:'A profile is required to enable history.'});
    }
  }
  let purgedSessions = 0;
  if (input.purgeExisting) {
    const owner = req.user?.id
      ? eq(chatbotSessions.userId, req.user.id)
      : input.deviceId
        ? and(isNull(chatbotSessions.userId), eq(chatbotSessions.deviceId, input.deviceId))
        : undefined;
    if (owner) {
      const removed = await db.delete(chatbotSessions).where(owner).returning({ id: chatbotSessions.id });
      purgedSessions = removed.length;
    }
  }

  return res.json({
    success: true,
    data: {
      storageConsent: input.storageConsent,
      encryptionAtRest: isChatEncryptionEnabled(),
      purgedSessions,
    },
  });
}));

router.post('/delete-chat', asyncHandler(async (req,res) => {
  const input=z.object({sessionId:z.string().uuid(),deviceId:z.string().min(10).max(255).optional()}).parse(req.body);
  const owner=req.user?.id ? eq(chatbotSessions.userId,req.user.id) :
    input.deviceId ? and(isNull(chatbotSessions.userId),eq(chatbotSessions.deviceId,input.deviceId)) : undefined;
  if(!owner) return res.status(400).json({success:false,error:'Missing session owner'});
  const removed=await db.delete(chatbotSessions).where(and(eq(chatbotSessions.id,input.sessionId),owner)).returning({id:chatbotSessions.id});
  if(!removed.length)return res.status(404).json({success:false,error:'Chat not found'});
  return res.json({success:true,data:{deleted:true}});
}));

router.post('/feedback', asyncHandler(async (req,res)=>{
  const {rating}=z.object({rating:z.enum(['helpful','robotic','misunderstood','advice','repetitive'])}).strict().parse(req.body);
  await db.insert(analyticsEvents).values({event:'companion_feedback',category:rating,metadata:{}});
  res.status(201).json({success:true});
}));

router.post('/message', asyncHandler(async (req, res) => {
  const input = ChatbotMessageSchema.parse(req.body);
  const riskLevel = detectRiskLevel(input.message);
  const encryptionAtRest = isChatEncryptionEnabled();
  // Keep chat available when an encrypted history cannot be written.
  let persistChat = input.storageConsent === true && encryptionAtRest && !!(req.user?.id || input.deviceId);
  if (persistChat && req.user?.id) {
    const [profile] = await db.select({enabled:userProfiles.chatStorageConsent})
      .from(userProfiles).where(eq(userProfiles.userId,req.user.id)).limit(1);
    persistChat = profile?.enabled === true;
  }

  let session: typeof chatbotSessions.$inferSelect | undefined;
  let formattedHistory: Array<{ sender: 'user' | 'bot'; content: string }> = [];

  if (persistChat) {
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
    [session] = input.sessionId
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
        storageConsent: true,
        isEncrypted: encryptionAtRest,
        updatedAt: new Date(),
      }).returning();

    if (!session) {
      return res.status(404).json({ success: false, error: 'Chat session not found.' });
    }

    // Fetch recent history (10 messages ~= 5 user/bot turns) BEFORE inserting current message
    // so session-level risk belief has the full 5-user-turn window.
    const history = await db
      .select()
      .from(chatbotMessages)
      .where(eq(chatbotMessages.sessionId, session.id))
      .orderBy(desc(chatbotMessages.createdAt))
      .limit(10);

    formattedHistory = history
      .reverse()
      .map(m => ({ sender: m.sender as 'user' | 'bot', content: decryptChatText(m.content) }));

    const encryptedUser = encryptChatText(input.message);
    await db.insert(chatbotMessages).values({
      sessionId: session.id,
      sender: 'user',
      content: encryptedUser.value,
      isEncrypted: encryptedUser.isEncrypted,
      riskLevel,
    });
  } else if (input.ephemeralHistory?.length) {
    formattedHistory = input.ephemeralHistory.slice(-10).map((m) => ({
      sender: m.sender,
      content: m.content,
    }));
  }

  const priorSessionRisk = (session?.riskLevel as RiskLevel | null) || undefined;

  const graphResult = await invokeSerevoGraph({
    userId: req.user?.id,
    deviceId: input.deviceId,
    sessionId: session?.id,
    message: input.message,
    persona: input.persona,
    mode: input.mode,
    memory: input.memory,
    riskLevel: priorSessionRisk,
    turnsElapsed: formattedHistory.length,
    history: formattedHistory,
  });

  const finalRiskLevel = graphResult.riskLevel || riskLevel;
  const fallbackReply = safeBotReply(input.message, finalRiskLevel, input.persona);


  // Persist the updated session risk level (monotonic latch enforced by safetyNode).
  if (session) {
    await db
      .update(chatbotSessions)
      .set({ riskLevel: finalRiskLevel, updatedAt: new Date() })
      .where(eq(chatbotSessions.id, session.id));
  }

  const reply = {
    ...fallbackReply,
    text: graphResult.response || fallbackReply.text,
  };
  let caseId: string | undefined = session?.escalatedCaseId || undefined;

  if (finalRiskLevel === 'high') {
    const handoff=await db.transaction(async tx=>{
      let created=false;
      let caseId:string|undefined;
      if(session){
        const [locked]=await tx.select({id:chatbotSessions.escalatedCaseId}).from(chatbotSessions)
          .where(eq(chatbotSessions.id,session.id)).for('update');
        if(locked?.id){
          const [prior]=await tx.select({status:counselorCases.status}).from(counselorCases)
            .where(eq(counselorCases.id,locked.id)).for('update');
          if(prior && !['closed','resolved'].includes(prior.status))caseId=locked.id;
        }
      }
      if (!caseId) {
        const [createdCase] = await tx.insert(counselorCases).values({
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
        created = true;
        if (session) {
          await tx
            .update(chatbotSessions)
            .set({ escalatedCaseId: caseId, updatedAt: new Date() })
            .where(eq(chatbotSessions.id, session.id));
        }
      } else if (graphResult.handoffSummary) {
        await tx
          .update(counselorCases)
          .set({ summary: graphResult.handoffSummary.slice(0, 2000), updatedAt: new Date() })
          .where(eq(counselorCases.id, caseId));
      }
      return {caseId,created};
    });
    caseId=handoff.caseId;
    if(handoff.created)SocketService.notifyCounselors('case:escalated',{assignment:'needs_claim'});
    await db.insert(analyticsEvents).values({
      event: 'counselor_escalated',
      category: 'chatbot',
      metadata: {},
    });
    SocketService.broadcastDashboardUpdate({ type: 'counselor_case', action: 'escalated' });
  }

  if (session) {
    const encryptedBot = encryptChatText(reply.text);
    await db.insert(chatbotMessages).values({
      sessionId: session.id,
      sender: 'bot',
      content: encryptedBot.value,
      isEncrypted: encryptedBot.isEncrypted,
      riskLevel: finalRiskLevel,
    });
  }

  // Count newly created saved sessions once. Never send a turn-level
  // emotional profile, matched phrases, references or a case ID to analytics.
  if (session && !input.sessionId) {
    await db.insert(analyticsEvents).values({
      event: 'chatbot_session_started',
      category: 'chatbot',
      metadata: sql`jsonb_build_object('aiProvider', ${graphResult.aiProvider || 'rules'}::text)`,
    });
    SocketService.broadcastDashboardUpdate({ type:'chatbot_session', action:'created' });
  }

  const responsePayload = {
    success: true,
    data: {
      sessionId: session?.id ?? null,
      storageConsent: persistChat,
      encryptedAtRest: persistChat && encryptionAtRest,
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
  };
  // Never forward raw tokens before output validation, risk checks and persistence.
  if(req.get('Accept')==='application/x-ndjson'){
    res.set({'Content-Type':'application/x-ndjson; charset=utf-8','Cache-Control':'no-store','X-Accel-Buffering':'no'});
    if(finalRiskLevel==='low' && responsePayload.data.aiProvider==='ollama'){
      const parts=reply.text.match(/\S+\s*/gu)||[];
      for(let i=0;i<parts.length;i+=4){
        if(res.destroyed)return;
        res.write(JSON.stringify({delta:parts.slice(i,i+4).join('')})+'\n');
        await new Promise<void>(resolve=>setImmediate(resolve));
      }
    }
    res.end(JSON.stringify(responsePayload)+'\n');
    return;
  }
  res.json(responsePayload);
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
