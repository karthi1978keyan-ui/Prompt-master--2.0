import type { Express, NextFunction, Request, Response } from 'express';

export const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://www.googletagmanager.com https://apis.google.com https://accounts.google.com https://www.gstatic.com https://www.google.com https://www.recaptcha.net",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob: https://images.unsplash.com https://raw.githubusercontent.com https://*.googleusercontent.com https://www.google-analytics.com https://www.googletagmanager.com",
  "connect-src 'self' https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://www.googleapis.com https://apis.google.com https://accounts.google.com https://firebase.googleapis.com https://firebaseinstallations.googleapis.com https://www.google-analytics.com https://*.google-analytics.com https://*.analytics.google.com https://www.googletagmanager.com",
  "frame-src 'self' https://refined-heuristic-4g33w.firebaseapp.com https://*.firebaseapp.com https://accounts.google.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

/**
 * Configures Express proxy trust strictly for known hosting proxy ranges.
 * - Direct local / non-proxied execution: `false` (ignores all X-Forwarded-For headers).
 * - Explicit `TRUSTED_PROXY_CIDRS` env var: trusts only those configured CIDRs/subnets.
 * - Cloud Run (`K_SERVICE` present): trusts only GCP/Cloud Run link-local & private VPC proxies
 *   (`['linklocal', 'uniquelocal']`), rejecting arbitrary public or direct client-supplied headers.
 */
export function resolveTrustedProxySetting(
  env: NodeJS.ProcessEnv = process.env
): false | string[] {
  const customCidrs = env.TRUSTED_PROXY_CIDRS?.trim();
  if (customCidrs) {
    const parsed = customCidrs
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    return parsed.length > 0 ? parsed : false;
  }

  if (env.K_SERVICE) {
    return ['linklocal', 'uniquelocal'];
  }

  return false;
}

export function securityHeadersMiddleware(
  _req: Request,
  res: Response,
  next: NextFunction
): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Content-Security-Policy', CONTENT_SECURITY_POLICY);
  next();
}

export function configureExpressSecurity(
  app: Express,
  env: NodeJS.ProcessEnv = process.env
): void {
  app.disable('x-powered-by');
  app.set('trust proxy', resolveTrustedProxySetting(env));
  app.use(securityHeadersMiddleware);
}
