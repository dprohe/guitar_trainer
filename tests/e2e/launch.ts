import { _electron as electron } from '@playwright/test'

/** Uses a throwaway data folder, so tests never touch real progress. */
export async function launch(dataDir: string, devUrl?: string, syncPort?: number) {
  const env = Object.fromEntries(Object.entries(process.env).filter((e): e is [string, string] => e[1] !== undefined))
  delete env.ELECTRON_RUN_AS_NODE
  env.GUITAR_TRAINER_SYNC_HOST = '127.0.0.1'
  if (syncPort) env.GUITAR_TRAINER_SYNC_PORT = String(syncPort)
  if (devUrl) env.GUITAR_TRAINER_DEV_URL = devUrl
  const app = await electron.launch({ args: [`--user-data-dir=${dataDir}`, '--mute-audio', '.'], env })
  return { app, page: await app.firstWindow() }
}
