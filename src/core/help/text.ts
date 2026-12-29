/** The written part of each explanation. Notes, formulas and sounds are worked out in topics.ts. */
export interface HelpText {
  text: string
  /** Other names or symbols, for an example on C */
  also?: string
  /** Ids of the same kind that are easily confused with this one */
  compare?: readonly string[]
}

type Texts = Readonly<Record<string, HelpText>>

export const INTERVAL_TEXT: Texts = {
  m2: { text: 'The smallest step there is, tense and close, like the theme from Jaws.', also: 'half step, semitone', compare: ['M2', 'M7'] },
  M2: { text: 'The ordinary step between most neighboring scale notes, as in the first two different notes of Happy Birthday.', also: 'whole step, whole tone', compare: ['m2', 'm3'] },
  m3: { text: 'The interval that makes a chord minor. Smoke on the Water starts with it.', compare: ['M3', 'M2'] },
  M3: { text: 'The interval that makes a chord major. It sounds bright, as at the start of When the Saints Go Marching In.', compare: ['m3', 'P4'] },
  P4: { text: 'Open and strong, as at the start of Here Comes the Bride. Most neighboring guitar strings are tuned a perfect 4th apart.', compare: ['P5', 'M3', 'TT'] },
  TT: { text: 'Restless and unstable, exactly halfway to the octave. The Simpsons theme starts with it. It is also what gives a dominant 7 chord its pull.', also: 'diminished 5th (b5), augmented 4th (#4)', compare: ['P4', 'P5'] },
  P5: { text: 'Very stable and open: the sound of a power chord, and of the jump at the start of Twinkle Twinkle Little Star.', compare: ['P4', 'TT', 'P8'] },
  m6: { text: 'Wide and wistful. Turned upside down it becomes a major 3rd, so the two are easy to mix up.', also: 'augmented 5th (#5)', compare: ['M6', 'M3', 'P5'] },
  M6: { text: 'Wide and warm, as at the start of My Bonnie Lies over the Ocean. Turned upside down it becomes a minor 3rd.', compare: ['m6', 'm3', 'm7'] },
  m7: { text: 'Wide, with a mild tension. This is the 7th in dominant 7 and minor 7 chords, and it is written b7.', compare: ['M7', 'M6', 'M2'] },
  M7: { text: 'Wide and sharp, one half step short of the octave. This is the 7th in major 7 chords. The chorus of Take On Me starts with it.', compare: ['m7', 'P8', 'm2'] },
  P8: { text: 'The same note again, higher. The two blend so well that they can sound like one. Somewhere over the Rainbow starts with this jump.', also: '8ve', compare: ['P5', 'M7'] },
}

export const CHORD_TEXT: Texts = {
  maj: { text: 'The basic bright, settled chord. The major 3rd is what makes it major.', also: 'C, CM, Cmaj', compare: ['min', 'aug', 'sus4', '6'] },
  min: { text: 'Darker than major. Only one note differs: the 3rd is a half step lower.', also: 'Cm, Cmin, C-', compare: ['maj', 'dim', 'm7'] },
  dim: { text: 'A minor chord with the 5th lowered too. It is tense and wants to move on.', also: 'Cdim, C°', compare: ['min', 'm7b5', 'dim7'] },
  aug: { text: 'A major chord with a raised 5th. It sounds dreamlike and unfinished. Its notes are evenly spaced, so any of them can be the root.', also: 'Caug, C+', compare: ['maj', 'dim'] },
  sus2: { text: 'The 3rd is replaced by the 2nd, so the chord is neither major nor minor. It sounds open and airy.', also: 'Csus2', compare: ['sus4', 'add9', '5'] },
  sus4: { text: 'The 3rd is replaced by the 4th, so the chord is neither major nor minor. It often resolves to the major chord on the same root.', also: 'Csus4, Csus', compare: ['sus2', 'maj'] },
  5: { text: 'Only the root and 5th, usually with the root doubled an octave higher. Without a 3rd it is neither major nor minor, which is why it stays clear with distortion.', also: 'C5', compare: ['maj', 'min', 'sus2'] },
  6: { text: 'A major chord with the 6th added: sweet and a little old-fashioned. It has the same notes as the minor 7 chord on its 6th, so C6 and Am7 differ only in the bass.', also: 'C6, Cmaj6', compare: ['maj', 'maj7', 'm6'] },
  m6: { text: 'A minor chord with a major 6th added. It is bittersweet, and common in jazz.', also: 'Cm6, Cmin6', compare: ['min', 'm7', '6'] },
  7: { text: 'A major chord with a minor 7th. The mix of the two gives it a strong pull towards another chord, and makes it the basic sound of the blues. When a chord is just called “7”, this is the one.', also: 'C7, Cdom7', compare: ['maj7', 'm7', 'mMaj7'] },
  maj7: { text: 'A major chord with a major 7th. It is soft and relaxed, and does not pull anywhere. “Major” in the name is about the 7th: the chord below it is major anyway.', also: 'Cmaj7, CM7, CΔ7', compare: ['7', 'm7', 'mMaj7', '6'] },
  m7: { text: 'A minor chord with a minor 7th. It is mellow, and less dark than plain minor.', also: 'Cm7, Cmin7, C-7', compare: ['7', 'maj7', 'mMaj7', 'm7b5'] },
  mMaj7: { text: 'A minor chord with a major 7th. It is dark and unresolved, like the last chord of a spy film. “Minor” is the chord, “major” is the 7th.', also: 'CmMaj7, Cm(maj7), minor/major 7', compare: ['m7', 'maj7', '7'] },
  m7b5: { text: 'A diminished triad with a minor 7th, or a minor 7 chord with a lowered 5th. It is most often the second chord in a minor key, leading to the fifth.', also: 'Cm7b5, Cø, Cø7', compare: ['dim7', 'm7', 'dim'] },
  dim7: { text: 'A diminished triad with a 7th lowered twice, which sounds like a 6th. All its notes are three frets apart, so moving the shape up three frets gives the same notes.', also: 'Cdim7, C°7', compare: ['m7b5', 'dim'] },
  add9: { text: 'A major chord with the 9th added, which is the 2nd an octave higher. There is no 7th, and that is the difference from a 9 chord.', also: 'Cadd9', compare: ['maj', 'sus2', '9', 'maj9'] },
  9: { text: 'A dominant 7 chord with the 9th on top. It is fuller and smoother than a 7 chord, and a favorite in funk and blues.', also: 'C9', compare: ['7', 'maj9', 'add9', '13'] },
  maj9: { text: 'A major 7 chord with the 9th on top. It is lush and calm.', also: 'Cmaj9, CM9, CΔ9', compare: ['maj7', '9', 'add9'] },
  m9: { text: 'A minor 7 chord with the 9th on top. It is smooth, and common in soul and jazz.', also: 'Cm9, Cmin9', compare: ['m7', '9', 'maj9'] },
  '7#9': { text: 'A dominant 7 chord with a raised 9th. The #9 sounds like a minor 3rd, so major and minor rub against each other. It is known from Purple Haze.', also: 'C7#9', compare: ['7', '9'] },
  13: { text: 'A dominant 9 chord with the 13th on top, which is the 6th an octave higher. The 11th is left out, as guitarists usually do.', also: 'C13', compare: ['9', '7', '6'] },
}

export const SCALE_TEXT: Texts = {
  ionian: { text: 'The major scale, and the one all others are measured against. It is bright and settled. Play it over major and major 7 chords.', also: 'major scale, first mode', compare: ['lydian', 'mixolydian', 'aeolian'] },
  dorian: { text: 'Natural minor with a raised 6th, which makes it a little brighter. It is common in jazz, funk and rock, as in So What and Oye Como Va. Play it over minor 7 chords.', also: 'second mode of the major scale', compare: ['aeolian', 'melodicMinor', 'phrygian'] },
  phrygian: { text: 'Natural minor with a lowered 2nd. That note right above the root gives it a dark, Spanish or metal sound.', also: 'third mode of the major scale', compare: ['aeolian', 'phrygianDominant', 'locrian'] },
  lydian: { text: 'The major scale with a raised 4th. It sounds bright and floating. Play it over major 7 chords.', also: 'fourth mode of the major scale', compare: ['ionian', 'mixolydian'] },
  mixolydian: { text: 'The major scale with a lowered 7th. It is the natural choice over dominant 7 chords, and common in blues, rock and folk.', also: 'fifth mode of the major scale', compare: ['ionian', 'dorian', 'phrygianDominant'] },
  aeolian: { text: 'The ordinary minor scale. It has the same notes as the major scale three frets higher, so A minor and C major share all their notes.', also: 'natural minor, sixth mode of the major scale', compare: ['harmonicMinor', 'melodicMinor', 'dorian'] },
  locrian: { text: 'The darkest mode, with a lowered 2nd and 5th. It never feels at rest. It is mostly used over half-diminished chords.', also: 'seventh mode of the major scale', compare: ['phrygian', 'aeolian'] },
  harmonicMinor: { text: 'Natural minor with a raised 7th. The wide gap between b6 and 7 gives it a dramatic, classical sound. It exists so that the fifth chord in a minor key can be a dominant 7.', compare: ['aeolian', 'melodicMinor', 'phrygianDominant'] },
  melodicMinor: { text: 'The major scale with a lowered 3rd. In classical music it is only used going up, and natural minor going down. This app uses the same notes both ways, as in jazz.', also: 'jazz minor', compare: ['harmonicMinor', 'aeolian', 'dorian'] },
  majorPentatonic: { text: 'The major scale without its 4th and 7th, the two notes most likely to clash. It is sweet and easy to use, and common in country and rock.', compare: ['minorPentatonic', 'ionian'] },
  minorPentatonic: { text: 'Five notes that fit almost anywhere: the usual first scale for rock and blues solos. It is natural minor without the 2nd and b6.', compare: ['blues', 'majorPentatonic', 'aeolian'] },
  blues: { text: 'The minor pentatonic with one extra note, the b5 or “blue note”. It sounds best in passing, or bent.', compare: ['minorPentatonic', 'dorian'] },
  phrygianDominant: { text: 'Phrygian with a major 3rd. It is the harmonic minor scale started from its fifth note, with a Spanish or Middle Eastern sound. Play it over a dominant 7 chord that leads to a minor chord.', compare: ['phrygian', 'mixolydian', 'harmonicMinor'] },
  wholeTone: { text: 'Six notes, all a whole step apart, so no note feels like home. It is the sound of dream scenes in films. It fits augmented chords.', compare: ['lydian', 'diminished'] },
  diminished: { text: 'Eight notes that alternate whole and half steps, starting with a whole step. It fits diminished 7 chords. Started with a half step instead, it is used over dominant 7 chords.', also: 'octatonic', compare: ['wholeTone', 'locrian'] },
  chromatic: { text: 'All twelve notes, one fret at a time. It is used for passing notes and for finger exercises, not as a key.' },
}

export const PROGRESSION_TEXT: Texts = {
  'I -> IV': { text: 'From home to the fourth chord: a gentle step away.', compare: ['I -> V', 'I -> vi'] },
  'I -> V': { text: 'From home to the fifth chord, which wants to come back.', compare: ['I -> IV', 'I -> vi'] },
  'I -> vi': { text: 'From the major chord to its relative minor. Two of the three notes stay the same, so the change is soft.', compare: ['I -> IV', 'I -> V'] },
  'I -> IV -> V -> I': { text: 'The three main chords of a major key: leave, build tension, come home. Countless folk, country and rock songs use nothing else.', compare: ['I7 -> IV7 -> V7 -> I7', 'i -> iv -> v -> i'] },
  'I -> V -> vi -> IV': { text: 'Probably the best known loop in pop, as in Let It Be.', compare: ['I -> vi -> IV -> V'] },
  'I -> vi -> IV -> V': { text: 'The 1950s or doo-wop progression, as in Stand by Me.', compare: ['I -> V -> vi -> IV'] },
  'ii7 -> V7 -> Imaj7': { text: 'The “two five one”, the backbone of jazz. The tension builds in two steps and then resolves.', compare: ['iiø7 -> V7 -> i7'] },
  'i -> iv': { text: 'The minor version of I to IV, dark and calm.', compare: ['i -> IV', 'i -> V7'] },
  'i -> V7': { text: 'The fifth chord is major with a 7th here, not minor. That gives a strong pull back home.', compare: ['i -> iv', 'I -> V'] },
  'i -> iv -> v -> i': { text: 'The three main chords of natural minor. With a minor v, coming home sounds softer than with V7.', compare: ['I -> IV -> V -> I', 'i -> iv'] },
  'i -> bVI -> bIII -> bVII': { text: 'A dramatic minor loop, often heard in rock and pop. It has the same chords as I, V, vi, IV in the relative major, started from the vi.', compare: ['i -> bVII -> bVI -> V7', 'I -> V -> vi -> IV'] },
  'i -> bVII -> bVI -> V7': { text: 'The Andalusian cadence: a bass line that walks down to the V. It is known from flamenco and Hit the Road Jack.', compare: ['i -> bVI -> bIII -> bVII'] },
  'iiø7 -> V7 -> i7': { text: 'The “two five one” in a minor key. The first chord is half-diminished.', compare: ['ii7 -> V7 -> Imaj7'] },
  'i -> IV': { text: 'A minor chord followed by a major fourth chord. That major chord is the sign of the Dorian mode.', compare: ['i -> iv'] },
  'I -> bVII -> IV -> I': { text: 'The sound of the Mixolydian mode, and a classic rock move. The bVII takes the place of the V.', compare: ['I -> IV -> V -> I'] },
  'I -> II': { text: 'Two major chords a whole step apart. The second one contains the raised 4th of the Lydian mode.', compare: ['i -> bII', 'I -> IV'] },
  'i -> bII': { text: 'A minor chord and the major chord one fret above it. This is the sound of the Phrygian mode.', compare: ['I -> II'] },
  'I7 -> IV7 -> V7 -> I7': { text: 'The chords of a blues. All of them are dominant 7 chords, even the one that is home.', compare: ['I -> IV -> V -> I'] },
  'I -> bIII -> IV': { text: 'Major chords, or power chords, that follow the minor pentatonic scale. Many rock riffs are built this way.', compare: ['I -> III -> IV -> iv'] },
  'I -> III -> IV -> iv': { text: 'It ends by turning the IV from major to minor, which sounds suddenly sad. It is known from Creep.', compare: ['I -> bIII -> IV'] },
}

export const SHAPE_TEXT: Texts = {
  open: { text: 'Chords near the nut that use open strings. They ring out, but cannot be moved up the neck as they are.' },
  E: { text: 'Fingered like an open E chord, with a finger laid across the strings in place of the nut. The root is on the low E string. This is the usual barre chord for F and G.' },
  A: { text: 'Fingered like an open A chord, with a barre in place of the nut. The root is on the A string. This is the usual barre chord for B and C.' },
  D: { text: 'Fingered like an open D chord, higher up the neck. The root is on the D string and only the four thinnest strings are played.' },
  C: { text: 'Fingered like an open C chord, higher up the neck. The root is on the A string, under the hand’s highest finger, and the rest of the chord lies below it.' },
  G: { text: 'Fingered like an open G chord, higher up the neck. The root is on the low E string. The full shape is a big stretch, so most players use only part of it.' },
}

export const FINGERING_TEXT: Texts = {
  caged: { text: 'Five shapes that together cover the whole neck, each built around an open chord shape: C, A, G, E or D. Your hand stays in one place, and you always know which chord you are near.', compare: ['3nps', '7pos'] },
  '3nps': { text: 'Every string gets exactly three notes. The even pattern is good for speed and for hammer-ons and pull-offs, but it needs wider stretches, and the hand moves up as you cross the strings.', also: '3NPS', compare: ['caged', '7pos'] },
  '7pos': { text: 'One hand position for each of the seven notes of the scale. Your hand stays in place, as in CAGED, but there are more positions that overlap.', compare: ['caged', '3nps'] },
}

export const PICKING_TEXT: Texts = {
  thumb: { text: 'Only the thumb, on every beat, going back and forth between two bass strings. This is the engine of Travis picking, so it should run by itself before the fingers join in.', compare: ['travis-simple'] },
  up: { text: 'Thumb, index, middle, ring: the strings one after another, from thick to thin. The best place to start, because every finger simply stays on its own string.', also: 'p-i-m-a', compare: ['down', 'rolling'] },
  down: { text: 'The thumb plays the bass, and then the fingers come back from the thinnest string. The ring finger is the weakest, so listen that it is as loud as the others.', also: 'p-a-m-i', compare: ['up', 'rolling'] },
  'six-eight': { text: 'Up and back down in groups of six, counted as two slow beats. Common in ballads and slow blues.', also: 'p-i-m-a-m-i', compare: ['up', 'rolling'] },
  rolling: { text: 'The index finger plays every second note, while the middle and ring fingers take turns above it. It fills a whole bar with only one bass note.', also: 'p-i-m-i-a-i-m-i', compare: ['up', 'six-eight'] },
  pluck: { text: 'The bass on beats 1 and 3, and three fingers pulling the thin strings together on 2 and 4. Pull towards the palm, not away from the guitar, so that the strings do not snap.', compare: ['waltz'] },
  waltz: { text: 'One bass note, then two plucks: the oom-pah-pah of a waltz, in three beats.', compare: ['pluck'] },
  'travis-simple': { text: 'The thumb keeps going on every beat, and the middle and index fingers add one note each in between. Slow down until the thumb no longer stumbles when a finger plays.', compare: ['thumb', 'travis-in', 'travis-pinch'] },
  'travis-in': { text: 'Thumb and fingers take turns without a gap. Of the two strings that the fingers play, the inner one comes first.', compare: ['travis-out', 'travis-pinch'] },
  'travis-out': { text: 'Thumb and fingers take turns without a gap. Of the two strings that the fingers play, the outer one comes first.', compare: ['travis-in', 'travis-pinch'] },
  'travis-pinch': { text: 'The best-known form of Travis picking, named after Merle Travis. The first beat is a pinch: the thumb and the middle finger play together. From then on, thumb and fingers take turns.', compare: ['travis-simple', 'travis-out'] },
}
