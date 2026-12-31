---
title: Adding things
---

Where to start for the most common additions. The tests check many of these lists, and fail if something is missing.

## A chord, scale or progression

Add it to the list in `src/core/theory/chords.ts`, `scales.ts` or `progressions.ts`. The quizzes offer it from then on. Write
its explanation in `src/core/help/text.ts`; notes and sound are worked out from the formula. Chord shapes are in
`chordShapes.ts`.

## An exercise in Technique

- **A fixed exercise,** like the spiders: add it to a group in `src/core/technique/exercises.ts`. A new group gets its own
  section, with progress, and practice sessions can choose it.
- **A drum exercise:** add it to `src/core/technique/drumExercises.ts`, with a line for each drum, such as `HH: 'xxxxxxxx', SD: '..x...x.'`.
- **A piano exercise:** add it to `src/core/technique/pianoExercises.ts`, one line for each hand, such as `8: C4.1 D4.2 [E4.3 G4.5]`. `parseHand` explains
  the notation. The tests check that bars are full and that the fingers are in order.
- **A bass exercise:** add a line to `src/core/technique/bass.ts`, written as strings and frets, such as `E3T hE5 D5P .`.
- **A picking pattern or a strum:** add it to `PICKINGS` in `fingerpicking.ts`, or to `STRUMS_READY` in `strumming.ts`. Picking
  patterns also need an explanation in `text.ts`.
- **Something with choices of its own:** `fingerpicking.ts` and `PickPicker.tsx` are a good example to follow. It needs an id that
  holds all the choices, a function that reads the id back, a place in `library.ts`, and a section in `TechniqueScreen.tsx`.

## Where an exercise belongs

Everything that needs the instrument, or the voice, is in **Technique**. Ear training, Fretboard, Reading, Rhythm and Theory can be
done without it, for example in bed: they ask about sounds, the staff or the neck, and are answered on the screen. A quiz that is
answered by singing or playing is therefore part of Technique. `playedQuizzes` in `src/core/quiz/modules.ts` lists these.

## A quiz

An `ExerciseDefinition` (`src/core/quiz/types.ts`) describes a quiz: what can be asked, its settings, and `generate`, which makes one
question. Add it to `ear.ts`, `fretboard.ts` or `theory.ts`. The screens, statistics, focus on weak spots and practice sessions
work from that description.

## Before you commit

- Add a test. For anything in `src/core`, a unit test is usually enough.
- Describe it in this manual and under `## Unreleased` in `CHANGELOG.md`.
- If a screen changed, [take its picture again](manual.md#screenshots).
- Run [the checks](testing.md).
