import type { NextFunction, Request, Response } from 'express';
import { getApp, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import fs from 'fs';
import path from 'path';

const DEFAULT_ADMIN_EMAIL = 'iniyank2805@gmail.com';

let cachedAdminApp: App | null = null;
let cachedAdminEmails: Set<string> | null = null;

function readProjectId(): string {
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as { projectId?: string };
      if (typeof cfg.projectId === 'string' && cfg.projectId.trim()) {
        return cfg.projectId.trim();
      }
    }
  } catch {
    // Fallback to environment variable if present
  }
  return (process.env.FIREBASE_PROJECT_ID || process.env.GOOGLE_CLOUD_PROJECT || '').trim();
}

function getFirebaseAdminApp(): App | null {
  if (cachedAdminApp) return cachedAdminApp;
  const projectId = readProjectId();
  if (!projectId || projectId === 'remixed-project-id') {
    return null;
  }
  // verifyIdToken() requires NO IAM roles and works on Starter Tier & user-owned projects alike.
  cachedAdminApp = getApps().length > 0 ? getApp() : initializeApp({ projectId });
  return cachedAdminApp;
}

export function getAdminEmailAllowlist(): Set<string> {
  if (cachedAdminEmails) return cachedAdminEmails;
  const configured = (process.env.ADMIN_EMAIL || DEFAULT_ADMIN_EMAIL)
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  cachedAdminEmails = new Set(configured);
  return cachedAdminEmails;
}

export function isDecodedTokenAdmin(decoded: DecodedIdToken | null): boolean {
  if (!decoded || decoded.email_verified !== true || typeof decoded.email !== 'string') {
    return false;
  }
  return getAdminEmailAllowlist().has(decoded.email.trim().toLowerCase());
}

export async function verifyBearerToken(req: Request): Promise<DecodedIdToken | null> {
  const header = req.headers.authorization;
  if (!header || typeof header !== 'string' || !header.startsWith('Bearer ')) {
    return null;
  }
  const token = header.slice('Bearer '.length).trim();
  if (!token || token.length > 8192) {
    return null;
  }
  const app = getFirebaseAdminApp();
  if (!app) {
    return null;
  }
  try {
    return await getAuth(app).verifyIdToken(token);
  } catch {
    return null;
  }
}

export interface AuthenticatedAdminRequest extends Request {
  adminUser?: {
    uid: string;
    email: string;
    name?: string;
  };
}

/**
 * Express middleware strictly enforcing a verified Firebase ID token
 * whose verified email matches the configured admin allowlist.
 */
export async function requireVerifiedAdmin(
  req: AuthenticatedAdminRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const header = req.headers.authorization;
  if (!header || typeof header !== 'string' || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in as admin.' });
    return;
  }

  const decoded = await verifyBearerToken(req);
  if (!decoded) {
    res.status(401).json({ error: 'Invalid or expired sign-in token. Please sign in again.' });
    return;
  }

  if (!isDecodedTokenAdmin(decoded)) {
    res.status(403).json({
      error:
        decoded.email_verified !== true
          ? 'Please verify your email address before accessing admin tools.'
          : 'Admin access required for this resource.',
    });
    return;
  }

  req.adminUser = {
    uid: decoded.uid,
    email: decoded.email || '',
    name: typeof decoded.name === 'string' ? decoded.name : undefined,
  };
  next();
}
