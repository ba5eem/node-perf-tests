import { Pool } from 'pg';
import type { OrmDriver, UserRecord } from '../types.js';

export function createPgDriver(connectionString: string): OrmDriver {
  let pool: Pool | null = null;

  const getPool = (): Pool => {
    if (!pool) {
      throw new Error('pg driver is not connected');
    }
    return pool;
  };

  return {
    id: 'pg',
    label: 'pg (raw SQL)',

    async connect() {
      pool = new Pool({ connectionString });
      const client = await pool.connect();
      client.release();
    },

    async insert(name: string): Promise<UserRecord> {
      const { rows } = await getPool().query<UserRecord>(
        'INSERT INTO users (name) VALUES ($1) RETURNING id, name',
        [name],
      );
      return rows[0];
    },

    async selectById(id: number): Promise<UserRecord | null> {
      const { rows } = await getPool().query<UserRecord>(
        'SELECT id, name FROM users WHERE id = $1',
        [id],
      );
      return rows[0] ?? null;
    },

    async update(id: number, name: string): Promise<UserRecord> {
      const { rows } = await getPool().query<UserRecord>(
        'UPDATE users SET name = $1 WHERE id = $2 RETURNING id, name',
        [name, id],
      );
      return rows[0];
    },

    async delete(id: number): Promise<void> {
      await getPool().query('DELETE FROM users WHERE id = $1', [id]);
    },

    async disconnect() {
      if (pool) {
        await pool.end();
        pool = null;
      }
    },
  };
}
