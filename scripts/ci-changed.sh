#!/bin/bash
# ci-changed.sh REGEX: writes run=true or run=false to $GITHUB_OUTPUT (or stdout).
# run=true when any file changed against the base matches the extended regular expression.
# A workflow with a path filter would leave a required check pending when it does not
# run. Instead every job runs, and this script lets a job skip its steps and still report green.
# Environment: BASE_SHA, the commit to compare with. Without it, or when it is not
# available (first push, forced push), everything counts as changed.
set -eu
pattern=${1:?usage: ci-changed.sh REGEX}
out=${GITHUB_OUTPUT:-/dev/stdout}
base=${BASE_SHA:-}
case "$base" in
  "" | 0000000000000000000000000000000000000000) echo "run=true" >>"$out"; exit 0 ;;
esac
if ! git cat-file -e "$base^{commit}" 2>/dev/null; then
  echo "run=true" >>"$out"
  exit 0
fi
if git diff --name-only "$base" HEAD | grep -Eq "$pattern"; then
  echo "run=true" >>"$out"
else
  echo "run=false" >>"$out"
fi
