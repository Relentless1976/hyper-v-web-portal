/**
 * PostgreSQL Database Configuration
 * SQLite 완전 제거 - PostgreSQL 전용
 */

import { Pool, PoolClient } from 'pg';

// PostgreSQL 설정
const pgConfig = {
  host: process.env.PG_HOST || 'localhost',
  port: parseInt(process.env.PG_PORT || '5432'),
  database: process.env.PG_DATABASE || 'hyperv_portal',
  user: process.env.PG_USER || 'postgres',
  password: process.env.PG_PASSWORD || 'postgres',
  max: 20, // 최대 연결 수
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 2000,
};

// 데이터베이스 풀
let pool: Pool | null = null;

/**
 * 데이터베이스 초기화
 */
export async function initializeDatabase(): Promise<void> {
  pool = new Pool(pgConfig);
  
  // 연결 테스트
  const client = await pool.connect();
  try {
    await client.query('SELECT NOW()');
    console.log('✅ PostgreSQL connected successfully');
    
    // 테이블 생성
    await createTables(client);
    console.log('✅ Database tables initialized');
  } finally {
    client.release();
  }
}

/**
 * 테이블 생성
 */
async function createTables(client: PoolClient): Promise<void> {
  // users 테이블
  await client.query(`
    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      username VARCHAR(255) UNIQUE NOT NULL,
      password VARCHAR(255) NOT NULL,
      role VARCHAR(50) NOT NULL DEFAULT 'user',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // server_type enum (이미 존재하면 무시)
  await client.query(`
    DO $$ BEGIN
      CREATE TYPE server_type AS ENUM ('internal', 'external');
    EXCEPTION
      WHEN duplicate_object THEN null;
    END $$;
  `);

  // servers 테이블
  await client.query(`
    CREATE TABLE IF NOT EXISTS servers (
      id SERIAL PRIMARY KEY,
      name VARCHAR(255) UNIQUE NOT NULL,
      type server_type NOT NULL,
      hostname VARCHAR(255) NOT NULL,
      port INTEGER DEFAULT 5985,
      username VARCHAR(255) NOT NULL,
      password VARCHAR(255) NOT NULL,
      use_ssl BOOLEAN DEFAULT false,
      is_default BOOLEAN DEFAULT false,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // user_vm_assignments 테이블
  await client.query(`
    CREATE TABLE IF NOT EXISTS user_vm_assignments (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      server_id INTEGER NOT NULL REFERENCES servers(id) ON DELETE CASCADE,
      vm_id VARCHAR(255) NOT NULL,
      vm_name VARCHAR(255) NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // system_settings 테이블
  await client.query(`
    CREATE TABLE IF NOT EXISTS system_settings (
      id SERIAL PRIMARY KEY,
      key VARCHAR(255) UNIQUE NOT NULL,
      value TEXT NOT NULL,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // vm_credentials 테이블
  await client.query(`
    CREATE TABLE IF NOT EXISTS vm_credentials (
      id SERIAL PRIMARY KEY,
      assignment_id INTEGER UNIQUE NOT NULL REFERENCES user_vm_assignments(id) ON DELETE CASCADE,
      username VARCHAR(255) NOT NULL,
      password_encrypted TEXT NOT NULL,
      domain VARCHAR(255) DEFAULT '',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);
}

/**
 * 데이터베이스 Pool 가져오기
 */
export function getPool(): Pool {
  if (!pool) {
    throw new Error('Database not initialized. Call initializeDatabase() first.');
  }
  return pool;
}

/**
 * SQL 쿼리 실행 (SELECT)
 */
export async function query(sql: string, params: any[] = []): Promise<any[]> {
  const p = getPool();
  const result = await p.query(sql, params);
  return result.rows;
}

/**
 * SQL 쿼리 실행 (INSERT/UPDATE/DELETE)
 */
export async function run(sql: string, params: any[] = []): Promise<{ lastID: number; changes: number }> {
  const p = getPool();
  
  // INSERT 문에 RETURNING id 추가
  let modifiedSql = sql;
  if (sql.trim().toUpperCase().startsWith('INSERT') && !sql.toUpperCase().includes('RETURNING')) {
    modifiedSql = sql.replace(/;?\s*$/, ' RETURNING id');
  }
  
  const result = await p.query(modifiedSql, params);
  const lastID = result.rows[0]?.id || 0;
  return { lastID, changes: result.rowCount || 0 };
}

/**
 * Admin 계정 존재 여부 확인
 */
export async function hasAdminAccount(): Promise<boolean> {
  try {
    const result = await query("SELECT COUNT(*) as count FROM users WHERE role = 'admin'");
    return parseInt(result[0]?.count || '0') > 0;
  } catch {
    return false;
  }
}

/**
 * 데이터베이스 연결 종료
 */
export async function closeDatabase(): Promise<void> {
  if (pool) {
    await pool.end();
    pool = null;
  }
}

export default { 
  initializeDatabase, 
  getPool, 
  query, 
  run, 
  hasAdminAccount,
  closeDatabase,
};
