import crypto from 'crypto';

export const ATTENDEE_COOKIE_NAME = 'sbg_attendee_session';

/**
 * PBKDF2 Password Hashing (100,000 iterations SHA-512 with 16-byte random salt)
 * Stores separate passwords for normal attendees in public.attendee_users table.
 */
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.pbkdf2Sync(password, salt, 100000, 64, 'sha512').toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  if (!storedHash || !storedHash.includes(':')) return false;
  try {
    const [salt, key] = storedHash.split(':');
    const hash = crypto.pbkdf2Sync(password, salt, 100000, 64, 'sha512').toString('hex');
    return crypto.timingSafeEqual(Buffer.from(key, 'hex'), Buffer.from(hash, 'hex'));
  } catch {
    return false;
  }
}

/**
 * Sign and Verify Attendee Session Tokens
 * Uses HMAC-SHA256 with the server-side secret key to provide tamper-proof sessions.
 */
export function signAttendeeSession(data: { id: string; email: string }): string {
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY || 'sbg-attendee-secret-key';
  const payloadObj = {
    ...data,
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60, // 30 days
  };
  const payloadStr = Buffer.from(JSON.stringify(payloadObj)).toString('base64url');
  const hmac = crypto.createHmac('sha256', secret).update(payloadStr).digest('base64url');
  return `${payloadStr}.${hmac}`;
}

export function verifyAttendeeSession(token: string): { id: string; email: string } | null {
  if (!token || !token.includes('.')) return null;
  const [payloadStr, signature] = token.split('.');
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY || 'sbg-attendee-secret-key';
  const expectedHmac = crypto.createHmac('sha256', secret).update(payloadStr).digest('base64url');
  if (signature !== expectedHmac) return null;
  try {
    const decoded = JSON.parse(Buffer.from(payloadStr, 'base64url').toString('utf8'));
    if (decoded.exp && decoded.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}
