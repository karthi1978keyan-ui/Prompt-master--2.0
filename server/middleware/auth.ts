import type { NextFunction, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth, type Auth as FirebaseAdminAuth } from 'firebase-admin/auth';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface AuthenticatedRequest extends Request {
  uid?: string;
  userEmail?: string;
}

function initFirebaseAdminAuth(): FirebaseAdminAuth | null {
  try {
    const configPath = path.resolve(__dirname, '..', '..', 'firebase-applet-config.json');
    if (!fs.existsSync(configPath)) return null;
    const raw = fs.readFileSync(configPath, 'utf8');
    const parsed = JSON.parse(raw) as { projectId?: string };
    const projectId =
      typeof parsed?.projectId === 'string' ? parsed.projectId.trim() : '';
    if (!projectId || projectId === 'remixed-project-id') {
      return null;
    }
    const adminApp = getApps().length ? getApp() : initializeApp({ projectId });
    return getAuth(adminApp);
  } catch (err) {
    console.error(
      '[Firebase Admin Init Error]',
      err instanceof Error ? err.name : 'InitializationError'
    );
    return null;
  }
}

const firebaseAdminAuth = initFirebaseAdminAuth();

export async function requireFirebaseAuth(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  if (!firebaseAdminAuth) {
    res.status(503).json({
      error:
        'Authentication service is not configured yet. Offline features remain available.',
    });
    return;
  }

  const authHeader = req.headers.authorization;
  if (typeof authHeader !== 'string' || !/^Bearer\s+/i.test(authHeader)) {
    res.status(401).json({
      error:
        'Please sign in with Google or Email to use Gemini AI features. Offline Local Check and your Prompt Library remain available.',
    });
    return;
  }

  const idToken = authHeader.replace(/^Bearer\s+/i, '').trim();
  if (!idToken) {
    res.status(401).json({
      error: 'Missing authentication token. Please sign in and try again.',
    });
    return;
  }

  try {
    // 1-arg verifyIdToken checks signature, expiry, and audience without requiring IAM.
    const decoded = await firebaseAdminAuth.verifyIdToken(idToken);
    (req as AuthenticatedRequest).uid = decoded.uid;
    (req as AuthenticatedRequest).userEmail = decoded.email;
    next();
  } catch {
    res.status(401).json({
      error:
        'Your sign-in session is invalid or expired. Please sign in again to continue.',
    });
  }
}
