import type { DrumKind } from '../events'

/** The first one that fits counts, so the more particular names come first. */
const NAMES: readonly (readonly [RegExp, DrumKind | null])[] = [
  [/cow.?bell|bell.?tree|jingle|sleigh|tambourin|triangle/, null],
  [/(side|cross).?stick|rim.?(click|knock)/, 'rim'],
  [/(hi|high).?hat.*(pedal|foot)|(pedal|foot).*(hi|high).?hat/, 'pedal'],
  [/open.*(hi|high).?hat|(hi|high).?hat.*open/, 'open'], [/(hi|high).?hat/, 'hat'],
  [/ride.*(bell|cup)|(bell|cup).*ride/, 'bell'], [/ride/, 'ride'], [/chin(a|ese)/, 'china'], [/splash/, 'splash'],
  [/crash.*(2|two|second|low|right)|(second|low|right).*crash/, 'crash2'], [/crash/, 'crash'],
  [/bass.?drum|kick/, 'kick'], [/snare/, 'snare'],
  [/low.*floor.*tom|floor.*tom.*(2|low)|tom.*4/, 'tom4'], [/floor.*tom|tom.*(3|floor)/, 'tom3'],
  [/(low|mid|medium).*tom|tom.*(2|low|mid|medium)/, 'tom2'], [/\btom/, 'tom1'],
]
const MIDI: Record<DrumKind, number> = {
  kick: 36, snare: 38, rim: 37, hat: 42, open: 46, pedal: 44, tom1: 48, tom2: 45, tom3: 43, tom4: 41,
  crash: 49, crash2: 57, china: 52, splash: 55, ride: 51, bell: 53,
}

/** The drum that a name in a music file stands for, such as "Closed Hi-Hat" */
export function drumNamed(name: string): DrumKind | null {
  const plain = name.toLowerCase()
  return NAMES.find(([pattern]) => pattern.test(plain))?.[1] ?? null
}

/**
 * MusicXML files may name their drums without telling how they sound. Adds the sound to those that have a known name.
 * Null if there is nothing to add.
 */
export function addDrumSounds(xml: string): string | null {
  let added = false
  const result = xml.replace(/<score-part\s[^>]*?\bid="([^"]*)"[^>]*>[\s\S]*?<\/score-part>/g, (part: string, id: string) => {
    const from = xml.indexOf(`<part id="${id}"`)
    if (from < 0 || !xml.slice(from, xml.indexOf('</part>', from)).includes('<unpitched')) return part
    let next = part
    for (const [, instrument, inside] of part.matchAll(/<score-instrument\s[^>]*?\bid="([^"]*)"[^>]*>([\s\S]*?)<\/score-instrument>/g)) {
      const texts = ['instrument-name', 'instrument-sound'].map((tag) => new RegExp(`<${tag}[^>]*>([^<]*)<`).exec(inside!)?.[1] ?? '')
      const drum = drumNamed(texts[0]!) ?? drumNamed(texts[1]!)
      if (!drum) continue
      // MusicXML counts from 1.
      const sound = `<midi-unpitched>${MIDI[drum] + 1}</midi-unpitched>`
      const found = [...next.matchAll(/<midi-instrument\s[^>]*?\bid="([^"]*)"[^>]*?(?:\/>|>[\s\S]*?<\/midi-instrument>)/g)].find((m) => m[1] === instrument)?.[0]
      if (found?.includes('<midi-unpitched')) continue
      added = true
      if (found?.endsWith('</midi-instrument>')) next = next.replace(found, () => found.replace('</midi-instrument>', `${sound}</midi-instrument>`))
      else {
        const whole = `<midi-instrument id="${instrument}"><midi-channel>10</midi-channel>${sound}</midi-instrument>`
        next = found ? next.replace(found, () => whole) : next.replace('</score-part>', () => `${whole}</score-part>`)
      }
    }
    return next
  })
  return added ? result : null
}
