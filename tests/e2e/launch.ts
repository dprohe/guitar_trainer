import { _electron as electron } from '@playwright/test'

/** Uses a throwaway data folder, so tests never touch real progress. */
export async function launch(dataDir: string, devUrl?: string) {
  const env = Object.fromEntries(Object.entries(process.env).filter((e): e is [string, string] => e[1] !== undefined))
  delete env.ELECTRON_RUN_AS_NODE
  if (devUrl) env.GUITAR_TRAINER_DEV_URL = devUrl
  const app = await electron.launch({ args: [`--user-data-dir=${dataDir}`, '--mute-audio', '.'], env })
  return { app, page: await app.firstWindow() }
}
