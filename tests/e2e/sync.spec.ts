import 'fake-indexeddb/auto'
import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import net from 'node:net'
import { readCode } from '../../src/core/sync/code'
import { joinProfiles, mergeTables, unknownProfiles } from '../../src/core/sync/merge'
import { TrainerDb } from '../../src/data/db'
import { Repository } from '../../src/data/repository'
import { ComputerLink, MAX_GUESSES, type Post } from '../../src/data/sync'
import { launch } from './launch'

/** What SyncPlugin.java does on the phone */
const post = (address: string): Post => (bytes) => new Promise((resolve, reject) => {
  let answer = Buffer.alloc(0)
  const socket = net.connect(41739, address, () => {
    const length = Buffer.alloc(4)
    length.writeUInt32BE(bytes.length)
    socket.write(Buffer.concat([length, bytes]))
  })
  socket.on('error', reject).on('close', () => reject(new Error('Closed early'))).on('data', (part: Buffer) => {
    answer = Buffer.concat([answer, part])
    if (answer.length < 4 || answer.length < 4 + answer.readUInt32BE(0)) return
    resolve(new Uint8Array(answer.subarray(4)))
    socket.destroy()
  })
})

test('a phone and the computer combine their progress, and a file carries it too', async ({}, info) => {
  const phone = new Repository(new TrainerDb(crypto.randomUUID()))
  const { active } = await phone.loadProfiles()
  await phone.renameProfile(active.id, 'Phone me')
  for (let i = 0; i < 3000; i++) {
    await phone.addAttempt({
      profileId: active.id, module: 'ear', exercise: 'interval', itemId: 'P4', answerId: i % 4 ? 'P4' : 'P5',
      correct: i % 4 > 0, responseMs: 900, replays: 0, dimensions: { style: 'ascending' },
    })
  }
  await phone.savePreference(active.id, 'tempo/spider-1234', 97)

  const { app, page } = await launch(info.outputPath('data'))
  const openSync = async () => {
    await page.getByRole('button', { name: /▾$/ }).click()
    await page.getByRole('button', { name: 'Sync or back up' }).click()
  }
  await openSync()
  await page.screenshot({ path: info.outputPath('sync.png') })
  await page.getByRole('button', { name: 'Show a code' }).click()
  const { code, address } = readCode((await page.getByTestId('code').textContent())!)!
  expect(address).toBe('127.0.0.1')
  await page.screenshot({ path: info.outputPath('code.png') })

  const link = new ComputerLink(code, post(address))
  const wrong = new ComputerLink(code.slice(0, -1) + (code.endsWith('A') ? 'B' : 'A'), post(address))
  await expect(wrong.tables()).rejects.toThrow('did not accept')
  const theirs = await link.tables()
  let mine = await phone.allTables()
  const unknown = unknownProfiles(mine, theirs)
  mine = joinProfiles(mine, unknown.mine[0]!, unknown.theirs[0]!, Date.now())
  await link.send(mine)
  await phone.receive(mergeTables(theirs, mine))
  await expect(page.getByRole('status')).toHaveText('Done. This device received 3000 new results.')
  await expect(page.getByRole('button', { name: 'Phone me ▾' })).toBeVisible()
  await page.screenshot({ path: info.outputPath('done.png') })
  // The code only works once, and after a goodbye the computer no longer listens.
  await expect(link.tables()).rejects.toThrow('already used')
  await link.bye(0)
  await expect(page.getByRole('button', { name: 'Show a code' })).toBeVisible()
  await expect(link.tables()).rejects.toThrow()
  await page.getByRole('button', { name: 'Ear training' }).click()
  await page.getByRole('button', { name: 'Progress', exact: true }).click()
  await expect(page.getByTestId('overall')).toContainText('3000 answers, 75% correct')

  // Too many guesses end it.
  await openSync()
  await page.getByRole('button', { name: 'Show a code' }).click()
  await expect(page.getByTestId('code')).toBeVisible()
  for (let i = 0; i < MAX_GUESSES; i++) await wrong.tables().catch(() => undefined)
  await expect(page.getByRole('alert')).toContainText('Too many wrong codes')

  // Through a file, into a fresh copy of the app.
  const file = info.outputPath('backup.json')
  await app.evaluate(({ session }, to) => {
    session.defaultSession.on('will-download', (_event, item) => item.setSavePath(to))
  }, file)
  await page.getByRole('button', { name: 'Save to a file' }).click()
  await expect.poll(() => { try { return JSON.parse(readFileSync(file, 'utf8')).tables.attempts.length } catch { return 0 } }).toBe(3000)
  // Downloads are removed when the app under test closes.
  const saved = readFileSync(file)
  await app.close()

  const other = await launch(info.outputPath('other'))
  await other.page.getByRole('button', { name: /▾$/ }).click()
  await other.page.getByRole('button', { name: 'Sync or back up' }).click()
  const input = other.page.locator('input[type=file]')
  await input.setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('oops') })
  await expect(other.page.getByRole('alert')).toContainText('does not hold Guitar Trainer progress')
  await input.setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: saved })
  await expect(other.page.getByRole('heading', { name: 'Who is who?' })).toBeVisible()
  await other.page.screenshot({ path: info.outputPath('who.png') })
  await other.page.getByRole('button', { name: 'Continue' }).click()
  await expect(other.page.getByRole('status')).toHaveText('Done. This device received 3000 new results.')
  await other.page.getByRole('button', { name: /▾$/ }).click()
  await expect(other.page.getByLabel('Profile').locator('option')).toHaveCount(1)
  await other.app.close()
})
