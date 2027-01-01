import { invoke } from '@tauri-apps/api/core'

export interface Database {
  query<T = void>(name: string, params?: unknown[]): Promise<T>
}

let ready: Promise<Database> | null = null

export function getDb(): Promise<Database> {
  if (!ready) {
    ready = invoke('init_library').then(() => ({
      query<T>(name: string, params: unknown[] = []) {
        return invoke<T>('library_query', { name, params })
      },
    })).catch(error => {
      ready = null
      throw error
    })
  }
  return ready
}
