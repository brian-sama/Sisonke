import { primaryKey, pgTable, uuid, varchar, text, boolean, timestamp, integer, jsonb, pgEnum } from 'drizzle-orm/pg-core';

// Enums
export const ageGroupEnum = pgEnum('age_group', ['13-15', '16-17', '18-24', '25+']);
export const circleThemeEnum = pgEnum('circle_theme', ['grief', 'anxiety', 'exam-stress', 'loneliness', 'anger', 'sobriety']);
export const outreachSegmentEnum = pgEnum('outreach_segment', ['all', 'inactive', 'high-risk', 'age-group']);
export const chatbotPersonaEnum = pgEnum('chatbot_persona', ['male', 'female']);
export const riskLevelEnum = pgEnum('risk_level', ['low', 'medium', 'high']);

// Role enum for the new roles table
export const roleNameEnum = pgEnum('role_name', ['USER', 'COUNSELOR', 'MODERATOR', 'CONTENT_ADMIN', 'ADMIN', 'SYSTEM_ADMIN', 'SUPER_ADMIN']);
export const counselorCaseStatusEnum = pgEnum('counselor_case_status', [
  'requested',
  'assigned',
  'accepted',
  'live',
  'waiting_for_client',
  'callback_requested',
  'follow_up',
  'resolved',
  'escalated',
  'closed',
]);
export const communityPostStatusEnum = pgEnum('community_post_status', ['pending', 'approved', 'removed']);
export const cmsContentTypeEnum = pgEnum('cms_content_type', ['article', 'srhr', 'event', 'helpline', 'faq', 'video', 'daily-prompt', 'announcement']);
export const resourceCategoryEnum = pgEnum('resource_category', [
  'mental-health',
  'srhr', 
  'emergency',
  'substance-use',
  'wellness',
  'guide'
]);
export const questionCategoryEnum = pgEnum('question_category', [
  'mental-health',
  'srhr',
  'emergency',
  'relationships',
  'general'
]);
export const reportStatusEnum = pgEnum('report_status', ['pending', 'reviewed', 'resolved', 'dismissed']);
export const contentStatusEnum = pgEnum('content_status', ['draft', 'review', 'published', 'archived']);
export const analyticsEventEnum = pgEnum('analytics_event', [
  'companion_feedback',
  'app_opened',
  'resource_viewed',
  'resource_saved',
  'emergency_opened',
  'category_opened',
  'chatbot_session_started',
  'counselor_escalated',
  'community_post_submitted',
  'mood_logged',
  'sync_completed',
  'sync_failed'
]);

// Roles table
export const roles = pgTable('roles', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: roleNameEnum('name').notNull().unique(),
  description: text('description'),
  permissions: jsonb('permissions').notNull().default({}),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at'),
});

// User roles junction table for multi-role support
export const userRoles = pgTable('user_roles', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  roleId: uuid('role_id').references(() => roles.id, { onDelete: 'cascade' }).notNull(),
  assignedBy: uuid('assigned_by').references(() => users.id),
  assignedAt: timestamp('assigned_at').defaultNow(),
});

// Users (optional accounts)
export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  email: varchar('email', { length: 255 }).unique(),
  passwordHash: varchar('password_hash', { length: 255 }),
  deviceId: varchar('device_id', { length: 255 }).unique(),
  guestProofHash: varchar('guest_proof_hash', { length: 64 }),
  isGuest: boolean('is_guest').default(true),
  isSuspended: boolean('is_suspended').default(false),
  suspensionReason: text('suspension_reason'),
  suspendedAt: timestamp('suspended_at'),
  mustChangePassword: boolean('must_change_password').default(false),
  counselorStatus: varchar('counselor_status', { length: 40 }).default('offline'),
  counselorSpecializations: varchar('counselor_specializations', { length: 80 }).array().default([]),
  isOnCall: boolean('is_on_call').default(false),
  name: varchar('name', { length: 120 }),
  avatarUrl: varchar('avatar_url', { length: 500 }),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at'),
  deletedAt: timestamp('deleted_at'),
  lastActiveAt: timestamp('last_active_at').defaultNow(),
});

export const auditLogs = pgTable('audit_logs', {
  id: uuid('id').primaryKey().defaultRandom(),
  actorId: uuid('actor_id').references(() => users.id, { onDelete: 'set null' }),
  action: varchar('action', { length: 120 }).notNull(),
  entityType: varchar('entity_type', { length: 50 }), // 'user', 'resource', 'post', etc.
  entityId: uuid('entity_id'),
  metadata: jsonb('metadata'),
  createdAt: timestamp('created_at').defaultNow(),
});

export const userProfiles = pgTable('user_profiles', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  nickname: varchar('nickname', { length: 120 }).notNull(),
  dateOfBirth: timestamp('date_of_birth'),
  ageGroup: ageGroupEnum('age_group').notNull(),
  gender: varchar('gender', { length: 80 }),
  location: varchar('location', { length: 120 }),
  consentAcceptedAt: timestamp('consent_accepted_at'),
  chatbotPersona: chatbotPersonaEnum('chatbot_persona').default('female'),
  screeningAnswers: jsonb('screening_answers'),
  pinEnabled: boolean('pin_enabled').default(false),
  biometricEnabled: boolean('biometric_enabled').default(false),
  autoLockMinutes: integer('auto_lock_minutes').default(5),
  hideJournalPreview: boolean('hide_journal_preview').default(true),
  chatStorageConsent: boolean('chat_storage_consent').default(false).notNull(),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at'),
});

// Resources (articles, guides, etc.)
export const resources = pgTable('resources', {
  id: uuid('id').primaryKey().defaultRandom(),
  title: varchar('title', { length: 255 }).notNull(),
  description: text('description').notNull(),
  content: text('content'),
  category: resourceCategoryEnum('category').notNull(),
  tags: varchar('tags', { length: 255 }).array(),
  authorId: uuid('author_id').references(() => users.id),
  imageUrl: varchar('image_url', { length: 255 }),
  readingTimeMinutes: integer('reading_time_minutes'),
  language: varchar('language', { length: 10 }).default('en'),
  status: contentStatusEnum('status').default('draft').notNull(),
  isPublished: boolean('is_published').default(true),
  isOfflineAvailable: boolean('is_offline_available').default(false),
  viewCount: integer('view_count').default(0),
  downloadCount: integer('download_count').default(0),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at'),
  publishedAt: timestamp('published_at'),
  deletedAt: timestamp('deleted_at'),
});

// Questions (anonymous Q&A)
export const questions = pgTable('questions', {
  id: uuid('id').primaryKey().defaultRandom(),
  title: varchar('title', { length: 300 }).notNull(),
  description: text('description').notNull(),
  category: questionCategoryEnum('category').notNull(),
  submittedAt: timestamp('submitted_at').defaultNow(),
  status: contentStatusEnum('status').default('draft').notNull(),
  isAnswered: boolean('is_answered').default(false),
  isPublished: boolean('is_published').default(false),
  flaggedForUrgent: boolean('flagged_for_urgent').default(false),
  viewCount: integer('view_count').default(0),
  helpfulCount: integer('helpful_count').default(0),
  deviceId: varchar('device_id', { length: 255 }), // For anonymous tracking
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at'),
  publishedAt: timestamp('published_at'),
  deletedAt: timestamp('deleted_at'),
});

// Answers to questions
export const answers = pgTable('answers', {
  id: uuid('id').primaryKey().defaultRandom(),
  questionId: uuid('question_id').references(() => questions.id, { onDelete: 'cascade' }).notNull(),
  content: text('content').notNull(),
  expertName: varchar('expert_name', { length: 255 }),
  expertRole: varchar('expert_role', { length: 255 }),
  answeredAt: timestamp('answered_at').defaultNow(),
  helpfulCount: integer('helpful_count').default(0),
  isPublished: boolean('is_published').default(false),
  createdAt: timestamp('created_at').defaultNow(),
});

// User Bookmarks
export const bookmarks = pgTable('bookmarks', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  resourceId: uuid('resource_id').references(() => resources.id, { onDelete: 'cascade' }).notNull(),
  createdAt: timestamp('created_at').defaultNow(),
});

// Reports (for content moderation)
export const reports = pgTable('reports', {
  id: uuid('id').primaryKey().defaultRandom(),
  type: varchar('type', { length: 50 }).notNull(), // 'question', 'answer', 'resource'
  resourceId: uuid('resource_id'),
  reason: varchar('reason', { length: 255 }).notNull(),
  description: text('description'),
  reporterDeviceId: varchar('reporter_device_id', { length: 255 }),
  status: reportStatusEnum('status').default('pending'),
  createdAt: timestamp('created_at').defaultNow(),
  reviewedAt: timestamp('reviewed_at'),
  reviewedBy: uuid('reviewed_by').references(() => users.id),
});

// Emergency Contacts
export const emergencyContacts = pgTable('emergency_contacts', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: varchar('name', { length: 255 }).notNull(),
  phoneNumber: varchar('phone_number', { length: 50 }).notNull(),
  category: varchar('category', { length: 50 }).notNull(), // 'crisis', 'srhr', 'mental-health', 'general'
  description: text('description'),
  status: contentStatusEnum('status').default('published').notNull(),
  isActive: boolean('is_active').default(true),
  country: varchar('country', { length: 10 }).default('ZW'),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at'),
  publishedAt: timestamp('published_at').defaultNow(),
  deletedAt: timestamp('deleted_at'),
});

// Anonymous aggregate analytics events. Do not store private notes, journal text, or PII here.
export const analyticsEvents = pgTable('analytics_events', {
  id: uuid('id').primaryKey().defaultRandom(),
  event: analyticsEventEnum('event').notNull(),
  resourceId: uuid('resource_id'),
  category: varchar('category', { length: 80 }),
  platform: varchar('platform', { length: 40 }),
  appVersion: varchar('app_version', { length: 40 }),
  locale: varchar('locale', { length: 10 }),
  metadata: jsonb('metadata'),
  occurredAt: timestamp('occurred_at').defaultNow(),
});

// Mood Check-ins (stored locally, optional sync)
export const moodCheckins = pgTable('mood_checkins', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }),
  deviceId: varchar('device_id', { length: 255 }),
  mood: varchar('mood', { length: 50 }).notNull(), // 'great', 'okay', 'low', 'anxious', 'angry', 'overwhelmed'
  energyLevel: integer('energy_level').notNull(), // 1-10
  note: text('note'),
  tags: varchar('tags', { length: 255 }).array(),
  checkinDate: timestamp('checkin_date').defaultNow(),
  createdAt: timestamp('created_at').defaultNow(),
});

// Journal Entries (encrypted locally, optional backup)
export const journalEntries = pgTable('journal_entries', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }),
  deviceId: varchar('device_id', { length: 255 }),
  title: varchar('title', { length: 255 }),
  content: text('content').notNull(), // Encrypted content
  tags: varchar('tags', { length: 255 }).array(),
  isPrivate: boolean('is_private').default(true),
  entryDate: timestamp('entry_date').defaultNow(),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at'),
});

export const chatbotSessions = pgTable('chatbot_sessions', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }),
  deviceId: varchar('device_id', { length: 255 }),
  persona: chatbotPersonaEnum('persona').notNull(),
  riskLevel: riskLevelEnum('risk_level').default('low'),
  escalatedCaseId: uuid('escalated_case_id'),
  summary: text('summary'),
  storageConsent: boolean('storage_consent').default(false).notNull(),
  isEncrypted: boolean('is_encrypted').default(false).notNull(),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at'),
});

export const chatbotMessages = pgTable('chatbot_messages', {
  id: uuid('id').primaryKey().defaultRandom(),
  sessionId: uuid('session_id').references(() => chatbotSessions.id, { onDelete: 'cascade' }).notNull(),
  sender: varchar('sender', { length: 20 }).notNull(),
  content: text('content').notNull(),
  riskLevel: riskLevelEnum('risk_level').default('low'),
  isEncrypted: boolean('is_encrypted').default(false).notNull(),
  createdAt: timestamp('created_at').defaultNow(),
});

export const counselorCases = pgTable('counselor_cases', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }),
  counselorId: uuid('counselor_id').references(() => users.id),
  issueCategory: varchar('issue_category', { length: 120 }).notNull(),
  status: counselorCaseStatusEnum('status').default('requested').notNull(),
  riskLevel: riskLevelEnum('risk_level').default('medium').notNull(),
  source: varchar('source', { length: 40 }).default('mobile'),
  callbackPhone: varchar('callback_phone', { length: 80 }),
  preferredContactMethod: varchar('preferred_contact_method', { length: 40 }).default('live_chat'),
  callbackStatus: varchar('callback_status', { length: 40 }),
  summary: text('summary'),
  followUpAt: timestamp('follow_up_at'),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at'),
  resolvedAt: timestamp('resolved_at'),
});

export const counselingMessages = pgTable('counseling_messages', {
  id: uuid('id').primaryKey().defaultRandom(),
  caseId: uuid('case_id').references(() => counselorCases.id, { onDelete: 'cascade' }).notNull(),
  senderUserId: uuid('sender_user_id').references(() => users.id),
  senderRole: varchar('sender_role', { length: 30 }).notNull(),
  messageType: varchar('message_type', { length: 30 }).default('text').notNull(),
  mediaUrl: text('media_url'),
  content: text('content').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
});

export const counselorNotes = pgTable('counselor_notes', {
  id: uuid('id').primaryKey().defaultRandom(),
  caseId: uuid('case_id').references(() => counselorCases.id, { onDelete: 'cascade' }).notNull(),
  counselorId: uuid('counselor_id').references(() => users.id).notNull(),
  note: text('note').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
});

export const communityPosts = pgTable('community_posts', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
  ageGroup: ageGroupEnum('age_group').notNull(),
  content: text('content').notNull(),
  status: communityPostStatusEnum('status').default('pending').notNull(),
  moderationReason: text('moderation_reason'),
  reportCount: integer('report_count').default(0),
  createdAt: timestamp('created_at').defaultNow(),
  reviewedAt: timestamp('reviewed_at'),
  reviewedBy: uuid('reviewed_by').references(() => users.id),
  removedAt: timestamp('removed_at'),
});

export const cmsContent = pgTable('cms_content', {
  id: uuid('id').primaryKey().defaultRandom(),
  title: varchar('title', { length: 255 }).notNull(),
  body: text('body').notNull(),
  contentType: cmsContentTypeEnum('content_type').notNull(),
  category: varchar('category', { length: 80 }).notNull(),
  mediaUrl: varchar('media_url', { length: 255 }),
  status: contentStatusEnum('status').default('draft').notNull(),
  createdBy: uuid('created_by').references(() => users.id),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at'),
  publishedAt: timestamp('published_at'),
});

export const notifications = pgTable('notifications', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }),
  channel: varchar('channel', { length: 40 }).notNull(),
  title: varchar('title', { length: 180 }).notNull(),
  body: text('body').notNull(),
  metadata: jsonb('metadata'),
  readAt: timestamp('read_at'),
  createdAt: timestamp('created_at').defaultNow(),
});

export const securityLogs = pgTable('security_logs', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
  event: varchar('event', { length: 120 }).notNull(),
  ipAddress: varchar('ip_address', { length: 80 }),
  userAgent: text('user_agent'),
  metadata: jsonb('metadata'),
  createdAt: timestamp('created_at').defaultNow(),
});

// Ubuntu Circles — peer support groups by theme, fully anonymous messages
export const circles = pgTable('circles', {
  id: uuid('id').primaryKey().defaultRandom(),
  theme: circleThemeEnum('theme').notNull(),
  descriptionEn: text('description_en').notNull(),
  descriptionSn: text('description_sn'),
  descriptionNd: text('description_nd'),
  maxMembers: integer('max_members').default(8).notNull(),
  createdAt: timestamp('created_at').defaultNow(),
});

export const circleMembers = pgTable('circle_members', {
  id: uuid('id').primaryKey().defaultRandom(),
  circleId: uuid('circle_id').references(() => circles.id, { onDelete: 'cascade' }).notNull(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  joinedAt: timestamp('joined_at').defaultNow(),
});

// Anonymous messages — NO user_id stored
export const circleMessages = pgTable('circle_messages', {
  id: uuid('id').primaryKey().defaultRandom(),
  circleId: uuid('circle_id').references(() => circles.id, { onDelete: 'cascade' }).notNull(),
  content: text('content').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
});

// Trusted contacts (one per user)
export const trustedContacts = pgTable('trusted_contacts', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull().unique(),
  name: varchar('name', { length: 120 }).notNull(),
  phone: varchar('phone', { length: 50 }).notNull(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

// Resource views for engagement analytics
export const resourceViews = pgTable('resource_views', {
  id: uuid('id').primaryKey().defaultRandom(),
  resourceId: uuid('resource_id').references(() => resources.id, { onDelete: 'cascade' }).notNull(),
  durationSeconds: integer('duration_seconds').default(0),
  createdAt: timestamp('created_at').defaultNow(),
});

// Outreach campaigns
export const outreachCampaigns = pgTable('outreach_campaigns', {
  id: uuid('id').primaryKey().defaultRandom(),
  title: varchar('title', { length: 255 }).notNull(),
  message: text('message').notNull(),
  segment: outreachSegmentEnum('segment').notNull(),
  ageGroup: varchar('age_group', { length: 20 }),
  scheduledAt: timestamp('scheduled_at'),
  sentAt: timestamp('sent_at'),
  createdBy: uuid('created_by').references(() => users.id),
  createdAt: timestamp('created_at').defaultNow(),
});

// Export types
export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
export type Role = typeof roles.$inferSelect;
export type NewRole = typeof roles.$inferInsert;
export type UserRole = typeof userRoles.$inferSelect;
export type NewUserRole = typeof userRoles.$inferInsert;
export type Resource = typeof resources.$inferSelect;
export type NewResource = typeof resources.$inferInsert;
export type Question = typeof questions.$inferSelect;
export type NewQuestion = typeof questions.$inferInsert;
export type Answer = typeof answers.$inferSelect;
export type NewAnswer = typeof answers.$inferInsert;
export type Bookmark = typeof bookmarks.$inferSelect;
export type NewBookmark = typeof bookmarks.$inferInsert;
export type Report = typeof reports.$inferSelect;
export type NewReport = typeof reports.$inferInsert;
export type EmergencyContact = typeof emergencyContacts.$inferSelect;
export type NewEmergencyContact = typeof emergencyContacts.$inferInsert;
export type AnalyticsEvent = typeof analyticsEvents.$inferSelect;
export type NewAnalyticsEvent = typeof analyticsEvents.$inferInsert;
export type MoodCheckin = typeof moodCheckins.$inferSelect;
export type NewMoodCheckin = typeof moodCheckins.$inferInsert;
export type JournalEntry = typeof journalEntries.$inferSelect;
export type NewJournalEntry = typeof journalEntries.$inferInsert;
export type UserProfile = typeof userProfiles.$inferSelect;
export type NewUserProfile = typeof userProfiles.$inferInsert;
export type ChatbotSession = typeof chatbotSessions.$inferSelect;
export type NewChatbotSession = typeof chatbotSessions.$inferInsert;
export type CounselorCase = typeof counselorCases.$inferSelect;
export type NewCounselorCase = typeof counselorCases.$inferInsert;
export type CommunityPost = typeof communityPosts.$inferSelect;
export type NewCommunityPost = typeof communityPosts.$inferInsert;
export type CmsContent = typeof cmsContent.$inferSelect;
export type NewCmsContent = typeof cmsContent.$inferInsert;
export type AuditLog = typeof auditLogs.$inferSelect;
export type NewAuditLog = typeof auditLogs.$inferInsert;
export type Circle = typeof circles.$inferSelect;
export type NewCircle = typeof circles.$inferInsert;
export type CircleMember = typeof circleMembers.$inferSelect;
export type NewCircleMember = typeof circleMembers.$inferInsert;
export type CircleMessage = typeof circleMessages.$inferSelect;
export type NewCircleMessage = typeof circleMessages.$inferInsert;
export type TrustedContact = typeof trustedContacts.$inferSelect;
export type NewTrustedContact = typeof trustedContacts.$inferInsert;
export type ResourceView = typeof resourceViews.$inferSelect;
export type NewResourceView = typeof resourceViews.$inferInsert;
export type OutreachCampaign = typeof outreachCampaigns.$inferSelect;
export type NewOutreachCampaign = typeof outreachCampaigns.$inferInsert;

export const organisations = pgTable('organisations', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: varchar('name', { length: 120 }).notNull(),
  ownerId: uuid('owner_id').notNull().references(() => users.id),
});

export const programmes = pgTable('programmes', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: varchar('name', { length: 120 }).notNull(),
  organisationId: uuid('organisation_id').notNull().references(() => organisations.id, { onDelete: 'cascade' }),
  inviteCode: uuid('invite_code').notNull().unique().defaultRandom(),
});

export const enrolments = pgTable('programme_enrolments', {
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  programmeId: uuid('programme_id').notNull().references(() => programmes.id, { onDelete: 'cascade' }),
}, table => ({ pk: primaryKey({ columns: [table.userId, table.programmeId] }) }));

// Dense vector embeddings for hybrid RAG (BGE-M3 + optional pgvector HNSW index)
export const knowledgeEmbeddings = pgTable('knowledge_embeddings', {
  id: uuid('id').primaryKey().defaultRandom(),
  docId: varchar('doc_id', { length: 160 }).notNull().unique(),
  docType: varchar('doc_type', { length: 30 }).notNull(),
  title: varchar('title', { length: 255 }).notNull(),
  category: varchar('category', { length: 80 }).notNull(),
  content: text('content').notNull(),
  tags: varchar('tags', { length: 255 }).array(),
  contentHash: varchar('content_hash', { length: 64 }).notNull(),
  embeddingModel: varchar('embedding_model', { length: 80 }).default('bge-m3').notNull(),
  embeddingJson: jsonb('embedding_json'),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export type KnowledgeEmbedding = typeof knowledgeEmbeddings.$inferSelect;
export type NewKnowledgeEmbedding = typeof knowledgeEmbeddings.$inferInsert;
