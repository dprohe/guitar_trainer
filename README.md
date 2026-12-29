# Guitar Trainer
A free practice app for guitar players, for Windows and Android.

**[Download](https://github.com/dprohe/guitar_trainer/releases)** · **[User's manual](https://dprohe.github.io/guitar_trainer/)** · [Changes](CHANGELOG.md)

- **Sessions:** practice plans by time or number of activities, chosen for you from what you have not done lately, what
  needs work and your goals, with a calendar and a history of what you did
- **Ear training:** intervals, chords, scales, chord progressions and single notes
- **Fretboard:** name a note, find a note, name a triad
- **Theory:** name chords and scales, fill in missing notes, write scales and chords, chords in a key,
  name and draw chord shapes (open and movable) by root, chord type and shape
- **Songs, Licks and Improv:** YouTube videos and your own audio files (MP3, M4A, FLAC, WAV, OGG)
  and tabs (Guitar Pro 3 to 8, MusicXML) at any speed, looped sections, folders, tags and setlists.
  Backing tracks with guitar, bass and drums, made from a chord progression
- **Technique:** scale shapes, chord changes, strumming, warm-ups, picking and hammer-on exercises and your own patterns, with self-rating,
  remembered tempos and automatic tempo changes, plus a metronome and a tuner
- **Guide:** explanations of intervals, chords, scales, progressions and chord shapes
- **Sync** between phone and computer over your own network, with song files if you like

Progress is tracked separately for each profile.

## Running it from the source
Needs [Node.js](https://nodejs.org) LTS.

```
npm install      # first time only
npm run app      # build and open the app
```

`npm run dev` serves the app to a browser and reloads on code changes. Progress saved in the
browser is separate from progress saved in the app.

## Checks
```
npm run typecheck
npm run lint
npm test            # unit tests
npm run build && npm run test:e2e   # full app and audio timing
```

## Layout
- `src/core` – music theory, question generation and statistics. No UI, audio or storage code.
- `src/audio` – instrument sounds and the note scheduler.
- `src/data` – saved profiles, answers and settings.
- `src/modules`, `src/ui` – screens.
- `electron` – the Windows and Mac app window, access to audio and tab files, and the connection for syncing.

## Mac

The Mac app is the same Electron app as on Windows. `npm run mac` builds it, but only on a Mac; GitHub does so for every push and
keeps the result for 7 days under **Artifacts** of the run. It works on Apple and Intel chips. It is not signed with an Apple
certificate, only sealed ("ad hoc"), which Apple chips insist on.

## Android

The phone app is the same web app, wrapped with Capacitor (`android/`). Building it needs JDK 21 and the
Android command-line tools in `../android-sdk`, next to this repository, or wherever `ANDROID_HOME` points.

- `npm run android:build` builds the app without installing it.
- `npm run android` builds it and installs it on a phone connected by USB with USB debugging turned on.
- `npm run android:release` builds the smaller version for publishing.

With `APP_ID_SUFFIX=.test` set, the app installs as a second copy that cannot touch real progress.

Audio and tab files that you choose on the phone are linked, not copied (`MediaFilesPlugin.java`). Those that came from the
computer are in the app's own storage, and are deleted once no song uses them. Android remembers access to
at most 512 linked files per app and forgets the oldest ones after that; the app then asks to find those again.

## Syncing

**Sync or back up** in the menu combines the progress on a phone and a computer over Wi-Fi, or through a file.
`src/core/sync/merge.ts` has the rules: results are added, of two versions of a setting, song or list the newer one stays, and
a deleted result, session or profile stays deleted. File locations, volume, sound and rating keys belong to each device and do not sync.

The computer listens on TCP port 41739 only while it shows a code. The code holds its address and the key that
encrypts everything sent (`code.ts`, `secret.ts`), and is good for one sync. Song files may follow in pieces, chosen on the phone (`songFiles.ts`).

Keyboard shortcuts are only shown on a touch screen once a connected keyboard has been used. Options fold away in
panels, which start closed on small screens; each device remembers which ones were left open.

## Recording

**Record** in Technique, Songs, Licks and Improv records the chosen input while something plays. What is recorded is the
input as it was one second ago (`src/audio/recorder.ts`), so the first note is there even if it comes right with Play.
The last three recordings of each song or exercise stay, plus those marked to keep. They are stored on the device they
were made on and are neither synced nor part of a backup file; save them as audio files to move them.

## Manual

The manual is a [Jupyter Book](https://jupyterbook.org) in `docs/`. `npm run manual` shows it while you edit, and
`npm run manual:screenshots` takes its pictures again from the real app. It is published whenever `main` changes.

## Releasing

1. Set the version in `package.json` (`npm version 0.2.0 --no-git-tag-version`), and describe it in `CHANGELOG.md`.
2. Run `npm run build && npm run test:e2e`. Its live timing test measures real time, so it does not run on GitHub.
3. Merge to `main`, then push a tag with the same version: `git tag v0.2.0 && git push origin v0.2.0`.
4. GitHub runs the checks and prepares a draft on the Releases page. Try the downloads, then publish it.

`npm run windows` builds the installer locally, in `release/`.

The Android app is signed with one permanent key, kept outside this repository in `../signing` and, for releases, in the
secrets `ANDROID_KEYSTORE_BASE64` and `ANDROID_KEYSTORE_PASSWORD`. Without that key, nobody can update an installed app:
people would have to remove it first, which also removes their progress. Keep a copy somewhere safe.

## License

[MIT](LICENSE). The libraries inside the app have their own licenses, shown in the app under **About**.
