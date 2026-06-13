import Database from '@tauri-apps/plugin-sql'

let db: Database | null = null
let migrationsRan = false

export async function getDb(): Promise<Database> {
  if (!db) {
    db = await Database.load('sqlite:sunny-puzzle.db')
    if (!migrationsRan) {
      await runMigrations(db)
      migrationsRan = true
    }
  }
  return db
}

export async function initDatabase(): Promise<void> {
  await getDb()
}

async function runMigrations(database: Database): Promise<void> {
  const migrations = await import('./migrations')
  for (const sql of migrations.default) {
    try {
      await database.execute(sql, [])
    } catch (e) {
      console.error('Migration error:', e)
    }
  }
  console.log('Database migrations completed')
}

export function closeDb(): void {
  db = null
  migrationsRan = false
}
