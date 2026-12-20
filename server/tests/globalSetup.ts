import fs from 'fs';
import path from 'path';
import { PrismaClient } from '@prisma/client';

// Builds a fresh SQLite test database by replaying the committed migration SQL.
export default async function setup() {
  const prismaDir = path.resolve(__dirname, '../prisma');
  const dbFile = path.join(prismaDir, 'test.db');
  for (const f of [dbFile, `${dbFile}-journal`]) if (fs.existsSync(f)) fs.rmSync(f);

  const client = new PrismaClient({ datasources: { db: { url: 'file:./test.db' } } });
  try {
    const migrationsDir = path.join(prismaDir, 'migrations');
    const dirs = fs
      .readdirSync(migrationsDir, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
      .sort();
    for (const dir of dirs) {
      const sql = fs.readFileSync(path.join(migrationsDir, dir, 'migration.sql'), 'utf8');
      const statements = sql
        .split('\n')
        .filter((l) => !l.trim().startsWith('--'))
        .join('\n')
        .split(/;\s*(?:\n|$)/)
        .map((s) => s.trim())
        .filter(Boolean);
      for (const statement of statements) await client.$executeRawUnsafe(statement);
    }
  } finally {
    await client.$disconnect();
  }
}
