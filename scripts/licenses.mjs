// Collects the licenses of everything that ships inside the app into dist/licenses.txt.
import { execSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const read = (file) => readFileSync(file, 'utf8').replace(/\r\n/g, '\n').trim()
const folders = execSync('npm ls --omit=dev --all --parseable', { cwd: root, encoding: 'utf8' })
  .split(/\r?\n/).filter((f) => f.includes('node_modules')).sort()

const parts = [`Guitar Trainer\n\n${read(path.join(root, 'LICENSE'))}`]
for (const folder of folders) {
  const { name, version, license } = JSON.parse(read(path.join(folder, 'package.json')))
  const texts = readdirSync(folder).filter((f) => /^(licen[cs]e|notice)(\.(md|txt))?$/i.test(f)).map((f) => read(path.join(folder, f)))
  parts.push(`${name} ${version} (${license})\n\n${texts.join('\n\n')}`.trim())
}
const tab = path.join(root, 'node_modules/@coderline/alphatab/dist')
for (const [title, file] of [['Bravura music font', 'font/Bravura-OFL.txt'], ['Sonivox instrument sounds', 'soundfont/LICENSE']]) {
  if (!existsSync(path.join(tab, file))) throw new Error(`The license of ${title} is missing`)
  parts.push(`${title}\n\n${read(path.join(tab, file))}`)
}
for (const [title, file] of [
  ['MS Basic drum sounds from MuseScore', 'MS-Basic-LICENSE.md'],
  ['Unruly Drums, Big Rusty Drums and Swirly Drums by Karoryfer Samples', 'CC0-LICENSE.txt'],
]) parts.push(`${title}\n\n${read(path.join(root, 'public/drums', file))}`)
parts.push('The Android app also contains the AndroidX and Kotlin libraries, under the Apache License 2.0 shown above for dexie.\n'
  + 'The Windows app is built with Electron and Chromium. Their licenses are next to the installed program,\n'
  + 'in LICENSE.electron.txt and LICENSES.chromium.html. So is the Mac app, which has them inside, in Contents/Resources.\n\nThe source code of alphaTab is at https://github.com/CoderLine/alphaTab')
writeFileSync(path.join(root, 'dist/licenses.txt'), parts.join(`\n\n${'='.repeat(80)}\n\n`))
console.log(`Licenses of ${folders.length} packages collected`)
