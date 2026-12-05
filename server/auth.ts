import type { NextFunction, Request, Response } from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirebaseConfig } from './config.ts';

export interface AuthenticatedRequest extends Request {
  authContext?: {
    uid: string;
    email: string;
    emailVerified: boolean;
    idToken: string;
  };
}

function getAdminAuth() {
  const cfg = getFirebaseConfig();
  const app = getApps().length
    ? getApp()
    : initializeApp({
        projectId: cfg.projectId,
      });
  return getAuth(app);
}

export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Missing Bearer authorization token.' });
      return;
    }

    const idToken = authHeader.slice('Bearer '.length).trim();
    if (!idToken || idToken.length > 8192) {
      res.status(401).json({ error: 'Malformed authorization token.' });
      return;
    }

    const decoded = await getAdminAuth().verifyIdToken(idToken);
    if (!decoded.uid) {
      res.status(401).json({ error: 'Invalid Firebase identity token.' });
      return;
    }
    if (decoded.email_verified !== true) {
      res.status(403).json({ error: 'Verified email identity is required.' });
      return;
    }

    req.authContext = {
      uid: decoded.uid,
      email: decoded.email || '',
      emailVerified: Boolean(decoded.email_verified),
      idToken,
    };

    next();
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Authentication failed';
    res.status(401).json({ error: `Unauthorized: ${message}` });
  }
}
