import Database from '@tauri-apps/plugin-sql'

export async function getSetting(db: Database, key: string): Promise<string | null> {
  const rows = await db.select<Array<{ value: string }>>(
    'SELECT value FROM settings WHERE key = ?',
    [key]
  )
  return rows[0]?.value || null
}

export async function setSetting(db: Database, key: string, value: string): Promise<void> {
  await db.execute(
    `INSERT OR REPLACE INTO settings (key, value, updated_at)
     VALUES (?, ?, datetime('now'))`,
    [key, value]
  )
}
