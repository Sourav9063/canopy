#!/bin/sh
# Runs every scenario against the built plugin, four at a time, and lists failures.
cd "$(dirname "$0")/../.." && mkdir -p test/e2e/out
printf '%s\n' "edit" "scm" "replay" "feel type" "feel mouse" "more remote" "more conflict" "more merge" "more lines" "more narrow" "more ask" "search" "keep" "text" "vim" "preview" |
  xargs -P "${JOBS:-4}" -I{} sh -c 'set -- {}; .venv/bin/python test/e2e/$1.py $2 > "test/e2e/out/$1$2.txt" 2>&1; echo "$1 $2: $(grep -c ^PASS "test/e2e/out/$1$2.txt") passed, $(grep -cE "^FAIL|^Traceback" "test/e2e/out/$1$2.txt") failed"'
.venv/bin/python test/e2e/feel.py speed | grep -E '^(cursor|typing|PASS|FAIL)'
