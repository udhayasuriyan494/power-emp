import { createApp } from '../server/src/app';

// vercel.json rewrites /api/* to this function; the request keeps its original /api/... URL, which is
// what the Express app is mounted on.
export default createApp();
