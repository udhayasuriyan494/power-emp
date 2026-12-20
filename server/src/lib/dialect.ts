/** True when DATABASE_URL points at PostgreSQL (production on Netlify) rather than the local SQLite file. */
export const isPostgres = /^postgres(ql)?:/i.test(process.env.DATABASE_URL ?? '');

/** Case-insensitive substring filter: SQLite's LIKE already is; PostgreSQL needs mode: 'insensitive'. */
export const containsInsensitive = (value: string) =>
  (isPostgres ? { contains: value, mode: 'insensitive' } : { contains: value }) as { contains: string };
