// Builds the Android app:  node scripts/android.mjs [release] [install]
// "release" makes the smaller version for publishing, "install" puts it on a phone connected by USB.
// Locally, the Android tools and the key that signs the app live next to the repository, in ../android-sdk and ../signing.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { runWithRetry } from './retry.mjs'

const root = path.resolve(import.meta.dirname, '..')
const local = path.resolve(root, '..', 'android-sdk')
const key = path.resolve(root, '..', 'signing')
const type = process.argv.includes('release') ? 'release' : 'debug'
const env = { ...process.env }
if (existsSync(local)) {
  env.ANDROID_HOME = local
  // Keeps downloads out of the user's home folder.
  env.GRADLE_USER_HOME = path.join(local, 'gradle-home')
  env.ANDROID_USER_HOME = path.join(local, 'user-home')
}
if (!env.ANDROID_HOME) {
  console.error(`The Android tools were not found in ${local}. See docs/dev/setup.md.`)
  process.exit(1)
}
if (!env.ANDROID_KEYSTORE && existsSync(key)) {
  env.ANDROID_KEYSTORE = path.join(key, 'guitar-trainer.jks')
  env.ANDROID_KEYSTORE_PASSWORD = readFileSync(path.join(key, 'password.txt'), 'utf8').trim()
}
if (type === 'release' && !env.ANDROID_KEYSTORE) {
  console.error('A release has to be signed. Set ANDROID_KEYSTORE and ANDROID_KEYSTORE_PASSWORD.')
  process.exit(1)
}
const run = (file, args, cwd = root) => execFileSync(file, args, { cwd, env, stdio: 'inherit' })

try {
  run(process.execPath, [path.join(root, 'node_modules/@capacitor/cli/bin/capacitor'), 'sync', 'android'])
  const android = path.join(root, 'android')
  const task = [type === 'release' ? 'assembleRelease' : 'assembleDebug', '--console=plain']
  const [file, args] = process.platform === 'win32' ? [process.env.ComSpec, ['/d', '/c', '.\\gradlew.bat', ...task]] : ['sh', ['./gradlew', ...task]]
  // Whatever was downloaded before a failure is kept, so each try has less left to fetch.
  await runWithRetry(file, args, { cwd: android, env })
  const apk = path.join(android, `app/build/outputs/apk/${type}/app-${type}.apk`)
  console.log(`\nBuilt ${apk}`)
  if (process.argv.includes('install')) run(path.join(env.ANDROID_HOME, 'platform-tools/adb'), ['install', '-r', apk])
} catch (error) {
  // The tool that failed has already explained itself.
  process.exit(error.status || 1)
}
