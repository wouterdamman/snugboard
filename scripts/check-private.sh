#!/bin/bash
# check-private.sh: stop commits that contain terms from the sponsor's private
# blocklist. Only file names and line numbers are printed, never matched text.
#
# Usage:
#   check-private.sh staged [--require]         staged file names and staged content
#   check-private.sh message FILE [--require]   a commit message file ('#' lines ignored)
#
# Blocklist: $SNUGBOARD_BLOCKLIST if set, else docs/private/blocklist.txt in the
# main checkout (git-ignored, never committed). One term per line. CR, blank
# lines and lines starting with '#' are ignored. Matching is case-insensitive,
# fixed-string and whole-word only.
#
# Exit codes: 0 clean (or list missing without --require),
#             1 hit (or list missing with --require),
#             2 usage error, not in a git repo, or unusable list (fail closed).

set -u

PROG="check-private"

die2() {
  echo "$PROG: $1" >&2
  exit 2
}

MODE="${1:-}"
[ -n "$MODE" ] || die2 "usage: check-private.sh staged|message FILE [--require]"
shift

MSGFILE=""
case "$MODE" in
  staged) ;;
  message)
    [ $# -ge 1 ] || die2 "usage: check-private.sh message FILE [--require]"
    MSGFILE="$1"
    shift
    ;;
  *) die2 "unknown mode (use staged or message)" ;;
esac

REQUIRE=0
while [ $# -gt 0 ]; do
  case "$1" in
    --require) REQUIRE=1 ;;
    *) die2 "unknown argument" ;;
  esac
  shift
done

git rev-parse --git-dir >/dev/null 2>&1 || die2 "not inside a git repository"

# Locate the blocklist. From a git worktree, docs/private/ lives only in the
# main checkout, so resolve that through the common git dir.
if [ -n "${SNUGBOARD_BLOCKLIST:-}" ]; then
  LIST="$SNUGBOARD_BLOCKLIST"
else
  COMMON=$(git rev-parse --git-common-dir 2>/dev/null) || die2 "cannot find git common dir"
  COMMON_ABS=$(cd "$COMMON" 2>/dev/null && pwd -P) || die2 "cannot resolve git common dir"
  case "$COMMON_ABS" in
    */.git) MAIN=$(dirname "$COMMON_ABS") ;;
    *) MAIN=$(git rev-parse --show-toplevel 2>/dev/null) || die2 "cannot find main checkout" ;;
  esac
  LIST="$MAIN/docs/private/blocklist.txt"
fi

if [ ! -e "$LIST" ]; then
  if [ "$REQUIRE" -eq 1 ]; then
    echo "$PROG: blocklist required but not found" >&2
    exit 1
  fi
  echo "$PROG: no blocklist found, check skipped (a contributor clone has none)" >&2
  exit 0
fi

TMPD=$(mktemp -d "${TMPDIR:-/tmp}/check-private.XXXXXX") || die2 "cannot create temp dir"
trap 'rm -rf "$TMPD"' EXIT

[ -f "$LIST" ] && [ -r "$LIST" ] || die2 "blocklist unreadable"

# Normalise the list into a pattern file: no CR, no surrounding blanks, no
# blank or comment lines. An empty pattern would match everything, so it must
# never reach grep.
PAT="$TMPD/terms"
tr -d '\r' < "$LIST" > "$TMPD/raw" 2>/dev/null || die2 "blocklist unreadable"
sed -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$//' "$TMPD/raw" > "$TMPD/trim" 2>/dev/null || die2 "blocklist unreadable"
grep -v -e '^#' -e '^$' "$TMPD/trim" > "$PAT" 2>/dev/null || true
TERMS=$(grep -c . "$PAT" 2>/dev/null || true)
[ "${TERMS:-0}" -gt 0 ] 2>/dev/null || die2 "blocklist has no usable terms"

# name_hit TEXT: does TEXT contain a listed term as a whole word?
name_hit() {
  printf '%s\n' "$1" | grep -q -F -i -w -a -f "$PAT" 2>/dev/null
}

HITS=0

if [ "$MODE" = "staged" ]; then
  git diff --cached --name-only -z --diff-filter=ACMR > "$TMPD/names" 2>/dev/null \
    || die2 "cannot list staged files"

  IDX=0
  while IFS= read -r -d '' P; do
    IDX=$((IDX + 1))
    NAME_HIT=0
    if name_hit "$P"; then
      NAME_HIT=1
      echo "$PROG: BLOCKED file name hit in staged file #$IDX"
      HITS=$((HITS + 1))
    fi

    # Check the staged content (index), not the working tree.
    LINES=$(git --no-pager show ":$P" 2>/dev/null | grep -n -F -i -w -a -f "$PAT" 2>/dev/null | cut -d: -f1)
    if [ -n "$LINES" ]; then
      if [ "$NAME_HIT" -eq 1 ]; then
        WHERE="file #$IDX"
      else
        WHERE="$P"
      fi
      for L in $LINES; do
        echo "$PROG: BLOCKED content hit at $WHERE:$L"
        HITS=$((HITS + 1))
      done
    fi
  done < "$TMPD/names"
else
  [ -f "$MSGFILE" ] && [ -r "$MSGFILE" ] || die2 "commit message file unreadable"

  LINES=$(grep -n -F -i -w -a -f "$PAT" "$MSGFILE" 2>/dev/null | cut -d: -f1)
  for L in $LINES; do
    FIRST=$(sed -n "${L}p" "$MSGFILE" | cut -c1)
    [ "$FIRST" = "#" ] && continue
    echo "$PROG: BLOCKED commit message line $L"
    HITS=$((HITS + 1))
  done
fi

if [ "$HITS" -gt 0 ]; then
  echo "$PROG: $HITS hit(s). Commit stopped."
  exit 1
fi
echo "$PROG: clean"
exit 0
