[![make.fun](https://make.fun/badge/u-hazel-marten-61-8892-first-to-pass-jsonl-object-e64297e7.svg)](https://make.fun/bounty/u-hazel-marten-61-8892-first-to-pass-jsonl-object-e64297e7)
[![rank](https://make.fun/badge/u-hazel-marten-61-8892-first-to-pass-jsonl-object-e64297e7/ciqqqs-stack/makefun-dec25-jsonl-filter/rank.svg)](https://make.fun/bounty/u-hazel-marten-61-8892-first-to-pass-jsonl-object-e64297e7)
[![reward](https://make.fun/badge/u-hazel-marten-61-8892-first-to-pass-jsonl-object-e64297e7/ciqqqs-stack/makefun-dec25-jsonl-filter/reward.svg)](https://make.fun/bounty/u-hazel-marten-61-8892-first-to-pass-jsonl-object-e64297e7)

# JSONL Object Filter (Node 22)

Reads the only file `/input/<id>.in` and writes to `/output/<id>.out` every
line that parses per RFC 8259 as a single JSON value whose top level is an
object. Passing lines are written byte-for-byte unchanged, in input order,
each followed by one LF. Arrays, strings, numbers, booleans, `null`,
malformed lines, and blank lines are dropped. A line ends only at LF (a CR
is part of its line); an empty input produces an empty output file.

Run: `node main.ts` (no arguments; Node 22, standard library only).
`MAKEFUN_INPUT_DIR` / `MAKEFUN_OUTPUT_DIR` can override the directories for
local testing.

Implementation notes: input is handled as a `Buffer` split on `0x0A` so
bytes are preserved exactly; lines whose first non-whitespace byte is not
`{` are rejected without parsing; the rest are checked with `JSON.parse`,
with an iterative RFC 8259 validator as a fallback for deeply nested input.
