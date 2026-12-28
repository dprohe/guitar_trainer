# guitar_trainer
An app to help with building guitar skills.

Ear training is the first module: intervals, chords, scales, chord progressions and single notes,
with progress tracked separately for each profile.

## Running it
Needs [Node.js](https://nodejs.org) LTS.

```
npm install      # first time only
npm run app      # build and open the Windows app
```

`npm run dev` serves the app to a browser and reloads on code changes. Progress saved in the
browser is separate from progress saved in the Windows app.

## Checks
```
npm run typecheck
npm run lint
npm test            # unit tests
npm run build && npm run test:e2e   # full app and audio timing
```

## Layout
- `src/core` – music theory, question generation and statistics. No UI, audio or storage code.
- `src/audio` – plucked-string sound and the note scheduler.
- `src/data` – saved profiles, answers and settings.
- `src/modules/ear`, `src/ui` – screens.
- `electron` – the Windows app window.
