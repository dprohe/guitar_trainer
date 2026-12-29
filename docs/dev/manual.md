---
title: This manual
---

The manual is a [Jupyter Book](https://jupyterbook.org) in `docs/`, written in
[MyST Markdown](https://mystmd.org/guide). There is nothing to install: the commands below fetch Jupyter Book themselves.

| Command | What it does |
|---|---|
| `npm run manual` | Shows the manual in a browser and updates it as you write. The address is printed. |
| `npm run manual:build` | Builds it into `docs/_build/html`, and fails on mistakes such as broken links |
| `npm run manual:screenshots` | Builds the app and takes all pictures again |

## Pages

Each page is a Markdown file. A new one only appears once it is listed under `toc` in `docs/myst.yml`. To link to a page and use
its title, write `[](sync.md)`. To link to a section, put a label above its heading:

```
(tuner)=
## Tuner
```

and link to it with `[the tuner](#tuner)`.

(screenshots)=
## Screenshots

The pictures come from the real app, so they are never edited by hand. `docs/screenshots.ts` opens the app with an empty folder,
clicks its way to each screen and saves a picture in `docs/images/`. It uses the same tools as [the app tests](testing.md), with
its own settings in `docs/screenshots.config.ts`.

To take only some of them, choose by the names of the tests in that file:

```
npm run build
npx playwright test -c docs/screenshots.config.ts -g "technique|tuner"
```

To add one:

1. In `docs/screenshots.ts`, go to the screen in a fitting test and call `shoot(page, 'name')`. The last argument is the greatest height
   of the picture.
2. Run it, and look at the picture.
3. Show it on a page, with a description for people who cannot see it:

````
```{image} images/name.png
:alt: What can be seen in the picture
```
````

Pictures can differ a little each time, for instance in where a moving line is. Only commit those where something really changed.

## Publishing

`.github/workflows/manual.yml` publishes the manual to <https://dprohe.github.io/guitar_trainer/> whenever something in `docs/`
changes on `main`. Changes on `develop` are only checked, so the manual matches the released app. To publish without a change,
open **Actions > Publish manual** on GitHub and choose **Run workflow**.
