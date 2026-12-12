import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import { config } from './config.js';

const dir = path.join(config.root, 'server', 'migrations');
const client = new pg.Client({ connectionString: config.migrateDatabaseUrl() });
try {
  await client.connect();
} catch (err: any) {
  console.error(`\n  Cannot connect to Postgres with MIGRATE_DATABASE_URL (${err?.code ?? err?.message}).\n  Is it running? With Docker:  docker compose up -d\n`);
  process.exit(1);
}
try {
  // app_user: login, not superuser, no BYPASSRLS, owns nothing.
  const pw = config.appDbPassword();
  const exists = await client.query("select 1 from pg_roles where rolname = 'app_user'");
  const verb = exists.rowCount ? 'alter' : 'create';
  await client.query(`${verb} role app_user login nosuperuser nobypassrls nocreatedb nocreaterole password ${client.escapeLiteral(pw)}`);

  await client.query('create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())');
  await client.query('revoke all on schema_migrations from public');
  const done = new Set((await client.query('select name from schema_migrations')).rows.map((r) => r.name));
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
    if (done.has(file)) continue;
    console.log(`applying ${file}`);
    await client.query('begin');
    try {
      await client.query(readFileSync(path.join(dir, file), 'utf8'));
      await client.query('insert into schema_migrations(name) values ($1)', [file]);
      await client.query('commit');
    } catch (err) {
      await client.query('rollback');
      if ((err as any)?.message?.includes('extension "vector"')) {
        console.error('\n  pgvector is not installed on this Postgres. Use the docker compose database or install pgvector.\n');
        process.exit(1);
      }
      throw err;
    }
  }
  console.log('migrations up to date');
} finally {
  await client.end();
}
