import { expect, test, type Page } from '@playwright/test'
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { choose, wav } from './files'
import { launch } from './launch'

/** Other tests use the usual one at the same time */
const PORT = 41740

/** What the Java parts of the phone app do. Files are kept in `folder`. */
function phoneParts(folder: string, picked: string[]) {
  const real = (file: string) => file.replace('file://', '')
  const size = (file: string) => (existsSync(real(file)) ? statSync(real(file)).size : undefined)
  type Options = { path: string; id: string; name: string; from: number; size: number; length: number; data: string; address: string }
  const parts: Record<string, (o: Options) => unknown> = {
    pick: () => ({ files: picked.map((file) => ({ path: file, name: path.basename(file) })) }),
    keep: () => undefined,
    exists: (o) => ({ exists: size(o.path) !== undefined }),
    size: (o) => ({ size: size(o.path) }),
    read: (o) => ({ data: readFileSync(real(o.path)).subarray(o.from, o.from + o.length).toString('base64') }),
    write: (o) => {
      const part = path.join(folder, `${o.id}.part`)
      writeFileSync(part, Buffer.from(o.data, 'base64'), { flag: o.from ? 'a' : 'w' })
      if (statSync(part).size < o.size) return {}
      const file = path.join(folder, o.id + path.extname(o.name))
      renameSync(part, file)
      return { path: `file://${file}` }
    },
    discard: (o) => rmSync(real(o.path)),
    send: (o) => new Promise((resolve, reject) => {
      let answer = Buffer.alloc(0)
      const message = Buffer.from(o.data, 'base64')
      const socket = net.connect(PORT, o.address, () => {
        const length = Buffer.alloc(4)
        length.writeUInt32BE(message.length)
        socket.write(Buffer.concat([length, message]))
      })
      socket.on('error', reject).on('close', () => reject(new Error('Closed early'))).on('data', (data: Buffer) => {
        answer = Buffer.concat([answer, data])
        if (answer.length < 4 || answer.length < 4 + answer.readUInt32BE(0)) return
        resolve({ data: answer.subarray(4).toString('base64') })
        socket.destroy()
      })
    }),
  }
  return (method: string, options: Options) => parts[method]?.(options)
}

/** Makes a copy of the app believe that it runs on Android. */
async function becomePhone(page: Page, folder: string, picked: string[]) {
  await page.exposeFunction('phonePart', phoneParts(folder, picked))
  await page.addInitScript(() => {
    const methods = (names: string[]) => names.map((name) => ({ name, rtype: 'promise' }))
    Object.assign(window, {
      CapacitorCustomPlatform: { name: 'android' },
      Capacitor: {
        PluginHeaders: [
          { name: 'MediaFiles', methods: methods(['pick', 'keep', 'exists', 'size', 'read', 'write', 'discard']) },
          { name: 'Sync', methods: methods(['send']) },
          { name: 'App', methods: [{ name: 'addListener', rtype: 'callback' }, ...methods(['removeListener', 'minimizeApp'])] },
        ],
        nativePromise: (_plugin: string, method: string, options: unknown) =>
          (window as unknown as { phonePart: (m: string, o: unknown) => Promise<unknown> }).phonePart(method, options),
        nativeCallback: () => Promise.resolve('1'),
      },
    })
  })
  await page.reload()
}

test('after a sync, chosen song files are copied in both directions', async ({}, info) => {
  const [music, desk, pocket] = ['Music', 'desk', 'pocket'].map((name) => info.outputPath(name)) as [string, string, string]
  for (const folder of [music, desk, pocket]) mkdirSync(folder)
  const make = (folder: string, name: string, seconds: number) => {
    const file = path.join(folder, name)
    writeFileSync(file, wav(seconds, {}))
    return file
  }
  // Seventeen pieces, a small one, and one that will be left out
  const fromDesk = [make(desk, 'Long solo.wav', 400), make(desk, 'Short riff.wav', 1), make(desk, 'Not this one.wav', 1)]
  const fromPhone = make(pocket, 'Idea.wav', 40)
  // There is already a different file with this name.
  mkdirSync(path.join(music, 'Guitar Trainer'))
  writeFileSync(path.join(music, 'Guitar Trainer', 'Idea.wav'), 'other')

  const [computer, phone] = await Promise.all([launch(info.outputPath('data'), undefined, PORT), launch(info.outputPath('phone'))])
  const errors: string[] = []
  for (const { page } of [computer, phone]) page.on('pageerror', (e) => errors.push(e.message))
  await computer.app.evaluate(({ app }, to) => app.setPath('music', to), music)
  await becomePhone(phone.page, pocket, [fromPhone])
  await phone.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setContentSize(411, 816))

  await choose(computer.app, fromDesk)
  await computer.page.getByRole('button', { name: 'Songs' }).click()
  await computer.page.getByRole('button', { name: 'Add audio or tab files' }).click()
  await expect(computer.page.getByRole('status')).toHaveText('Added 3 files.')
  const p = phone.page
  await p.getByRole('button', { name: '☰ Menu' }).click()
  await p.getByRole('button', { name: 'Licks' }).click()
  await p.getByRole('button', { name: 'Add audio or tab files' }).click()
  await expect(p.getByRole('status')).toHaveText('Added 1 file.')

  await computer.page.getByRole('button', { name: /▾$/ }).click()
  await computer.page.getByRole('button', { name: 'Sync or back up' }).click()
  await computer.page.getByRole('button', { name: 'Show a code' }).click()
  const code = (await computer.page.getByTestId('code').textContent())!
  await p.getByRole('button', { name: '☰ Menu' }).click()
  await p.getByRole('button', { name: 'Sync or back up' }).click()
  await p.getByLabel('Code').fill(code)
  await p.getByRole('button', { name: 'Sync', exact: true }).click()
  await p.getByRole('button', { name: 'Continue' }).click()

  await expect(p.getByRole('heading', { name: 'Copy songs too?' })).toBeVisible({ timeout: 20_000 })
  await expect(computer.page.getByTestId('following')).toContainText('Progress is synced')
  await expect(p.getByRole('group', { name: /^To this phone \(3 of 3, 17\.\d MB\)$/ })).toBeVisible()
  await expect(p.getByRole('group', { name: /^To the computer \(1 of 1, 1\.\d MB\)$/ })).toBeVisible()
  await p.getByRole('checkbox', { name: 'Not this one' }).uncheck()
  expect(await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
  await p.screenshot({ path: info.outputPath('choose.png'), fullPage: true })
  await computer.page.screenshot({ path: info.outputPath('computer.png') })
  await p.getByRole('button', { name: 'Copy 3 files' }).click()
  await expect(p.getByRole('progressbar')).toBeVisible()
  await p.screenshot({ path: info.outputPath('copying.png') })
  await expect(p.getByRole('status')).toHaveText('Done. Copied 3 files.', { timeout: 30_000 })
  await expect(computer.page.getByRole('status')).toContainText('Done. Copied 3 files.')
  await expect(computer.page.getByRole('button', { name: 'Show a code' })).toBeVisible()

  // Exactly the same files, and nothing was replaced
  const copied = readdirSync(pocket).filter((name) => name !== 'Idea.wav')
  expect(copied.every((name) => name.endsWith('.wav'))).toBe(true)
  expect(copied.map((name) => statSync(path.join(pocket, name)).size).sort((a, b) => b - a)).toEqual(fromDesk.slice(0, 2).map((f) => statSync(f).size))
  const long = copied.find((name) => statSync(path.join(pocket, name)).size > 1e6)!
  expect(readFileSync(path.join(pocket, long)).equals(readFileSync(fromDesk[0]!))).toBe(true)
  expect(readFileSync(path.join(music, 'Guitar Trainer', 'Idea (2).wav')).equals(readFileSync(fromPhone))).toBe(true)
  expect(readFileSync(path.join(music, 'Guitar Trainer', 'Idea.wav'), 'utf8')).toBe('other')

  // The computer can play what came from the phone.
  await computer.page.getByRole('button', { name: 'Licks' }).click()
  await computer.page.getByRole('button', { name: 'Idea' }).click()
  await expect(computer.page.getByRole('button', { name: 'Play (Space)' })).toBeVisible()
  await expect(computer.page.getByText('was not found on this device')).toBeHidden()

  // Deleting a song on the phone also removes its copy, but not a file of the user's own.
  const remove = async (place: string, title: string) => {
    await p.getByRole('button', { name: '☰ Menu' }).click()
    await p.getByRole('button', { name: place }).click()
    await p.getByRole('button', { name: title }).click()
    await p.getByRole('button', { name: 'Edit or delete' }).click()
    await p.getByRole('button', { name: 'Delete', exact: true }).click()
    await p.getByRole('button', { name: 'Really delete' }).click()
  }
  await remove('Songs', 'Long solo')
  await expect.poll(() => existsSync(path.join(pocket, long))).toBe(false)
  await remove('Licks', 'Idea')
  await expect(p.getByText('No licks here yet.')).toBeVisible()
  expect(existsSync(fromPhone)).toBe(true)
  expect(errors).toEqual([])
  await Promise.all([computer.app.close(), phone.app.close()])
})
