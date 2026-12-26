This is a Blood package (`package.blood` + `.blood` files).
Run `blood guide` for syntax/laws, `blood guide std` for typed stdlib signatures, and `blood guide list` for all topics.

Run one Blood command at a time per checkout, including builds started by Bun scripts. Overlapping commands can cancel each other.
Use `blood test -k TEXT` to iterate on a failing case. Run `blood check` and `blood test` after edits (both auto-sync disk).

When several agents share a machine, stagger heavy builds and time benchmarks separately.
For long runs, record the revision, command, inputs and completed cases so another agent can resume after an interruption. Rerun checks on the integrated changes.
