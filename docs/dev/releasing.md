---
title: Making a release
---

Work happens on `develop`. `main` is what was last released. A tag such as `v0.3.0` makes GitHub build the downloads and prepare a
draft, which nobody else sees until you publish it.

## 1. Prepare

On `develop`, with everything committed:

1. Choose the version: the last number goes up for fixes and small changes, the middle one for new features. Set it with
   `npm version 0.3.0 --no-git-tag-version`. Android does not install a lower version over a higher one.
2. In `CHANGELOG.md`, change `## Unreleased` to `## 0.3.0`. This section becomes the text of the release, so copy the paragraphs about
   downloading from the one before.
3. In `docs/install.md`, update the file name in the `Get-FileHash` example.
4. Take the [screenshots](manual.md#screenshots) again if screens changed.
5. Run `npm run build` and `npm run test:e2e`. This is the only time that live timing is checked.
6. Commit and push:

```
git add -A
git commit -m "Prepare release 0.3.0"
git push origin develop
```

Wait until the [checks](https://github.com/dprohe/guitar_trainer/actions) have passed.

## 2. Tag

```
git switch main
git pull
git merge --ff-only develop
git push origin main
git tag -a v0.3.0 -m "Guitar Trainer 0.3.0"
git push origin v0.3.0
git switch develop
```

The push to `main` also publishes the manual. The tag starts `.github/workflows/release.yml`, which

- stops if the tag does not match `package.json`, or `CHANGELOG.md` has no section for it
- runs all checks again and builds the Windows installer
- builds and signs the Android app
- prepares the draft with both downloads and their checksums.

## 3. Try it and publish

1. Open the draft on the [Releases page](https://github.com/dprohe/guitar_trainer/releases). You have to be signed in.
2. Install both downloads over the version you have, and check that your progress is still there.
3. Choose **Edit** and **Publish release**.

## If something is wrong with the draft

As long as it is not published, the same version can be used again. Delete the draft, fix the problem on `develop`, wait for the
checks, merge to `main` as above, and move the tag:

```
git tag -f -a v0.3.0 -m "Guitar Trainer 0.3.0"
git push --force origin v0.3.0
```

:::{warning}
Never move the tag of a published release. People may already have that version. Make a new one instead.
:::

(signing-key)=
## The key that signs the Android app

Android only installs an update that is signed with the same key as the app before it. The key is not in the repository. It is in
`../signing`, next to it, and in the GitHub secrets `ANDROID_KEYSTORE_BASE64` and `ANDROID_KEYSTORE_PASSWORD`.

:::{danger}
If the key is lost, nobody can update the app. People would have to remove it first, which also removes their progress. Keep a
copy somewhere safe, and never commit it.
:::

The Windows installer is not signed, which is why Windows warns about it.

## The Mac app

The release builds and checks the Mac app, but does not put it in the draft yet, because it has not been tried enough on a real Mac. To
include it, add `mac` to the `pattern` of the `draft` job in `release.yml`.
