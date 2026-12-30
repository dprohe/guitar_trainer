import { describe, expect, it } from 'vitest'
import {
  checkSection, cleanFolder, cleanTags, formatTime, moveFolder, parseTime, parseWebLink, parseYouTube, siteOf, subfolders, visibleRows,
  type MediaItem, type MediaRow, type View,
} from '../../src/core/library/media'
import { DEFAULT_AUTO, PERCENT, TempoCoach } from '../../src/core/technique/coach'

describe('times', () => {
  it.each([['83', 83], ['1:23', 83], ['1:23.5', 83.5], ['1:02:03', 3723], ['', null], [' 0:05 ', 5]])('reads "%s"', (text, seconds) => {
    expect(parseTime(text)).toBe(seconds)
  })
  it.each(['abc', '1:', '1:2:3:4', '-5', '1,5'])('rejects "%s"', (text) => expect(() => parseTime(text)).toThrow('not a time'))
  it.each([[83, '1:23'], [83.52, '1:23.52'], [83.05, '1:23.05'], [83.5, '1:23.5'], [3723, '1:02:03'], [59.997, '1:00'], [0, '0:00']])('writes %d', (seconds, text) => {
    expect(formatTime(seconds)).toBe(text)
  })
  it('can round to tenths', () => {
    expect(formatTime(83.52, 1)).toBe('1:23.5')
    expect(formatTime(59.97, 1)).toBe('1:00')
  })
  it('needs a section to have some length', () => {
    expect(() => checkSection(10, 10.2)).toThrow()
    expect(() => checkSection(null, 5)).not.toThrow()
    expect(() => checkSection(10, null)).not.toThrow()
  })
})

describe('YouTube links', () => {
  const id = 'M7lc1UVf-VE'
  it.each([
    [id, null], [`https://www.youtube.com/watch?v=${id}`, null], [`youtube.com/watch?list=x&v=${id}&t=90s`, 90],
    [`https://youtu.be/${id}?si=abc&t=75`, 75], [`https://m.youtube.com/watch?v=${id}&t=1m30s`, 90],
    [`https://www.youtube.com/shorts/${id}`, null], [`https://www.youtube.com/embed/${id}?start=12`, 12],
    [`https://music.youtube.com/watch?v=${id}`, null], [` https://www.youtube.com/live/${id} `, null],
  ])('reads %s', (link, start) => expect(parseYouTube(link)).toEqual({ videoId: id, start }))
  it.each(['', 'hello', 'https://vimeo.com/123', 'https://www.youtube.com/@channel', `https://evil.com/watch?v=${id}`,
    'https://www.youtube.com/watch?v=short', `https://youtube.com.evil.com/watch?v=${id}`])('rejects %s', (link) => {
    expect(() => parseYouTube(link)).toThrow('not a YouTube link')
  })
})

describe('folders and tags', () => {
  it('tidies what was typed', () => {
    expect(cleanFolder(' Rock / /Blues/')).toBe('Rock/Blues')
    expect(cleanTags('Easy, easy , Slide,')).toEqual(['easy', 'slide'])
  })
  it('lists direct subfolders, including ones that only hold folders', () => {
    const paths = ['Rock/Seventies/Live', 'Rock', 'Rockabilly', 'Jazz', '']
    expect(subfolders(paths, '')).toEqual(['Jazz', 'Rock', 'Rockabilly'])
    expect(subfolders(paths, 'Rock')).toEqual(['Seventies'])
  })
  it('moves only what is inside', () => {
    expect(moveFolder('Rock/Live', 'Rock', 'Loud')).toBe('Loud/Live')
    expect(moveFolder('Rockabilly', 'Rock', 'Loud')).toBe('Rockabilly')
  })
})

describe('the list', () => {
  const row = (title: string, part: Partial<MediaItem>, lastPlayed: number | null = null): MediaRow => ({
    item: {
      id: title, kind: 'song', title, artist: '', genre: '', tags: [], folder: '', bpm: null,
      source: { type: 'youtube', videoId: 'M7lc1UVf-VE' }, start: null, end: null, createdAt: 0, updatedAt: 0, ...part,
    }, lastPlayed, speed: 100, score: null,
  })
  const rows = [
    row('Bravo', { folder: 'Rock', tags: ['easy'], bpm: 90 }, 200), row('Alpha', { folder: 'Rock/Live', artist: 'Zed' }),
    row('Charlie', { bpm: 120 }, 100), row('Delta', { bpm: 80 }),
  ]
  const base: View = { folder: '', search: '', tag: '', sort: 'title', descending: false }
  const titles = (view: Partial<View>) => visibleRows(rows, { ...base, ...view }).map((r) => r.item.title[0]).join('')
  it('shows one folder, or everything below it when searching', () => {
    expect(titles({})).toBe('CD')
    expect(titles({ folder: 'Rock' })).toBe('B')
    expect(titles({ search: 'zed' })).toBe('A')
    expect(titles({ search: 'rock' })).toBe('AB')
    expect(titles({ folder: 'Rock', tag: 'easy' })).toBe('B')
  })
  it('puts what was never played first, then longest ago', () => {
    expect(titles({ search: 'a', sort: 'lastPlayed' })).toBe('ADCB')
    expect(titles({ search: 'a', sort: 'lastPlayed', descending: true })).toBe('BCAD')
  })
  it('puts missing values last either way', () => {
    expect(titles({ search: 'a', sort: 'bpm' })).toBe('DBCA')
    expect(titles({ search: 'a', sort: 'bpm', descending: true })).toBe('CBDA')
  })
})

describe('speed in percent', () => {
  const rate = (coach: TempoCoach, score: number, times: number) => {
    for (let i = 0; i < times; i++) { coach.rate(score); coach.settle() }
    return coach.tempo
  }
  it('climbs to full speed and stops there', () => {
    expect(rate(new TempoCoach(93, DEFAULT_AUTO, [], PERCENT), 10, 40)).toBe(100)
  })
  it('leaves a speed above 100 that was set by hand alone', () => {
    const coach = new TempoCoach(100, DEFAULT_AUTO, [], PERCENT)
    coach.setTempo(110)
    expect(rate(coach, 10, 10)).toBe(110)
  })
  it('never slows below the minimum', () => {
    expect(rate(new TempoCoach(30, DEFAULT_AUTO, [], PERCENT), 1, 60)).toBe(25)
  })
})

describe('links to other pages', () => {
  it('are completed and checked', () => {
    expect(parseWebLink(' example.com/a ')).toBe('https://example.com/a')
    expect(parseWebLink('http://www.example.com/?q=1#x')).toBe('http://www.example.com/?q=1#x')
    expect(parseWebLink('  ')).toBeNull()
    for (const bad of ['javascript:alert(1)', 'file:///C:/x.exe', 'ms-settings:x', 'mailto:a@example.com', 'my lyrics', 'lyrics', 'https://']) {
      expect(() => parseWebLink(bad), bad).toThrow('not a link')
      expect(siteOf(bad), bad).toBeUndefined()
    }
  })
  it('are named after their site', () => {
    expect(siteOf('https://www.example.com/a')).toBe('example.com')
  })
})
