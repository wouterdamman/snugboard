# Scripts

Checks and build helpers for the Snugboard repository.
Empty for now; filled in by a later phase of docs/phases/.

## Private data check

`check-private.sh` stops a commit when a staged file name, staged file content or
commit message contains a term from the sponsor's private blocklist. It is plain
bash with `git` and `grep`, and runs on macOS `/bin/bash` 3.2.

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
One term per line. CR, blank lines and `#` comment lines are ignored. Matching is
case-insensitive, fixed-string and whole-word.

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
- Local only. It runs in your own git hooks, not in CI.
- Skippable with `git commit --no-verify`.
- Checks only what is being committed. It does not scan history.
