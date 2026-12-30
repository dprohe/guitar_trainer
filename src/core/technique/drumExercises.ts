import { drumPattern, type Lanes, type Segment } from './drums'
import type { ExerciseGroup } from './exercises'

const times = (count: number, text: string) => Array(count).fill(text).join(' ')
/** Sticks on the snare, repeated until the bar is full */
const rudiment = (id: string, name: string, perBeat: number, snare: string, hands: string, count: number, about: string, tempo = 60) =>
  drumPattern(id, name, [[perBeat, { SD: times(count, snare), hands: times(count, hands) }]], { tempo, about })
const eighths = 'xxxxxxxx'
const rock = (id: string, name: string, kick: string, extra: Lanes = {}, about = '') =>
  drumPattern(id, name, [[2, { HH: eighths, SD: '..x...x.', BD: kick, ...extra }]], { about })
const ACCENTS = ['X...', '.X..', '..X.', '...X']
const time: Lanes = { HH: 'x.x.x.x.x.x.x.x.', SD: '....x.......x...', BD: 'x.......x.......' }
/** A bar of time and then a bar that ends in the fill */
const fill = (id: string, name: string, segments: readonly Segment[], about: string) => drumPattern(id, name, [
  [4, { ...time, CR: 'x...............', HH: '..x.x.x.x.x.x.x.' }], ...segments,
], { about, tempo: 70 })
const half: Segment = [4, { HH: 'x.x.x.x.', SD: '....x...', BD: 'x.......' }]

/** The ids never change, since scores are filed under them. So do the titles, which saved sessions refer to. */
export const DRUM_EXERCISES: readonly ExerciseGroup[] = [
  {
    title: 'Rudiments',
    patterns: [
      rudiment('single', 'Single stroke roll', 4, 'xxxx', 'RLRL', 4, 'Both hands from the same height, so that you cannot hear which one plays.', 70),
      rudiment('double', 'Double stroke roll', 4, 'xxxx', 'RRLL', 4, 'Make the second note of each pair as loud as the first. Let the stick bounce, and help it with the fingers.'),
      rudiment('paradiddle', 'Single paradiddle', 4, 'Xxxx Xxxx', 'RLRR LRLL', 2, 'The accent changes hands every beat. Keep the other notes low.'),
      rudiment('paradiddle-inverted', 'Inverted paradiddle', 4, 'Xxxx Xxxx', 'RLLR LRRL', 2, 'The double is in the middle, which makes this one easy to play fast.'),
      rudiment('paradiddle-double', 'Double paradiddle', 3, 'Xxx xxx Xxx xxx', 'RLR LRR LRL RLL', 1, 'Two more single strokes than a paradiddle, so it fits triplets.'),
      rudiment('paradiddle-triple', 'Triple paradiddle', 4, 'Xxxx xxxx Xxxx xxxx', 'RLRL RLRR LRLR LRLL', 1, 'The accent changes hands every two beats.'),
      rudiment('paradiddlediddle', 'Paradiddle-diddle', 3, 'Xxx xxx', 'RLR RLL', 2, 'Always starts with the same hand, so practice it from the left as well. Good for moving around the kit.'),
      rudiment('roll-5', 'Five stroke roll', 8, 'xxxxX... xxxxX...', 'RRLLR... LLRRL...', 2, 'Two doubles and an accent. The doubles lead into the accent without a gap.', 50),
      rudiment('roll-7', 'Seven stroke roll', 8, 'xxxxxxX.', 'RRLLRRL.', 4, 'Three doubles and an accent. It always starts with the same hand.', 45),
      rudiment('roll-9', 'Nine stroke roll', 8, 'xxxxxxxx X....... xxxxxxxx X.......', 'RRLLRRLL R....... LLRRLLRR L.......', 1, 'Four doubles and an accent on the next beat.', 50),
      rudiment('flam', 'Flams', 1, 'ff', 'RL', 2, 'The small note is played by the other hand from just above the drum, right before the main note.'),
      rudiment('flam-accent', 'Flam accent', 3, 'Fxx Fxx', 'RLR LRL', 2, 'A flam on every beat, with the hands taking turns.'),
      rudiment('flam-tap', 'Flam tap', 4, 'FxFx', 'RRLL', 4, 'Doubles with a flam on the first of each pair.', 50),
      rudiment('flam-paradiddle', 'Flam paradiddle', 4, 'Fxxx Fxxx', 'RLRR LRLL', 2, 'A paradiddle with a flam on each accent.', 50),
      rudiment('drag', 'Drags', 2, 'dx dx', 'RL RL', 2, 'Two small notes, bounced by the other hand, lead into the main one.', 50),
      rudiment('drag-tap', 'Single drag tap', 2, 'dX dX', 'RL LR', 2, 'The drag is soft and the tap after it is loud.', 50),
    ],
  },
  {
    title: 'Hands and timing',
    patterns: [
      drumPattern('pyramid', 'From quarter notes to sixteenths and back', [
        [1, { SD: 'xxxx', hands: 'RLRL' }], [2, { SD: eighths, hands: times(4, 'RL') }], [3, { SD: times(4, 'xxx'), hands: times(2, 'RLRLRL') }],
        [4, { SD: times(4, 'xxxx'), hands: times(8, 'RL') }], [3, { SD: times(4, 'xxx'), hands: times(2, 'RLRLRL') }], [2, { SD: eighths, hands: times(4, 'RL') }],
      ], { about: 'The beat stays the same while the notes get faster. Changing into and out of triplets is the hard part.', tempo: 60 }),
      drumPattern('accent-16', 'Accents through sixteenth notes', ACCENTS.map((a): Segment =>
        [4, { SD: times(4, a.replaceAll('.', 'x')), hands: times(8, 'RL') }]), { about: 'Loud notes high, soft notes low. Two heights, and nothing in between.' }),
      drumPattern('accent-8t', 'Accents through triplets', ['Xxx', 'xXx', 'xxX'].map((a): Segment =>
        [3, { SD: times(4, a), hands: times(2, 'RLRLRL') }]), { about: 'The accents change hands, because three notes fit in each beat.' }),
      drumPattern('eight-each', 'Eight on each hand', [[2, { SD: eighths, hands: 'RRRRRRRR' }], [2, { SD: eighths, hands: 'LLLLLLLL' }]],
        { about: 'A relaxed bounce. Listen for whether the left hand sounds like the right.', tempo: 80 }),
      drumPattern('offbeats', 'On the beat and between', [[2, { SD: 'x.x.x.x.', hands: 'R.R.R.R.' }], [2, { SD: '.x.x.x.x', hands: '.L.L.L.L' }]],
        { about: 'Keep the metronome on the beat while you play between the clicks.' }),
    ],
  },
  {
    title: 'Rock and pop',
    patterns: [
      rock('rock-1', 'Basic rock beat', 'x...x...', {}, 'Bass drum on 1 and 3, snare on 2 and 4. Everything else grows out of this.'),
      rock('rock-2', 'Bass drum on 1, 3 and the & of 3', 'x...xx..'),
      rock('rock-3', 'Bass drum on 1, the & of 2 and 3', 'x..xx...'),
      rock('rock-4', 'Bass drum pushing into 3', 'x..x....', {}, 'There is no bass drum on 3, so do not rush to fill the gap.'),
      rock('rock-5', 'Bass drum pushing into 1', 'x...x..x'),
      rock('rock-four', 'Four on the floor', 'x.x.x.x.'),
      rock('rock-open', 'Open hi-hat before the 1', 'x...xx..', { HH: 'xxxxxxxo' }, 'Close the hi-hat with your foot exactly on 1.'),
      rock('disco', 'Disco', 'x.x.x.x.', { HH: 'xoxoxoxo' }, 'The hi-hat opens between the beats and closes on them.'),
      drumPattern('half-time', 'Half-time', [[2, { HH: eighths, SD: '....x...', BD: 'x..x....' }]], { about: 'The snare is only on 3, which makes the same tempo feel half as fast.' }),
      drumPattern('sixteenth-hat', 'Sixteenth notes with both hands', [[4, {
        HH: 'xxxx.xxxxxxx.xxx', SD: '....x.......x...', BD: 'x.......x.x.....', hands: times(8, 'RL') }]],
      { about: 'The right hand leaves the hi-hat to play the snare on 2 and 4.' }),
      drumPattern('ride-pedal', 'Ride with the hi-hat foot', [[2, { RD: eighths, SD: '..x...x.', BD: 'x...xx..', PH: '..x...x.' }]],
        { about: 'The left foot closes the hi-hat together with the snare.' }),
      drumPattern('crash-four', 'Four bars with a crash', [
        [2, { CR: 'x.......', HH: '.xxxxxxx', SD: '..x...x.', BD: 'x...xx..' }], ...Array<Segment>(3).fill([2, { HH: eighths, SD: '..x...x.', BD: 'x...xx..' }]),
      ], { about: 'Count the bars, and hit the crash only on the first beat of every fourth one.' }),
    ],
  },
  {
    title: 'Funk and ghost notes',
    patterns: [
      drumPattern('ghost-1', 'First ghost notes', [[4, { HH: times(8, 'x.'), SD: '....X..g.g..X...', BD: 'x.......x.......' }]],
        { about: 'Ghost notes are barely louder than the stick falling by itself. The backbeat stays loud.', tempo: 60 }),
      drumPattern('ghost-2', 'Ghost notes around the backbeat', [[4, { HH: times(8, 'x.'), SD: '...gX..g.g.gX..g', BD: 'x.....x...x.....' }]], { tempo: 60 }),
      drumPattern('funk-1', 'Sixteenth-note bass drum', [[4, { HH: times(8, 'x.'), SD: '....x.......x...', BD: 'x..x..x...x..x..' }]],
        { about: 'The bass drum falls between the hi-hat notes. Keep the hand steady while the foot moves.', tempo: 65 }),
      drumPattern('funk-2', 'Late backbeat', [[4, { HH: times(8, 'x.'), SD: '....X..g.g....X.', BD: 'x.x.......x.....' }]], { about: 'The second backbeat comes on the & of 4 instead of on 4.', tempo: 65 }),
      drumPattern('linear', 'Linear groove', [[4, { HH: 'x.xx.x.xx.xx.x..', SD: '....X.g.....X.g.', BD: '.x.......x.....x' }]],
        { about: 'No two drums ever sound together, so every gap in the timing can be heard.', tempo: 55 }),
    ],
  },
  {
    title: 'Shuffle and swing',
    patterns: [
      drumPattern('blues-slow', 'Slow blues in triplets', [[3, { HH: times(4, 'xxx'), SD: '...x.....x..', BD: 'x....xx.....' }]], { tempo: 55 }),
      drumPattern('shuffle', 'Shuffle', [[3, { HH: times(4, 'x.x'), SD: '...x.....x..', BD: 'x.....x.....' }]], { about: 'Long, short, long, short: the middle note of each triplet is left out.', tempo: 80 }),
      drumPattern('shuffle-half', 'Half-time shuffle', [[3, { HH: times(4, 'x.x'), SD: '.g..g.Xg..g.', BD: 'x....x......' }]],
        { about: 'Ghost notes fill the middle of the triplets, and the backbeat is on 3.', tempo: 60 }),
      drumPattern('swing', 'Jazz ride', [[3, { RD: 'x..x.xx..x.x', PH: '...x.....x..' }]], { about: 'The hi-hat foot on 2 and 4 carries the time. Let the ride ring.', tempo: 90 }),
      drumPattern('swing-comp', 'Jazz ride with the snare', [[3, { RD: times(2, 'x..x.xx..x.x'), PH: times(2, '...x.....x..'), SD: '.....x........x.........' }]],
        { about: 'The snare talks quietly under the ride, which must not change.', tempo: 80 }),
    ],
  },
  {
    title: 'Latin and other styles',
    patterns: [
      drumPattern('bossa', 'Bossa nova', [[2, { HH: times(2, eighths), SD: 'r..r..r...r..r..', BD: times(2, 'x..xx..x') }]], { about: 'The cross-stick plays a pattern of two bars over a steady foot.', tempo: 110 }),
      drumPattern('samba', 'Samba feet with a steady ride', [[4, { RD: times(4, 'x.xx'), BD: times(4, 'x..x'), PH: times(4, '..x.') }]], { about: 'Heel and toe on the bass drum, light on the beat and stronger just before it.', tempo: 70 }),
      drumPattern('one-drop', 'Reggae one drop', [[3, { HH: times(4, 'x.x'), SD: '......r.....', BD: '......x.....' }]], { about: 'Nothing on 1. The weight is on 3.', tempo: 75 }),
      drumPattern('train', 'Country train beat', [[4, { SD: times(4, 'ggXg'), BD: times(4, 'x...'), PH: times(4, '..x.'), hands: times(8, 'RL') }]], { about: 'Soft sixteenth notes with an accent between the beats.', tempo: 85 }),
      drumPattern('waltz', 'Waltz', [[2, { HH: 'xxxxxx', SD: '..x.x.', BD: 'x.....' }]], { beatsPerBar: 3, tempo: 100 }),
      drumPattern('six-eight', '6/8 ballad', [[3, { HH: 'xxxxxx', SD: '...x..', BD: 'x....x' }]], { beatsPerBar: 2, compound: true, about: 'Two slow beats of three notes each.', tempo: 50 }),
      drumPattern('five-four', 'Groove in 5/4', [[2, { HH: 'xxxxxxxxxx', SD: '..x...x...', BD: 'x..xx...x.' }]], { beatsPerBar: 5, about: 'Count 1 to 5, or feel it as three beats and two.', tempo: 90 }),
    ],
  },
  {
    title: 'Independence',
    patterns: [
      drumPattern('kick-16', 'Bass drum through the sixteenths', ['x...', '.x..', '..x.', '...x'].map((k): Segment =>
        [4, { HH: times(8, 'x.'), SD: '....x.......x...', BD: times(4, k) }]), { about: 'One bar for each place. The hands must not notice what the foot does.', tempo: 60 }),
      drumPattern('snare-8', 'Snare against steady feet', [
        [2, { RD: eighths, SD: 'x.x.x.x.', BD: 'x...x...', PH: '..x...x.' }], [2, { RD: eighths, SD: '.x.x.x.x', BD: 'x...x...', PH: '..x...x.' }],
      ], { tempo: 70 }),
      drumPattern('swing-kick', 'Bass drum under the ride', [
        [3, { RD: 'x..x.xx..x.x', PH: '...x.....x..', BD: 'x..x..x..x..' }], [3, { RD: 'x..x.xx..x.x', PH: '...x.....x..', BD: '..x..x..x..x' }],
      ], { about: 'First on the beat, then on the last note of each triplet.', tempo: 70 }),
      drumPattern('hands-feet', 'Hands, then feet', [[4, { SD: times(4, 'xx..'), BD: times(4, '..xx'), hands: times(4, 'RL..') }]],
        { about: 'Four even notes: two with the hands and two with the foot.', tempo: 60 }),
      drumPattern('three-over-two', 'Three against two', [[6, { SD: times(4, 'x.x.x.'), PH: times(4, 'x..x..') }]], { about: 'Triplets in the hands and eighth notes in the foot. They meet on every beat.', tempo: 50 }),
    ],
  },
  {
    title: 'Fills',
    patterns: [
      fill('fill-around', 'Around the kit', [[4, { SD: 'xxxx............', T1: '....xxxx........', T2: '........xxxx....', FT: '............xxxx', hands: times(8, 'RL') }]], 'Four on each drum. Move while the last note is still falling, so that the first one is not late.'),
      fill('fill-half', 'Half a bar', [half, [4, { SD: 'xxxx....', T1: '....xx..', FT: '......xx', hands: times(4, 'RL') }]], 'The time goes on until beat 3.'),
      fill('fill-one', 'One beat', [[4, { HH: 'x.x.x.x.x.x.', SD: '....x.......', BD: 'x.......x...' }], [4, { SD: 'xx..', T1: '..x.', FT: '...x', hands: 'RLRL' }]], 'Short fills are the ones you need most.'),
      fill('fill-triplets', 'Triplets', [half, [3, { SD: 'xxx...', T1: '...x..', T2: '....x.', FT: '.....x', hands: 'RLRLRL' }]], 'From sixteenth notes into triplets without speeding up.'),
      fill('fill-accents', 'Accents on the toms', [[4, { SD: '.xx.xx.x.xx.xx.x', T1: 'X..X............', T2: '......X.X.......', FT: '...........X..X.', hands: times(8, 'RL') }]], 'A steady stream of sixteenth notes in which only the accents leave the snare.'),
      fill('fill-kick', 'Hands and bass drum', [half, [6, { SD: 'x.....x.....', FT: '.x.....x....', BD: '..xx....xx..', T1: '....x.....x.', T2: '.....x.....x', hands: 'RL..RLRL..RL' }]], 'Right, left, foot, foot: the pattern under many loud rock fills.'),
      fill('fill-flams', 'Flams to finish', [half, [2, { SD: 'f.f.', T1: '.f..', FT: '...f', hands: 'RLRL' }]], 'Loud and simple. Do not let the flams get wider as you tire.'),
    ],
  },
]
