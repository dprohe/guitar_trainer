---
title: Tests and checks
---

| Command | What it checks | Takes about |
|---|---|---|
| `npm run typecheck` | Types | seconds |
| `npm run lint` | Common mistakes, and that `src/core` stands alone | seconds |
| `npm test` | Unit tests | 15 seconds |
| `npm run build` and then `npm run test:e2e` | The real app, clicked through by [Playwright](https://playwright.dev) | 3 minutes |

:::{important}
The app tests open the app as it was last built. Run `npm run build` first, or you test the old version.
:::

To run only some of them:

```
npx vitest run fingerpicking
npx playwright test --project=app fingerpicking
npx playwright test --project=app -g "tuner"
```

## How the app tests work

- Each test starts the app with an empty folder (`tests/e2e/launch.ts`), so your own progress is never touched.
- Windows open and close by themselves meanwhile. Sound is muted, and a pretend guitar stands in for the microphone.
- After a failure, look in `test-results/`. `error-context.md` shows what was on the screen, and many tests save pictures there.
- **Live timing** runs alone at the end, because it measures real time. If another test fails, it is skipped.

If a test fails only now and then, look for something it does not wait for. For example, closing the app right after a score may be
faster than saving it. Waiting for the result on the screen is better than a fixed pause.

## On GitHub

`.github/workflows/ci.yml` runs on every push to `develop` and `main`, and for every pull request. It runs the lint, unit tests
and app tests, and builds the Windows installer, the Mac app, the Android app and this manual. The app tests run on Windows
and on a Mac with an Apple chip; an Intel Mac only installs the app and opens it. Live timing is left out, since shared machines
cannot keep time. The results are under [Actions](https://github.com/dprohe/guitar_trainer/actions).

A failed run keeps its `test-results` for 7 days, at the bottom of its page. The Windows installer is there after each run too, for
trying a version before it is released.
