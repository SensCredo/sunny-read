import type { Database } from '@/db'

export async function getSetting(db: Database, key: string): Promise<string | null> {
  const rows = await db.query<{ value: string }[]>('setting', [key])
  return rows[0]?.value ?? null
}

export function setSetting(db: Database, key: string, value: string) {
  return db.query('setSetting', [key, value])
}
