import knex, { type Knex } from 'knex';
import type { OrmDriver, UserRecord } from '../types.js';

export function createKnexDriver(connectionString: string): OrmDriver {
  let db: Knex | null = null;

  const getDb = (): Knex => {
    if (!db) {
      throw new Error('knex driver is not connected');
    }
    return db;
  };

  return {
    id: 'knex',
    label: 'Knex.js',

    async connect() {
      db = knex({
        client: 'pg',
        connection: connectionString,
      });
      await db.raw('SELECT 1');
    },

    async insert(name: string): Promise<UserRecord> {
      const [row] = await getDb()<UserRecord>('users')
        .insert({ name })
        .returning(['id', 'name']);
      return row;
    },

    async selectById(id: number): Promise<UserRecord | null> {
      const row = await getDb()<UserRecord>('users')
        .select(['id', 'name'])
        .where({ id })
        .first();
      return row ?? null;
    },

    async update(id: number, name: string): Promise<UserRecord> {
      const [row] = await getDb()<UserRecord>('users')
        .where({ id })
        .update({ name })
        .returning(['id', 'name']);
      return row;
    },

    async delete(id: number): Promise<void> {
      await getDb()('users').where({ id }).delete();
    },

    async disconnect() {
      if (db) {
        await db.destroy();
        db = null;
      }
    },
  };
}
