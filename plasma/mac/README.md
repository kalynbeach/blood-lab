# Plasma for Mac

The Mac app around the shared packages. One window loop owns the interface and the light. The audio engine, the scanner and the clerk (saves and artwork) each run on their own thread and answer through queues.

```sh
bun plasma/mac/bundle.ts            # plasma/mac/build/Plasma.app
APP=plasma/mac/build/Plasma.app/Contents/MacOS/Plasma
$APP --capture DIR                  # pictures of every mode in both themes
$APP --smoke FOLDER                 # play a folder silently and print JSON
bun plasma/mac/check.ts [DIR]       # run both with made-up songs and videos, and save the results
```

Both check modes keep their library in a new folder under `/private/tmp` and remove it afterwards. They never select the sound device. Neither shows a window. `--smoke` also opens one hidden window, to check the menu bar, the window sizes and the event loop. The exit code is 1 when any check fails.

`--capture` writes its own made-up music, so its pictures never hold anyone's library.

## Saved data

`~/Library/Application Support/Plasma/` holds `library`, `library-backup` and `frames`. A save goes to `library-draft`, is synced, and takes the place of `library` after the old one becomes the backup. A damaged file is renamed to `library-damaged-<time>` and never written again. Plasma then opens the backup, or an empty library when the backup is damaged too, and says so. A file that cannot be read or renamed is not treated as damaged: Plasma says what went wrong and closes without saving over anything.

One copy of Plasma holds the folder at a time, through a lock macOS releases when that copy closes or crashes. A second copy says so, brings the first one forward and closes. A change counts as unsaved until its write succeeds. A failed save is tried again after 30 seconds, within a second of the next change, at once from Retry Save, and before quitting, where Plasma asks before it gives up.

Folders are remembered by bookmark, so they can be moved or renamed. Media files are only ever opened for reading. One file is one row, whether it arrives on its own, in a folder or through a link, and in any order. A file already listed keeps its first row, with its rating and counts. A link is recognized by the size its song had when it was last scanned, so a song that changes size before its own folder is added can still be listed twice. Stopping a scan, or quitting during one, leaves out the loose files it had not reached. Add them again.

A picked video counts as loaded once its picture is ready. Until then Plasma leaves the sound's reports in the queue, so a video without a picture puts the last song back, paused, and says why.
