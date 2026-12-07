#!/usr/bin/env bash
# AES — Records the verifier's result on a task PR's commit (2.7, standard/07 §10): the commit status
# "aes/verifier". With the approval as the acceptance and the merge automatic, an approval given before the
# verifier's PASS must not merge the task (06 §8): aes-flow.yml turns automatic merge on for a task PR only
# when its commit has "aes/verifier" = success, and does it by itself when the PASS comes after the approval.
#
# The orchestrator runs it right after publishing the report on the PR (aes-cycle 4.7), with the agents'
# identity (agent-gh.sh). The status belongs to the commit the verifier checked: a new commit of the PR's own
# needs a new verification; bringing dev in does not (aes-own-diff.sh).
#
# Usage: bash .claude/scripts/aes-verified.sh <PR number> [--fail] [--sha <commit verified>]
set -euo pipefail
pr=${1:?Usage: aes-verified.sh <PR number> [--fail] [--sha <commit>]}; shift
state=success; sha=""
while (( $# )); do
  case "$1" in
    --fail) state=failure ;;
    --sha) sha=$2; shift ;;
    *) echo "Unknown option: $1" >&2; exit 2 ;;
  esac
  shift
done
root=$(cd "$(git rev-parse --git-common-dir)/.." && pwd)
gh() { bash "$root/.claude/scripts/agent-gh.sh" "$@"; }
slug=$(git -C "$root" remote get-url origin | sed -nE 's#.*github\.com[:/]([^/]+/[^/.]+)(\.git)?$#\1#p')
[[ -n "$sha" ]] || sha=$(gh api "repos/$slug/pulls/$pr" --jq .head.sha)
if [[ $state == success ]]; then desc="PASS: the verifier's report is on the PR"; else desc="FAIL: see the verifier's report on the PR"; fi
gh api "repos/$slug/statuses/$sha" -f state="$state" -f context=aes/verifier -f description="$desc" \
  -f target_url="https://github.com/$slug/pull/$pr" --silent
echo "aes/verifier = $state on ${sha:0:7} (#$pr)."
