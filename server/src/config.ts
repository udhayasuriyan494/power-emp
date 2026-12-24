import path from 'path';
import dotenv from 'dotenv';

dotenv.config({ path: path.resolve(__dirname, '../.env') });

const isProduction = process.env.NODE_ENV === 'production';
const isTest = process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST);
// Netlify sets NETLIFY (build) and NETLIFY_DEV / AWS_LAMBDA_FUNCTION_NAME (runtime)
const isNetlify = Boolean(process.env.NETLIFY || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.VERCEL);

const jwtSecret = process.env.JWT_SECRET;
if (!jwtSecret && (isProduction || isNetlify)) {
  throw new Error('JWT_SECRET must be set in production');
}

export const config = {
  isProduction,
  isTest,
  isNetlify,
  port: Number(process.env.PORT ?? 3001),
  jwtSecret: jwtSecret ?? 'insecure-dev-secret-do-not-use-in-production',
  // A session dies after this many minutes without an authenticated request (the token slides forward on use)
  idleTimeoutMinutes: Number(process.env.IDLE_TIMEOUT_MINUTES ?? 10),
  // Hard cap on a session's total length, however active the user is
  sessionMaxHours: Number(process.env.SESSION_MAX_HOURS ?? 8),
  // Lifetime left on the cookie when the page reports it is closing; a reload renews it, a closed tab lets it lapse
  closeGraceSeconds: 30,
  // Cookies are Secure in production and on serverless hosts unless explicitly disabled
  cookieSecure: process.env.COOKIE_SECURE ? process.env.COOKIE_SECURE === 'true' : isProduction || isNetlify,
  companyName: process.env.COMPANY_NAME ?? 'Your Company',
  clientDist: path.resolve(__dirname, '../../client/dist'),
};
