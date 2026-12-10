import { getDatabase } from '@netlify/database';
import { drizzle } from 'drizzle-orm/netlify-db';
import * as schema from './schema.ts';
import type { PostgresPool } from '../src/server/db.ts';

function connectPool(): PostgresPool {
  const connection = getDatabase();
  if (connection.driver === 'serverless') {
    return drizzle({ client: connection, schema }).$client.pool;
  }
  return connection.pool;
}

let pool: PostgresPool | undefined;

export function getManagedPool(): PostgresPool {
  return (pool ??= connectPool());
}
