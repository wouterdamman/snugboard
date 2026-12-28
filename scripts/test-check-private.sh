#!/bin/bash
# test-check-private.sh: tests for check-private.sh, the git hooks and install-hooks.sh.
# Uses invented blocklist terms ('zorblax-test', 'zorbleton', 'Zorbléton') in temporary repositories only.
# Run with: /bin/bash scripts/test-check-private.sh
set -u

unset SNUGBOARD_BLOCKLIST

HERE=$(cd "$(dirname "$0")" && pwd) || exit 2
SRC="$HERE/check-private.sh"
INSTALL="$HERE/install-hooks.sh"
HOOKS_SRC="$HERE/hooks"
WORD="zorblax-test"

T=$(mktemp -d "${TMPDIR:-/tmp}/cpt-test.XXXXXX") || exit 2
trap 'rm -rf "$T"' EXIT

# Isolate git from the user's global and system config (identity, hooksPath).
: > "$T/gitconfig-empty"
export GIT_CONFIG_GLOBAL="$T/gitconfig-empty"
export GIT_CONFIG_NOSYSTEM=1

PASS=0
FAIL=0

pass() {
  PASS=$((PASS + 1))
  echo "PASS: $1"
}

fail() {
  FAIL=$((FAIL + 1))
  echo "FAIL: $1"
}

# expect_rc NAME WANT GOT
expect_rc() {
  if [ "$2" = "$3" ]; then pass "$1"; else fail "$1 (exit $3, want $2)"; fi
}

# expect_has NAME HAYSTACK NEEDLE
expect_has() {
  case "$2" in
    *"$3"*) pass "$1" ;;
    *) fail "$1" ;;
  esac
}

# expect_lacks NAME HAYSTACK NEEDLE
expect_lacks() {
  case "$2" in
    *"$3"*) fail "$1" ;;
    *) pass "$1" ;;
  esac
}

# mkrepo DIR [nolist]: temp repo with the scripts committed; the invented
# blocklist sits in docs/private/ (git-ignored) unless 'nolist' is given.
mkrepo() {
  r="$1"
  mkdir -p "$r" || return 1
  git -C "$r" init -q || return 1
  git -C "$r" config user.name "Test"
  git -C "$r" config user.email "test@example.invalid"
  git -C "$r" config commit.gpgsign false
  printf 'docs/private/\n' > "$r/.gitignore"
  mkdir -p "$r/scripts/hooks"
  cp "$SRC" "$r/scripts/check-private.sh"
  cp "$HERE/check_private.py" "$r/scripts/check_private.py"
  cp "$HOOKS_SRC/pre-commit" "$HOOKS_SRC/commit-msg" "$r/scripts/hooks/"
  cp "$INSTALL" "$r/scripts/install-hooks.sh"
  if [ "${2:-}" != "nolist" ]; then
    mkdir -p "$r/docs/private"
    printf '%s\n' "$WORD" > "$r/docs/private/blocklist.txt"
  fi
  printf 'seed\n' > "$r/seed.txt"
  git -C "$r" add -A
  git -C "$r" commit -q -m "chore: seed"
}

# staged_run DIR: run the staged check in DIR, output on stdout (stderr merged)
staged_run() {
  (cd "$1" && bash "$SRC" staged 2>&1)
}

echo "== check-private.sh: staged content and names"

r="$T/c-clean"; mkrepo "$r"
printf 'hello\n' > "$r/clean.txt"; git -C "$r" add clean.txt
out=$(staged_run "$r"); rc=$?
expect_rc "clean commit passes" 0 "$rc"

r="$T/c-content"; mkrepo "$r"
printf 'first line\nthis has %s inside\n' "$WORD" > "$r/notes.txt"; git -C "$r" add notes.txt
out=$(staged_run "$r"); rc=$?
expect_rc "staged content hit blocks" 1 "$rc"
expect_has "content hit prints path:line" "$out" "BLOCKED content hit at notes.txt:2"
expect_lacks "content hit does not print the word" "$out" "zorblax"

r="$T/c-unstaged"; mkrepo "$r"
printf 'clean\n' > "$r/w.txt"; git -C "$r" add w.txt; git -C "$r" commit -q -m "chore: w"
printf 'has %s\n' "$WORD" > "$r/w.txt"
out=$(staged_run "$r"); rc=$?
expect_rc "unstaged working-tree hit is not flagged" 0 "$rc"
printf 'has %s\n' "$WORD" > "$r/w.txt"; git -C "$r" add w.txt
printf 'clean again\n' > "$r/w.txt"
out=$(staged_run "$r"); rc=$?
expect_rc "staged hit is flagged even when working tree is clean" 1 "$rc"

r="$T/c-name"; mkrepo "$r"
printf 'clean\n' > "$r/a.txt"; printf 'clean\n' > "$r/$WORD.md"
git -C "$r" add a.txt "$WORD.md"
out=$(staged_run "$r"); rc=$?
expect_rc "file name hit blocks" 1 "$rc"
expect_has "file name hit prints index" "$out" "BLOCKED file name hit in staged file #2"
expect_lacks "file name hit does not print the name" "$out" "zorblax"

r="$T/c-case"; mkrepo "$r"
printf 'shouting ZORBLAX-TEST here\n' > "$r/up.txt"; git -C "$r" add up.txt
out=$(staged_run "$r"); rc=$?
expect_rc "matching is case-insensitive" 1 "$rc"

r="$T/c-word"; mkrepo "$r"
printf 'xzorblax-test\nzorblax-testing\n' > "$r/ww.txt"; git -C "$r" add ww.txt
out=$(staged_run "$r"); rc=$?
expect_rc "longer words containing the term are not hits" 0 "$rc"

r="$T/c-word2"; mkrepo "$r"
printf 'see zorblax-test.\n' > "$r/ww2.txt"; git -C "$r" add ww2.txt
out=$(staged_run "$r"); rc=$?
expect_rc "the term followed by punctuation is a hit" 1 "$rc"

r="$T/c-space"; mkrepo "$r"
printf 'clean\n' > "$r/my notes.txt"; git -C "$r" add "my notes.txt"
out=$(staged_run "$r"); rc=$?
expect_rc "file name with spaces, clean, passes" 0 "$rc"
printf 'has %s\n' "$WORD" > "$r/a b.txt"; git -C "$r" add "a b.txt"
out=$(staged_run "$r"); rc=$?
expect_rc "file name with spaces, content hit, blocks" 1 "$rc"
expect_has "file name with spaces printed in content hit" "$out" "BLOCKED content hit at a b.txt:1"

r="$T/c-deleted"; mkrepo "$r"
printf 'has %s\n' "$WORD" > "$r/gone.txt"; git -C "$r" add gone.txt; git -C "$r" commit -q -m "chore: gone"
git -C "$r" rm -q gone.txt
out=$(staged_run "$r"); rc=$?
expect_rc "staged deletion does not break and is not flagged" 0 "$rc"

echo "== check-private.sh: commit message"

r="$T/m-hit"; mkrepo "$r"
printf 'x\n' > "$r/m.txt"; git -C "$r" add m.txt
msg="$T/msg-hit"; printf 'feat: subject\n\nbody line with %s\n' "$WORD" > "$msg"
out=$(cd "$r" && bash "$SRC" message "$msg" 2>&1); rc=$?
expect_rc "message hit blocks" 1 "$rc"
expect_has "message hit prints line number" "$out" "BLOCKED commit message line 3"
expect_lacks "message hit does not print the word" "$out" "zorblax"

msg="$T/msg-comment"; printf '# Please describe %s here\nfeat: fine\n' "$WORD" > "$msg"
out=$(cd "$r" && bash "$SRC" message "$msg" 2>&1); rc=$?
expect_rc "'#' lines in message are ignored" 0 "$rc"

msg="$T/msg-comment-mixed"; printf '# %s\n\nreal line %s\n' "$WORD" "$WORD" > "$msg"
out=$(cd "$r" && bash "$SRC" message "$msg" 2>&1); rc=$?
expect_has "a hit after a '#' line is still reported with its line" "$out" "BLOCKED commit message line 3"

echo "== check-private.sh: blocklist format"

r="$T/l-fmt"; mkrepo "$r" nolist
L="$T/list-fmt.txt"
printf '# header comment\r\n\r\n   \r\nzorblax-test\r\n# comment term\r\n' > "$L"
printf 'a comment here and plain words\n' > "$r/plain.txt"; git -C "$r" add plain.txt
out=$(cd "$r" && SNUGBOARD_BLOCKLIST="$L" bash "$SRC" staged 2>&1); rc=$?
expect_rc "CRLF, comments and blank lines: no false hits" 0 "$rc"
printf 'has %s\n' "$WORD" > "$r/hit.txt"; git -C "$r" add hit.txt
out=$(cd "$r" && SNUGBOARD_BLOCKLIST="$L" bash "$SRC" staged 2>&1); rc=$?
expect_rc "CRLF list still catches the term" 1 "$rc"

echo "== check-private.sh: missing and unusable blocklist"

r="$T/n-skip"; mkrepo "$r" nolist
printf 'clean\n' > "$r/clean.txt"; git -C "$r" add clean.txt
out=$(staged_run "$r"); rc=$?
expect_rc "missing list skips with exit 0" 0 "$rc"
expect_has "missing list prints a notice" "$out" "no blocklist found, check skipped"

out=$(cd "$r" && bash "$SRC" staged --require 2>&1); rc=$?
expect_rc "missing list with --require exits 1" 1 "$rc"
expect_has "missing list with --require says so" "$out" "blocklist required but not found"

r="$T/n-empty"; mkrepo "$r"
printf 'x\n' > "$r/x.txt"; git -C "$r" add x.txt
E="$T/list-empty.txt"; : > "$E"
out=$(cd "$r" && SNUGBOARD_BLOCKLIST="$E" bash "$SRC" staged 2>&1); rc=$?
expect_rc "empty list file exits 2" 2 "$rc"
C="$T/list-comments.txt"; printf '# only a comment\n\n' > "$C"
out=$(cd "$r" && SNUGBOARD_BLOCKLIST="$C" bash "$SRC" staged 2>&1); rc=$?
expect_rc "list with no usable terms exits 2" 2 "$rc"

if [ "$(id -u)" = "0" ]; then
  pass "unreadable list exits 2 (skipped: running as root)"
else
  U="$T/list-unreadable.txt"; printf '%s\n' "$WORD" > "$U"; chmod 000 "$U"
  out=$(cd "$r" && SNUGBOARD_BLOCKLIST="$U" bash "$SRC" staged 2>&1); rc=$?
  expect_rc "unreadable list exits 2" 2 "$rc"
  chmod 644 "$U"
fi

echo "== check-private.sh: git worktree"

r="$T/w-main"; mkrepo "$r"
git -C "$r" worktree add -q "$T/w-wt" -b wt-branch 2>/dev/null
if [ -e "$T/w-wt/docs/private/blocklist.txt" ]; then
  fail "precondition: worktree has no docs/private blocklist"
else
  pass "precondition: worktree has no docs/private blocklist"
fi
printf 'has %s\n' "$WORD" > "$T/w-wt/wt.txt"; git -C "$T/w-wt" add wt.txt
out=$(cd "$T/w-wt" && bash "$T/w-wt/scripts/check-private.sh" staged 2>&1); rc=$?
expect_rc "worktree still blocks via the main checkout's list" 1 "$rc"
expect_has "worktree hit prints path:line" "$out" "BLOCKED content hit at wt.txt:1"

echo "== check-private.sh: word boundaries (underscore, digits, non-ASCII)"

# Second invented list: one ASCII term and one accented term.
ZL="$T/list-zorbleton.txt"
printf 'zorbleton\nZorbléton\n' > "$ZL"

CASE_N=0
# new_case: a fresh temp repo for one case; sets $r
new_case() {
  CASE_N=$((CASE_N + 1))
  r="$T/case-$CASE_N"
  mkrepo "$r"
}

# zb_case TEXT: stage TEXT as one line of f.txt; sets $out and $rc
zb_case() {
  new_case
  printf '%s\n' "$1" > "$r/f.txt"; git -C "$r" add f.txt
  out=$(cd "$r" && SNUGBOARD_BLOCKLIST="$ZL" bash "$SRC" staged 2>&1); rc=$?
}

zb_case 'light.zorbleton_lamp'
expect_rc "underscore is a boundary: light.zorbleton_lamp is a hit" 1 "$rc"
zb_case 'sensor.zorbleton_temp'
expect_rc "underscore is a boundary: sensor.zorbleton_temp is a hit" 1 "$rc"
zb_case 'a_zorbleton_b'
expect_rc "underscore on both sides: a_zorbleton_b is a hit" 1 "$rc"
zb_case 'zorbleton-1'
expect_rc "digit-free hyphen neighbour: zorbleton-1 is a hit" 1 "$rc"
zb_case 'xzorbleton'
expect_rc "letter before the term: xzorbleton is not a hit" 0 "$rc"
zb_case 'zorbletons'
expect_rc "letter after the term: zorbletons is not a hit" 0 "$rc"
zb_case 'zorbleton2'
expect_rc "digit after the term: zorbleton2 is not a hit" 0 "$rc"
zb_case 'ZORBLETON'
expect_rc "ASCII matching stays case-insensitive" 1 "$rc"
zb_case 'zorbléton'
expect_rc "non-ASCII term: lower case is a hit" 1 "$rc"
zb_case 'ZORBLÉTON'
expect_rc "non-ASCII term: upper case is a hit (case-insensitive)" 1 "$rc"
zb_case 'xZORBLÉTON'
expect_rc "non-ASCII term: letter before the term is not a hit" 0 "$rc"

echo "== check-private.sh: invalid UTF-8 bytes"

new_case
printf '\377\376 bad zorbleton\n' > "$r/bytes.txt"; git -C "$r" add bytes.txt
out=$(cd "$r" && SNUGBOARD_BLOCKLIST="$ZL" bash "$SRC" staged 2>&1); rc=$?
expect_rc "invalid UTF-8 line with a term is a hit" 1 "$rc"
expect_has "invalid UTF-8 hit prints path:line" "$out" "BLOCKED content hit at bytes.txt:1"
expect_lacks "invalid UTF-8 hit does not print the term" "$out" "zorbleton"

new_case
printf '\377\376 clean line\n' > "$r/bytes2.txt"; git -C "$r" add bytes2.txt
out=$(cd "$r" && SNUGBOARD_BLOCKLIST="$ZL" bash "$SRC" staged 2>&1); rc=$?
expect_rc "invalid UTF-8 line without a term passes" 0 "$rc"

new_case
BN=$(printf 'n\377 zorbleton.md')
# macOS (APFS) refuses to create such a file, so the name goes into the index directly.
SHA=$(printf 'clean\n' | git -C "$r" hash-object -w --stdin)
git -C "$r" update-index --add --cacheinfo "100644,$SHA,$BN"
out=$(cd "$r" && SNUGBOARD_BLOCKLIST="$ZL" bash "$SRC" staged 2>&1); rc=$?
expect_rc "file name with invalid UTF-8 and a term is a hit" 1 "$rc"
expect_has "invalid UTF-8 file name hit prints index" "$out" "BLOCKED file name hit in staged file #1"

new_case
msg="$T/msg-bytes"; printf 'feat: bad \377\376 zorbleton\n' > "$msg"
out=$(cd "$r" && SNUGBOARD_BLOCKLIST="$ZL" bash "$SRC" message "$msg" 2>&1); rc=$?
expect_rc "commit message with invalid UTF-8 and a term is a hit" 1 "$rc"
expect_has "invalid UTF-8 message hit prints line" "$out" "BLOCKED commit message line 1"

echo "== check-private.sh: unreadable input fails closed"

new_case
git -C "$r" update-index --add --cacheinfo 100644,0123456789abcdef0123456789abcdef01234567,ghost.txt
out=$(cd "$r" && SNUGBOARD_BLOCKLIST="$ZL" bash "$SRC" staged 2>&1); rc=$?
expect_rc "staged blob that cannot be read exits 2" 2 "$rc"
expect_lacks "unreadable staged blob prints no file name" "$out" "ghost.txt"

if [ "$(id -u)" = "0" ]; then
  pass "unreadable commit message exits 2 (skipped: running as root)"
else
  new_case
  msg="$T/msg-unreadable"; printf 'feat: fine\n' > "$msg"; chmod 000 "$msg"
  out=$(cd "$r" && SNUGBOARD_BLOCKLIST="$ZL" bash "$SRC" message "$msg" 2>&1); rc=$?
  expect_rc "unreadable commit message exits 2" 2 "$rc"
  chmod 644 "$msg"
fi

echo "== check-private.sh: docs/private/ paths are blocked"

new_case
mkdir -p "$r/docs/private"; printf 'plain\n' > "$r/docs/private/x.txt"
git -C "$r" add -f docs/private/x.txt
out=$(staged_run "$r"); rc=$?
expect_rc "force-added docs/private file blocks" 1 "$rc"
expect_has "docs/private block prints file #n" "$out" "file #1"
expect_lacks "docs/private block does not print the name" "$out" "x.txt"

CASE_N=$((CASE_N + 1)); r="$T/case-$CASE_N"; mkrepo "$r" nolist
mkdir -p "$r/docs/private"; printf 'plain\n' > "$r/docs/private/x.txt"
git -C "$r" add -f docs/private/x.txt
out=$(cd "$r" && bash "$SRC" staged 2>&1); rc=$?
expect_rc "docs/private block applies even when no list exists (would skip)" 1 "$rc"
out=$(cd "$r" && bash "$SRC" staged --require 2>&1); rc=$?
expect_rc "docs/private block applies with --require and no list" 1 "$rc"

new_case
mkdir -p "$r/docs/private"; printf 'plain\n' > "$r/docs/private/t.txt"
git -C "$r" add -f docs/private/t.txt; git -C "$r" commit -q -m "chore: private"
rm "$r/docs/private/t.txt"; ln -s /nonexistent "$r/docs/private/t.txt"
git -C "$r" add -f docs/private/t.txt
out=$(staged_run "$r"); rc=$?
expect_rc "type change under docs/private/ blocks" 1 "$rc"
expect_lacks "type change block does not print the name" "$out" "t.txt"

echo "== install-hooks.sh"

r="$T/i-install"; mkrepo "$r"
out=$(cd "$r" && bash scripts/install-hooks.sh 2>&1); rc=$?
expect_rc "install succeeds" 0 "$rc"
if [ -x "$r/.git/hooks/pre-commit" ] && [ -x "$r/.git/hooks/commit-msg" ]; then
  pass "install puts executable pre-commit and commit-msg in hooks dir"
else
  fail "install puts executable pre-commit and commit-msg in hooks dir"
fi
out=$(cd "$r" && bash scripts/install-hooks.sh 2>&1); rc=$?
expect_rc "second install is idempotent" 0 "$rc"
expect_has "second install says already installed" "$out" "already installed"

r="$T/i-hookspath"; mkrepo "$r"
git -C "$r" config core.hooksPath .githooks-elsewhere
out=$(cd "$r" && bash scripts/install-hooks.sh 2>&1); rc=$?
expect_rc "refuses when core.hooksPath is set" 1 "$rc"
if [ -e "$r/.git/hooks/pre-commit" ] || [ -e "$r/.git/hooks/commit-msg" ]; then
  fail "core.hooksPath refusal changes nothing"
else
  pass "core.hooksPath refusal changes nothing"
fi

r="$T/i-foreign"; mkrepo "$r"
mkdir -p "$r/.git/hooks"
printf '#!/bin/sh\necho foreign\n' > "$r/.git/hooks/pre-commit"
cp "$r/.git/hooks/pre-commit" "$T/foreign.copy"
out=$(cd "$r" && bash scripts/install-hooks.sh 2>&1); rc=$?
expect_rc "refuses when a different pre-commit hook exists" 1 "$rc"
if cmp -s "$T/foreign.copy" "$r/.git/hooks/pre-commit"; then
  pass "foreign pre-commit hook left untouched"
else
  fail "foreign pre-commit hook left untouched"
fi
if [ -e "$r/.git/hooks/commit-msg" ]; then
  fail "refusal installs no commit-msg hook either"
else
  pass "refusal installs no commit-msg hook either"
fi

echo "== end to end with installed hooks"

r="$T/e2e"; mkrepo "$r"
(cd "$r" && bash scripts/install-hooks.sh >/dev/null 2>&1); rc=$?
expect_rc "e2e: install succeeds" 0 "$rc"

before=$(git -C "$r" rev-list --count HEAD)
printf 'has %s\n' "$WORD" > "$r/e2e.txt"; git -C "$r" add e2e.txt
out=$(git -C "$r" commit -q -m "feat: e2e content" 2>&1); rc=$?
after=$(git -C "$r" rev-list --count HEAD)
if [ "$rc" -ne 0 ] && [ "$before" = "$after" ]; then
  pass "e2e: pre-commit blocks a content hit"
else
  fail "e2e: pre-commit blocks a content hit"
fi
expect_has "e2e: pre-commit output gives path:line" "$out" "BLOCKED content hit at e2e.txt:1"
expect_lacks "e2e: pre-commit output does not print the word" "$out" "zorblax"
git -C "$r" rm -q --cached e2e.txt; rm -f "$r/e2e.txt"

printf 'clean\n' > "$r/ok.txt"; git -C "$r" add ok.txt
out=$(git -C "$r" commit -q -m "feat: mentions $WORD" 2>&1); rc=$?
if [ "$rc" -ne 0 ]; then
  pass "e2e: commit-msg blocks a message hit"
else
  fail "e2e: commit-msg blocks a message hit"
fi
expect_has "e2e: commit-msg output gives line number" "$out" "BLOCKED commit message line 1"
expect_lacks "e2e: commit-msg output does not print the word" "$out" "zorblax"

out=$(git -C "$r" commit -q -m "feat: clean commit" 2>&1); rc=$?
expect_rc "e2e: clean commit succeeds" 0 "$rc"
expect_rc "planted: this must fail" 0 1

echo
echo "Result: $PASS passed, $FAIL failed"
if [ "$FAIL" -ne 0 ]; then
  exit 1
fi
exit 0
