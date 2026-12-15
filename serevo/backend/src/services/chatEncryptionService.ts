import crypto from 'node:crypto';

const PREFIX = 'enc:v1:';
const IV_BYTES = 12;
const KEY_SALT = 'serevo-chat-at-rest-v1';

function deriveKey(raw: string): Buffer {
  const trimmed = raw.trim();
  if (/^[0-9a-fA-F]{64}$/.test(trimmed)) {
    return Buffer.from(trimmed, 'hex');
  }
  const asBase64 = Buffer.from(trimmed, 'base64');
  if (asBase64.length === 32 && asBase64.toString('base64').replace(/=+$/, '') === trimmed.replace(/=+$/, '')) {
    return asBase64;
  }
  return crypto.scryptSync(trimmed, KEY_SALT, 32);
}

const keyCache = new Map<string, Buffer>();
function getCachedKey(raw?: string): Buffer | undefined {
  if (!raw || !raw.trim()) return undefined;
  const cached = keyCache.get(raw);
  if (cached) return cached;
  const derived = deriveKey(raw);
  keyCache.set(raw, derived);
  return derived;
}

export function isChatEncryptionEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(env.CHAT_ENCRYPTION_KEY && env.CHAT_ENCRYPTION_KEY.trim().length > 0);
}

export function isEncryptedPayload(text: string): boolean {
  return typeof text === 'string' && text.startsWith(PREFIX);
}

export function encryptChatText(
  plaintext: string,
  env: NodeJS.ProcessEnv = process.env,
): { value: string; isEncrypted: boolean } {
  const key = getCachedKey(env.CHAT_ENCRYPTION_KEY);
  if (!key) {
    return { value: plaintext, isEncrypted: false };
  }
  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return {
    value: `${PREFIX}${iv.toString('base64')}:${authTag.toString('base64')}:${ciphertext.toString('base64')}`,
    isEncrypted: true,
  };
}

function tryDecryptWithKey(payload: string, key: Buffer): string | undefined {
  const body = payload.slice(PREFIX.length);
  const parts = body.split(':');
  if (parts.length !== 3) return undefined;
  const [ivB64, tagB64, cipherB64] = parts;
  try {
    const iv = Buffer.from(ivB64, 'base64');
    const authTag = Buffer.from(tagB64, 'base64');
    const ciphertext = Buffer.from(cipherB64, 'base64');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return decrypted.toString('utf8');
  } catch {
    return undefined;
  }
}

/**
 * Decrypts AES-256-GCM chat text stored with the `enc:v1:` prefix.
 * Legacy unencrypted rows pass through safely; supports optional key rotation via
 * CHAT_ENCRYPTION_PREVIOUS_KEY.
 */
export function decryptChatText(stored: string, env: NodeJS.ProcessEnv = process.env): string {
  if (!isEncryptedPayload(stored)) {
    return stored;
  }
  const primary = getCachedKey(env.CHAT_ENCRYPTION_KEY);
  if (primary) {
    const plain = tryDecryptWithKey(stored, primary);
    if (plain !== undefined) return plain;
  }
  const previous = getCachedKey(env.CHAT_ENCRYPTION_PREVIOUS_KEY);
  if (previous) {
    const plain = tryDecryptWithKey(stored, previous);
    if (plain !== undefined) return plain;
  }
  return '[Encrypted message unavailable]';
}
