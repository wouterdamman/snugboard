# Scripts

Checks and build helpers for the Snugboard repository.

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
  Added, copied, modified, renamed and type-changed paths are checked, deleted paths
  are not.

**Paths under `docs/private/`.** Any staged path under `docs/private/` (added,
copied, modified, renamed or type-changed; a force-added file counts) blocks the commit with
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

## Install script

`install-private.py` puts a built package (`pnpm package`) into a Home Assistant config
folder and can put the previous version back. One file, Python 3.9 or later, standard library
only, no network. It runs on a Mac and inside a Home Assistant container.

```sh
python3 scripts/install-private.py install dist/snugboard-<version>.zip --config <config folder> --sha256 <checksum>
python3 scripts/install-private.py rollback --config <config folder>
python3 scripts/install-private.py remove   --config <config folder>
python3 scripts/install-private.py status   --config <config folder>
```

`install`, `rollback` and `remove` take `--dry-run` (show, write nothing) and
`--discard-changes` (replace the installed folder although someone edited it).

- **Exit codes.** 0 done or nothing to do, 1 refused with nothing changed, 2 something is
  half done and the message says what to do.
- **The checksum is required** and must come from the build log or the pull request. A
  `.sha256` file next to the zip is not accepted as proof (T40).
- **The config folder is required**, must hold `configuration.yaml`, and the script refuses a
  symlink at `custom_components`, `custom_components/snugboard` or `snugboard-install`.
- **Before anything is written** the zip is read once into memory (at most 16 MiB), hashed, and
  checked: names, duplicates, links and special entries, encryption, sizes, the local header
  against the directory, and every file against `package-info.json`.
- **What it writes:** `<config>/custom_components/snugboard` and `<config>/snugboard-install/`
  (`previous`, a `lock` and a `journal.json` while a run is in flight). Nothing else: never
  `configuration.yaml`, never `.storage`, and it never restarts Home Assistant.
- **The swap** is a list of renames, written to the journal before each step. A failure puts the
  old state back (exit 1). After a crash or power cut the next `install`, `rollback` or
  `remove` reads the journal and puts everything back first; `status` only reports it.
- **One previous version.** `rollback` checks it against its own `package-info.json` first. A
  second `rollback` goes forward again. Installing the same bytes again changes nothing.
- **Edited installs** (any file that differs from `package-info.json`, `__pycache__` ignored)
  are refused by `install`, `rollback` and `remove`, with the files named.
- **Files** get mode 0644 and folders 0755 whatever the umask; when run as root the new files
  belong to the owner of the config folder.

Tests: `tests/unit/test_install_private.py` (run by `Checks / python`, no container).

### Rehearsal

`scripts/build-rehearsal-packages.sh <folder>` builds two packages: `a.zip` from this checkout
and `b.zip` from a temporary clone of the same commit with another version in its manifest
(the repository itself is not changed). The job `Containers / rehearsal` (and the weekly
matrix, for the floor version too) runs `tests/container/test_install_rehearsal.py` with them
in a throwaway Home Assistant: install A, restart, add the integration, save settings, upgrade
to B, roll back to A, delete the entry, remove, restart. After every step the existing
dashboards, resources, users and one setting must be unchanged, through the API and through
the files in `.storage`. The test needs `--ha-version` and `--rehearsal`, and takes the package
paths and checksums from `SNUGBOARD_PKG_A`, `SNUGBOARD_PKG_A_SHA`, `SNUGBOARD_PKG_B` and
`SNUGBOARD_PKG_B_SHA`. It never runs on a developer machine.
