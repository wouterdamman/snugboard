#!/bin/bash
# ci-changed.sh [--only REGEX]: writes run=true or run=false to $GITHUB_OUTPUT (or stdout).
#
# A workflow with a path filter would leave a required check pending when it does not run.
# Instead every job runs, and this script lets a job skip its steps and still report green.
#
# Default mode: run=false only when EVERY changed file is on the short harmless list below
# (text that no check reads). A new folder or file therefore runs the checks by default
# instead of silently skipping them.
# --only REGEX: run=true when any changed file matches the extended regular expression. For
# jobs whose inputs are narrow and well known (the container tests, the private data check).
#
# Environment: BASE_SHA, the commit to compare with. Without it, when it is not available
# (first push, forced push), or when git cannot make the diff, everything counts as changed.
set -eu

# Harmless: docs/ except the design guide (a check compares it with the tokens), markdown
# files at the top and in README files, the licence, and the issue and pull request forms.
HARMLESS='^(docs/|[^/]+\.md$|(frontend|custom_components|scripts|tests)/([^/]+/)*README\.md$|LICENSE$|\.github/(ISSUE_TEMPLATE/|PULL_REQUEST_TEMPLATE))'
NOT_HARMLESS='^docs/design-guide\.md$'

mode=harmless
pattern=
if [ "${1:-}" = "--only" ]; then
  mode=only
  pattern=${2:?usage: ci-changed.sh [--only REGEX]}
fi
base=${BASE_SHA:-}

emit() {
  if [ -n "${GITHUB_OUTPUT:-}" ]; then echo "$1" >>"$GITHUB_OUTPUT"; else echo "$1"; fi
}

case "$base" in
  "" | 0000000000000000000000000000000000000000) emit "run=true"; exit 0 ;;
esac
if ! git cat-file -e "$base^{commit}" 2>/dev/null; then
  emit "run=true"
  exit 0
fi
# Read the diff into a variable first: in a pipe, a failing git diff would look like "nothing
# changed". On any error, run everything.
if ! files=$(git diff --name-only "$base" HEAD 2>/dev/null); then
  emit "run=true"
  exit 0
fi

if [ "$mode" = "only" ]; then
  if printf '%s\n' "$files" | grep -Eq "$pattern"; then emit "run=true"; else emit "run=false"; fi
  exit 0
fi

# An empty diff (for example a re-run on the base itself) runs everything: nothing proves it is harmless.
if [ -z "$files" ]; then
  emit "run=true"
  exit 0
fi
rest=$(printf '%s\n' "$files" | grep -Ev "$HARMLESS" || true)
design=$(printf '%s\n' "$files" | grep -E "$NOT_HARMLESS" || true)
if [ -z "$rest" ] && [ -z "$design" ]; then emit "run=false"; else emit "run=true"; fi
