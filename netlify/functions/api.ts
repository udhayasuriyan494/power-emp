import serverless from 'serverless-http';
import { createApp } from '../../server/src/app';

const run = serverless(createApp());

interface LambdaEvent {
  path: string;
  rawUrl?: string;
  [key: string]: unknown;
}

/**
 * netlify.toml rewrites /api/* to this function. Depending on how Netlify forwards the request
 * the path is either the original (/api/...) or the function path (/.netlify/functions/api/...),
 * so normalise both to the /api/... URL the Express app is mounted on.
 */
export function normalizePath(path: string): string {
  const stripped = path.replace(/^\/\.netlify\/functions\/api(?=\/|$)/, '');
  const withSlash = stripped.startsWith('/') ? stripped : `/${stripped}`;
  return withSlash.startsWith('/api') ? withSlash : `/api${withSlash === '/' ? '' : withSlash}`;
}

export const handler = (event: LambdaEvent, context: unknown) =>
  run({ ...event, path: normalizePath(event.path) }, context as never);
