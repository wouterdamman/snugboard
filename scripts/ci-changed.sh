#!/bin/bash
# ci-changed.sh REGEX: writes run=true or run=false to $GITHUB_OUTPUT (or stdout).
# run=true when any file changed against the base matches the extended regular expression.
# A workflow with a path filter would leave a required check pending when it does not
# run. Instead every job runs, and this script lets a job skip its steps and still report green.
# Environment: BASE_SHA, the commit to compare with. Without it, or when it is not
# available (first push, forced push), everything counts as changed.
set -eu
pattern=${1:?usage: ci-changed.sh REGEX}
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
if git diff --name-only "$base" HEAD | grep -Eq "$pattern"; then
  emit "run=true"
else
  emit "run=false"
fi
