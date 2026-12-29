# als

`als.parse` turns the decompressed XML of an Ableton Live set into a typed `Song`. It is pure Blood on the `xml` scanner, with no `needs`, FFI or I/O. The caller handles gzip and files.

```blood
let song = als.parse(text)?
```

- **Tracks** follow the set's order, returns included, with the main track last. `kind` is `audio`, `midi`, `group`, `return` or `main`. `parent` is the group's `id`, or empty. Live gives the main track no `id`.
- **Clips** have the lane `session` or `arrangement`. A session clip's `slot` counts scenes from one in document order. Arrangement clips use zero. Take lanes and freeze renders are not clips, but their files are in `refs`.
- **Devices** include everything inside racks, flattened in document order with zero-based nesting `depth`. `kind` is `vst`, `vst3` or `au` for plugins and Live's own tag, such as `Eq8`, for the rest. `name` uses the first available plugin name, user label, Max patch filename or Live device name. `patch` stores the filename without opening it.
- **Refs** are the track's `SampleRef` files, duplicates kept. `context` is `clip:<name>` or `device:<name>`. `relative` is set only when it starts from the project. Library and pack files have `absolute` and `name`. Live 9 and 10 store no absolute path.

`parse` expects a single LiveSet, Tracks container and MainTrack or MasterTrack with manual tempo. It accepts UTF-8 XML with an optional XML 1.0 declaration of up to 1,024 payload bytes. It rejects document types, unbalanced tags, duplicate set structures, unknown tracks, nonfinite numbers and missing or backwards clip ranges. A failure returns `std.Malformed` with a byte offset. The reader checks the supported structure. Some other XML errors may go undetected. External entities are never loaded.
