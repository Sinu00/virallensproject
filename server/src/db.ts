import pg from 'pg';
import { config } from './config.js';

export const pool = new pg.Pool({ connectionString: config.databaseUrl(), max: 10 });

export type Db = pg.PoolClient;

/**
 * The only way to touch user-owned tables. Opens a transaction on one pooled
 * client and sets app.user_id transaction-locally (set_config(..., true)), so
 * RLS sees the user and the setting dies with the transaction.
 */
export async function withUser<T>(userId: string, fn: (db: Db) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('begin');
    await client.query("select set_config('app.user_id', $1, true)", [userId]);
    // Keep HNSW results complete when RLS filters rows after the index scan.
    await client.query("select set_config('hnsw.iterative_scan', 'relaxed_order', true)");
    const result = await fn(client);
    await client.query('commit');
    return result;
  } catch (err) {
    await client.query('rollback').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}
