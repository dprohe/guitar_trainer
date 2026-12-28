// Builds the Android app, and installs it on a connected phone when run with "install".
// The Android tools live next to the repository, in ../android-sdk.
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const sdk = path.resolve(root, '..', 'android-sdk')
if (!existsSync(sdk)) {
  console.error(`The Android tools were not found in ${sdk}. See README.md.`)
  process.exit(1)
}

const env = {
  ...process.env,
  ANDROID_HOME: sdk,
  // Keeps downloads, and the key that signs the app, out of the user's home folder.
  GRADLE_USER_HOME: path.join(sdk, 'gradle-home'),
  ANDROID_USER_HOME: path.join(sdk, 'user-home'),
}
const run = (file, args, cwd = root) => execFileSync(file, args, { cwd, env, stdio: 'inherit' })

try {
  run(process.execPath, [path.join(root, 'node_modules/@capacitor/cli/bin/capacitor'), 'sync', 'android'])
  const android = path.join(root, 'android')
  run(process.env.ComSpec, ['/d', '/c', '.\\gradlew.bat', 'assembleDebug', '--console=plain'], android)
  const apk = path.join(android, 'app/build/outputs/apk/debug/app-debug.apk')
  console.log(`\nBuilt ${apk}`)
  if (process.argv.includes('install')) run(path.join(sdk, 'platform-tools/adb.exe'), ['install', '-r', apk])
} catch (error) {
  // The tool that failed has already explained itself.
  process.exit(error.status || 1)
}
