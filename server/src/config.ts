import path from 'path';
import dotenv from 'dotenv';

dotenv.config({ path: path.resolve(__dirname, '../.env') });

const isProduction = process.env.NODE_ENV === 'production';
const isTest = process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST);
// Netlify sets NETLIFY (build) and NETLIFY_DEV / AWS_LAMBDA_FUNCTION_NAME (runtime)
const isNetlify = Boolean(process.env.NETLIFY || process.env.AWS_LAMBDA_FUNCTION_NAME);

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
  jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? '8h',
  // Netlify is always HTTPS, so cookies are Secure there unless explicitly disabled
  cookieSecure: process.env.COOKIE_SECURE ? process.env.COOKIE_SECURE === 'true' : isNetlify,
  companyName: process.env.COMPANY_NAME ?? 'Your Company',
  clientDist: path.resolve(__dirname, '../../client/dist'),
};
