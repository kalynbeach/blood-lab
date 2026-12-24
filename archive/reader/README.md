# als

`als.parse` turns the decompressed XML of an Ableton Live set into a typed `Song`. It is pure Blood on the `xml` scanner, with no `needs`, FFI or I/O. The caller handles gzip and files.

```blood
let song = als.parse(text)?
```

- **Tracks** follow the set's order, returns included, with the main track last. `kind` is `audio`, `midi`, `group`, `return` or `main`. `parent` is the group's `id`, or empty. Live gives the main track no `id`.
- **Clips** have the lane `session` or `arrangement`. Take lanes and freeze renders are not clips, but their files are in `refs`.
- **Devices** include everything inside racks, flattened in document order. `kind` is `vst`, `vst3` or `au` for plugins and Live's own tag, such as `Eq8`, for the rest. `name` is the plugin's name, else the user's name for the device, else Live's name.
- **Refs** are the track's `SampleRef` files, duplicates kept. `context` is `clip:<name>` or `device:<name>`. `relative` is set only when it starts from the project. Library and pack files have `absolute` and `name`. Live 9 and 10 store no absolute path.

`parse` fails with `std.Malformed`. `at` is the byte offset of the first bad XML, unknown track type, bad number or clip without a start or end. It points at the root element when the document is valid XML but not a Live set with a tempo, and at the text's length when the document is empty. Document types are refused and entities are never loaded.
