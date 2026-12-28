---
title: Installing
---

Get the newest version from the [releases page](https://github.com/dprohe/guitar_trainer/releases).

## Windows

Needs 64-bit Windows 10 or 11.

1. Download the file that ends in `-windows-setup.exe` and open it.
2. Windows will probably say **Windows protected your PC**, because the installer is not signed with a paid
   certificate. Choose **More info**, then **Run anyway**.
3. The app installs for your Windows account only and opens by itself. Later, find it in the Start menu.

:::{tip}
Only do this with a file from the releases page above. To be sure that a download is unchanged, compare it with
`SHA256SUMS.txt` on the same page. In PowerShell: `Get-FileHash .\Guitar-Trainer-0.1.0-windows-setup.exe`
:::

## Android

Needs Android 8 or newer.

1. On the phone, download the file that ends in `-android.apk` and open it.
2. Android asks whether your browser may install apps. Allow it, go back, and choose **Install**.
3. Play Protect may offer to scan the app, since it does not come from the Play Store.

## Updating

The app does not update itself. Install a newer version over the old one, in the same way. Your progress stays.

## Uninstalling

:::{warning}
On Android, removing the app also removes the progress saved on the phone. [Sync or save a file](sync.md) first.
:::

On Windows, your progress is kept in `%APPDATA%\guitar-trainer`, even after uninstalling. Delete that folder if you do
not want it anymore.
