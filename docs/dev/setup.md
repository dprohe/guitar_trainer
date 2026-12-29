---
title: Getting started
---

These pages are for working on the app itself. To use it, see [](../install.md).

The app is written in TypeScript with React. If you come from Python, `package.json` plays the role of `pyproject.toml`,
`npm install` that of `pip install`, and `node_modules/` that of a virtual environment.

## What you need

- [Git](https://git-scm.com) and [Node.js](https://nodejs.org) 26, the version that GitHub uses for the checks
- For the phone app only: JDK 21 and the Android command-line tools

```
git clone https://github.com/dprohe/guitar_trainer.git
cd guitar_trainer
npm install
```

(run-the-app)=
## Running it

| Command | What it does |
|---|---|
| `npm run app` | Builds the app and opens it in its own window |
| `npm run dev` | Serves it to a browser, and reloads whenever you save a file |

`npm run dev` is the quickest for work on screens. The browser keeps progress of its own, and cannot open song files or sync.

:::{warning}
`npm run app` uses the same saved progress as the installed app, and does not open while that one is running. To try something
without touching your progress, give it an empty folder:

`npm run build` and then `npx electron . --user-data-dir=C:\Temp\guitar-test`
:::

## Android

The Android tools are expected in `../android-sdk`, next to the repository, or wherever `ANDROID_HOME` points.

| Command | What it does |
|---|---|
| `npm run android:build` | Builds the app without installing it |
| `npm run android` | Builds it and installs it on a phone connected by USB, with USB debugging turned on |
| `npm run android:release` | Builds the smaller version for publishing |

With `APP_ID_SUFFIX=.test` set, it installs as a second app that cannot touch real progress. In PowerShell:
`$env:APP_ID_SUFFIX = '.test'; npm run android`

## Windows installer

`npm run windows` builds the installer in `release/`, and then opens the packaged app once to check that nothing is missing.

(mac-app)=
## Mac app

The Mac app is the same Electron app as on Windows. `npm run mac` builds it in `release/`, but only on a Mac. Without one, let GitHub
do it: every push to the `mac` branch, `develop` or `main` builds it. Open the run under
[Actions](https://github.com/dprohe/guitar_trainer/actions) and download **mac** under **Artifacts**. You have to be signed in, and it is
kept for 7 days.

One download works on Apple and Intel chips. It is not signed with an Apple certificate, only sealed ("ad hoc"), which Apple chips insist
on. That is why the Mac [refuses to open it at first](../install.md).
