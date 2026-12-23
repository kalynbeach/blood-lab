# Plasma for Mac

The Mac app around the shared packages. One window loop owns the interface and the light. The audio engine, the scanner and the clerk (saves and artwork) each run on their own thread and answer through queues.

```sh
bun plasma/mac/bundle.ts            # plasma/mac/build/Plasma.app
APP=plasma/mac/build/Plasma.app/Contents/MacOS/Plasma
$APP --capture DIR                  # pictures of every mode in both themes
$APP --smoke FOLDER                 # play a folder silently and print JSON
```

Both check modes keep their library in a new folder under `/private/tmp` and remove it afterwards. They never select the sound device. Neither shows a window. `--smoke` also opens one hidden window, to check the menu bar, the window sizes and the event loop. The exit code is 1 when any check fails.

`--capture` writes its own made-up music, so its pictures never hold anyone's library.

## Saved data

`~/Library/Application Support/Plasma/` holds `library`, `library-backup` and `frames`. A save goes to `library-draft`, is synced, and takes the place of `library` after the old one becomes the backup. A damaged file is renamed to `library-damaged-<time>` and never written again. Plasma then opens the backup, or an empty library when the backup is damaged too, and says so.

Folders are remembered by bookmark, so they can be moved or renamed. Media files are only ever opened for reading.
