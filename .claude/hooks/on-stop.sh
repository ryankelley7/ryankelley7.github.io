#!/bin/bash
# .claude/hooks/on-stop.sh

# Only do this in a cloud session
[ "$CLAUDE_CODE_REMOTE" = "true" ] || exit 0
cd "$CLAUDE_PROJECT_DIR" || exit 2

# One hash for all the files as they are now. A commit doesn't change it, and ignored files don't count
files=$(export GIT_INDEX_FILE=/tmp/check.index; { git read-tree HEAD && git add -A && git write-tree; } 2> /dev/null)

# These files passed before, here or in CI on main, so there's nothing new to check
if [ -n "$files" ] && { cat /tmp/check.passed; git rev-parse "origin/main^{tree}"; } 2> /dev/null | grep -qx "$files"; then
  rm -f /tmp/check.tries; exit 0
fi

# Your checks pass, so Claude can stop
if bash scripts/check.sh > /tmp/check.log 2>&1 < /dev/null; then
  echo "$files" > /tmp/check.passed
  rm -f /tmp/check.tries; exit 0
fi

# Still failing after three tries, so let Claude stop
echo try >> /tmp/check.tries
if [ "$(wc -l < /tmp/check.tries)" -gt 3 ]; then
  rm -f /tmp/check.tries
  echo '{"systemMessage": "scripts/check.sh is still failing after three tries"}'
  exit 0
fi

# Show Claude what failed, and send it back
echo "scripts/check.sh failed:" >&2
tail -n 80 /tmp/check.log | tail -c 8000 >&2
echo "If a check is wrong or you can't reach something, don't work around it. Say what's blocking you." >&2
echo "Checks failed"
exit 2
