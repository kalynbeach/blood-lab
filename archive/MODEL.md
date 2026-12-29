# How Archive answers a sample query

The [Live manual](https://www.ableton.com/en/manual/managing-files-and-sets/) distinguishes a saved set from the files it references. A project may contain several sets. Live also stores [earlier saves in Backup](https://help.ableton.com/hc/en-us/articles/360000377870-Backup-Sets). Archive keeps each saved file addressable, including backups.

[ALS Project Inspector](https://github.com/jeremybboy/als-project-inspector) documents the limits of reading a saved XML snapshot. [Ableton Parser](https://github.com/jake-g/ableton-parser) explores references in clips, instruments, and plugin state. Archive follows structural SampleRef entries and leaves opaque plugin state alone. XML field mappings are observations, not an official interchange contract.

## Boundaries

- [als](reader/) parses plain XML in Blood using the pinned XML scanner. It rejects document types and unbalanced elements. The scanner consumes chunks of a bounded, in-memory document.
- [archive](core/) inventories the selected folder, reads plain or gzip sets, reconciles the snapshot, resolves paths, and compares songs. The [native bridge](core/native/files.c) supplies directory handles, file stamps, gzip validation, and Unicode normalization. Directory and set opens request no symlink traversal. Only regular set files are opened for content.
- [archive_cli](cli/) provides the host services, command syntax and JSON output. The [Mac app](mac/) runs a bundled copy of that executable, decodes the same snapshot, groups its uses for display and requests comparisons from Blood. The engine checks both displayed file stamps against the snapshot it compares. Reopen or rescan to see changes written by another process.

## Identity and attribution

| Record | Identity and evidence |
| --- | --- |
| Project | The nearest folder with an Ableton Project Info marker. Otherwise use the set folder, or its parent for Backup. |
| Set | Root-relative file path, modification time, file stamp, creator and manual tempo. |
| Track | Position in a set, Live ID when present, group ID, type and displayed name. |
| Clip | Occurrence on a track, arrangement or session lane, type, name, start/end beats and one-based session slot including empty slots. |
| Device | Position on a track, Live device tag or plugin format, display name, nesting depth and Max patch filename when present. Rack chains flatten in document order. |
| Sample | A path in the inventoried media list. Content equality, renamed files and hard-link identity are unknown. |
| Usage | One SampleRef occurrence with its set path, zero-based trackIndex, Live track ID, name, clip or device context when present, project-relative and absolute evidence where available, resolution and candidates. Repeats remain separate. |

A reference can come from a stored take or freeze even when the clip is absent from the main arrangement. A clip name alone is not a unique occurrence ID. The index does not establish playback, track audibility, time spent editing, or version ancestry.

## Resolution

The resolver compares strings against the inventory. It never opens a path from XML. Absolute references must identify a path under the selected root. A parent step can only cancel a directory the scan entered. Project references can resolve from the set directory or project directory. A Backup copy uses the project base. Library and pack relative paths are excluded.

Archive tries recorded spellings first. It also indexes canonical Unicode forms. On case-insensitive roots, Core Foundation handles multi-character folds and Blood's simple case folding covers additional aliases such as Cyrillic U+1C80 through U+1C88. Filename candidates use the same rules. This approximates filesystem matching. Volumes mounted below the root can have different case rules.

- **Resolved** means one unique path matches. The result identifies the basis.
- **Ambiguous** means explicit paths disagree or multiple name-only candidates remain.
- **Missing** means a recognized in-scope path was absent from a covered part of the scan.
- **Unresolved** includes outside paths, unsupported file types, skipped branches and a lone filename candidate. A filename cannot prove a match.

The Main or Master track matches by role. Other tracks match by nonempty ID when unique on each side. Otherwise identical records cancel one for one. Other differences appear as removals or additions. IDs can coincide across unrelated sets. Compare related saves for meaningful results.

Track order compares surviving unique IDs, so an insertion alone does not reorder everything below it. Names include Live's generated display names, which may renumber. Device order, rack depth, Max patch filenames and session slots participate in comparisons. Clip and reference differences preserve multiplicity. A Samples row compares recorded paths and contexts, so moving a project or renaming a clip may change it even when the audio is identical. Notes, automation, rack routing between chains of equal depth, device parameters and opaque plugin state are outside the comparison.

## Persistence and failure

One private directory holds a versioned `catalog.json`. A nonblocking directory lock serializes writers. A scan reuses songs when root, relative path, reader revision, device, inode, size, modification time and change time match. The latter two include nanoseconds. Bump `READER` when changing extraction semantics and `FORMAT` when changing the on-disk schema.

Every refresh walks the tree, recomputes sample relationships, and atomically replaces the full snapshot. Deleted sets disappear. A broken set has an issue instead of stale results. An inaccessible root leaves the previous snapshot intact. A partial snapshot contains only observed results. Its omissions are unknown.

Opening a snapshot checks required fields, scan counts and reference relationships. This cannot detect every logically valid edit to the JSON. Choose the folder explicitly to rebuild a damaged or incompatible catalog. The store rejects directory links and checks the device and inode of each index ancestor against the selected source before creating directories. A process interrupted before the atomic rename leaves the old snapshot usable. A private staging file may remain in the index directory. Archive does not guarantee durability across power loss or a consistent point-in-time view of a changing source tree.

The snapshot trades memory and whole-file rewrites for one portable data model and no database daemon. CLI queries decode it in memory. The prototype targets bounded project folders. Traversal stops at 250,000 entries and depth 64. Set input is capped at 64 MiB and inflated XML at 128 MiB. The limits apply per file, with no aggregate memory guarantee.
