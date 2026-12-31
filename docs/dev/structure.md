---
title: How the project is structured
---

There is one app, made of web pages. On Windows and Mac it runs inside [Electron](https://www.electronjs.org), and on Android
inside [Capacitor](https://capacitorjs.com). Only file access, syncing and the window itself are written for each system.

## Folders

| Folder | What is in it |
|---|---|
| `src/core` | Music theory, questions, patterns, statistics, session planning and the rules for syncing |
| `src/audio` | Instrument sounds, the note scheduler and the recorder |
| `src/data` | Saved profiles, answers, scores and settings |
| `src/modules` | The screens of each module |
| `src/ui` | The frame around them, and parts that several screens share |
| `electron` | The computer app: its window, access to song files, and the connection for syncing |
| `android` | The phone app; the parts written for it are `MediaFilesPlugin.java` and `SyncPlugin.java` |
| `tests/unit`, `tests/e2e` | [Tests](testing.md) |
| `docs` | [This manual](manual.md) |
| `scripts` | Helpers for building, and `icons.py`, which draws the app icon |
| `.github/workflows` | What GitHub does after a push or for a [release](releasing.md) |

**`src/core` knows nothing about screens, sound or storage.** It takes values and returns values, so it can be read and tested
by itself. `npm run lint` fails if something in there imports from the other folders.

## Following a pattern through the code

What happens when you practice a scale is typical of the rest:

1. `ScalePicker.tsx` collects your choices, and `scalePatternId` in `src/core/technique/scalePatterns.ts` turns them into an id.
2. `findPattern` in `library.ts` turns the id into a `Pattern`: a list of notes with a beat, string and fret.
3. `patternPass` adds the clicks and the count-in for one time through.
4. `AudioEngine` plays it, while `TabView.tsx` asks it for the current position to move the line.
5. Your score goes through `Repository`, filed under the id.

## Instruments

`src/core/instrument.ts` lists the instruments, and a `Neck` in `src/core/theory/fretboard.ts` holds the strings of each. Everything that
was saved before there was a choice is for guitar, and its ids have not changed. Results for bass are filed under ids that begin with
`bass`, such as `bass|scale|…` for a pattern and `bass:` plus the id of a song. Screens learn the instrument from `useInstrument`. Anything
that several instruments share has to use `pitchAt` with a neck, since `midiAt` is for guitar.

Drums have no neck: `hasStrings` tells them apart. Their patterns hold a `DrumPart` (`src/core/technique/drums.ts`) in place of notes, and
`engrave` decides how it is written. Where each drum goes on the staff is the user's choice, kept in a `DrumKey`, so drawing always asks
`placeOf`. `DrumJudge` compares strokes with a part. It only gets a drum and a time, so other kinds of input can use it too.

Patterns for piano hold a `PianoPart` (`src/core/technique/piano.ts`): spelled notes, each with a hand and a finger. `engraveHand` decides how a bar
is written, and `GrandStaff.tsx` draws it. Only `hasStrings` instruments have a neck. The others show notes on `src/ui/Keyboard.tsx` or not at all.

## Timing

The audio hardware keeps the time, not the screen. `src/audio/scheduler.ts` hands over every note about a second before it is
due, and works out each time from the start instead of from the note before. So a busy screen does not delay notes, and
small errors cannot add up. This is also why a new score or tempo only counts from the next repeat.

## Saved data

Progress is in IndexedDB, the database built into browsers. `src/data/db.ts` lists the tables, and everything else goes through
`src/data/repository.ts`. On Windows the files are in `%APPDATA%\guitar-trainer`, and on a Mac in
`~/Library/Application Support/guitar-trainer`.

- **Answers and scores are only ever added or deleted, not changed.** That makes combining two devices simple.
- **Ids must keep their meaning.** Scores, tempos and goals are filed under ids such as
  `pick|P i m a P i m a|4|2|even|1|C:maj:open`. If the same id meant different notes, old scores would be wrong.
- **Timing is saved as sums,** in the `timing` of a play (`src/core/technique/timingHistory.ts`), so that notes can be added up later in other ways. The
  names of the groups, such as `hand:L`, must never change meaning.
- **To add a table or change what is stored,** add a new `this.version(…)` in `db.ts` and leave the earlier ones as they are.
  Older versions of the app cannot open the database after that.

## Syncing

`src/core/sync/merge.ts` has the rules. Results are added, of two versions of a setting, song or list the newer one stays, and a
deleted result, session or profile stays deleted. File locations, volume, sound, rating keys and recordings belong to each
device and are not synced.

The computer listens on TCP port 41739 only while it shows a code. The code holds its address and the key that encrypts
everything sent (`code.ts`, `secret.ts`), and is good for one sync. Song files may follow in pieces, chosen on the phone
(`songFiles.ts`).

## Song files and recordings

Audio and tab files that you choose are linked, not copied. Files copied from the other device go into the Music folder on a
computer, and into the app's own storage on a phone, where they are deleted once no song uses them. Android remembers access to
at most 512 linked files per app and forgets the oldest ones after that; the app then asks to find those again.

A recording contains the input as it was one second ago (`src/audio/recorder.ts`), so the first note is there even if it comes
right with Play. The last three recordings of each song or pattern stay, plus those marked to keep.

## Small screens

`src/ui/device.ts` decides what counts as a small screen, together with the rules for phones in `styles.css`. Options fold away in
panels (`Panel.tsx`), which start closed there. Keyboard shortcuts are only shown on a touch screen once a keyboard was used.
