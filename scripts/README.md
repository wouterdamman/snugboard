# Scripts

Checks and build helpers for the Snugboard repository.
Filled in by a later phase of docs/phases/.

## Private data check

`check-private.sh` stops a commit when a staged file name, staged file content or
commit message contains a term from the sponsor's private blocklist, or when a
staged path is under `docs/private/`. The matching is in `check_private.py`, Python 3
standard library only, run as `python3 -I`. `check-private.sh` is a small bash
wrapper with the same CLI, which the hooks call. It runs on macOS `/bin/bash` 3.2
with the system `python3` (3.9 or later), and needs no other tools.

**Usage**

```sh
scripts/check-private.sh staged              # staged names and staged content (what the pre-commit hook runs)
scripts/check-private.sh message FILE        # a commit message file, lines starting with '#' ignored (commit-msg hook)
scripts/check-private.sh staged --require    # as above, but a missing blocklist is an error
```

**Blocklist location.** `docs/private/blocklist.txt` in the main checkout. It is
git-ignored and never committed. From a git worktree the script finds the main
checkout through `git rev-parse --git-common-dir`, so the check works in worktrees
too. `SNUGBOARD_BLOCKLIST=/path/to/list` overrides the location (used by the tests).
One term per line. The file must be UTF-8. CR, blank lines and `#` comment lines
are ignored.

**Matching.**

- Fixed string, not a pattern. Case-insensitive, including non-ASCII letters
  (`Zorbléton` matches `ZORBLÉTON`). Text and terms are normalised to NFC first.
- Whole word, with a clear rule. Every character that is not a Unicode letter or
  digit is a word boundary, `_` included. So `light.zorbleton_lamp`, `sensor.zorbleton_temp`,
  `zorbleton-1` and `a_zorbleton_b` are hits. `xzorbleton`, `zorbletons` and `zorbleton2`
  are not. The boundary only applies next to a letter or digit at the term's edge.
- Bytes. Input is read as bytes and decoded per line with `surrogateescape`, so a
  line with invalid UTF-8 is still checked on its valid parts. The same goes for
  staged file names and commit messages.
- Staged content is read with `git show :<path>` (the index, not the working tree).
  Only Added, Copied, Renamed and Type-changed paths are checked.

**Paths under `docs/private/`.** Any staged path under `docs/private/` (added,
copied, renamed or type-changed; a force-added file counts) blocks the commit with
exit 1. This does not need the list: it works when no list exists, and also with
`--require`. The output is `file #<n>` only, never the path.

**Errors stop the commit.** If `git` fails to read a staged blob, the blocklist is
unreadable or not UTF-8, the message file is unreadable, or anything unexpected
happens, the check exits 2 and prints a message without any content or path. Nothing
is hidden: no error is swallowed, and no traceback is printed (a traceback could show
content).

**Missing blocklist.** A contributor clone has no list, so the check is skipped with
the notice `check-private: no blocklist found, check skipped`, and the commit goes
on. On the sponsor's machine, `--require` turns a missing list into an error. CI
cannot have the list, because it must never leave the sponsor's machine. A list
that exists but is unreadable or has no usable terms exits 2, which blocks the
commit (fail closed).

**Output.** The check prints only file names and line numbers, for example
`check-private: BLOCKED content hit at notes/todo.md:12`. It never prints matched
text or list terms. A file name hit prints `file #<n>` (the position in the staged
list), so the name stays out of the output too.

**Installing the hook.**

```sh
scripts/install-hooks.sh
```

This copies `scripts/hooks/pre-commit` and `scripts/hooks/commit-msg` into the
hooks directory shared by all worktrees. It never overwrites anything. It refuses,
and changes nothing, when `core.hooksPath` is set or when a different hook already
exists. Re-running it on an installed hook does nothing.

**Honest limits.**

- Whole-word matching only. A term glued to other letters or digits is not a hit.
  A term written with a letter that has no precomposed form and is followed by a
  stray combining mark counts as a boundary.
- Case folding is Unicode's default, so `ß` and `ss` compare equal.
- Local only. It runs in your own git hooks, not in CI.
- Skippable with `git commit --no-verify`, which also skips the `docs/private/` block.
- Checks only what is being committed. It does not scan history.
- Needs `python3` on the PATH. Without it the hook stops every commit (exit 2).
- Only the terms in the list are known. It is not a general secret scanner.
