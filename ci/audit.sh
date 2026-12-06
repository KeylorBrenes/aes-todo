#!/usr/bin/env bash
# AES — The project's dependency audit (standard/07 §5), stack-specific like validate.sh: adapt it.
#
# The workflow runs it on every PR, but it only BLOCKS when the PR changes dependency manifests or
# lockfiles, and in a release (dev → main). On any other PR a failure is a warning: a new advisory in the
# registry is not caused by that PR, and blocking it stopped unrelated work in aes-todo (CH-002, 2.4).
# The weekly audit (.github/workflows/aes-audit.yml) runs it on dev and opens an issue, so advisories
# are found before they reach a PR; the fix is a T0 maintenance item (04 §10).
#
# Exit 0 = no vulnerabilities at the project's level; any other code = there are.
# AES_AUDIT_LEVEL: the minimum severity that fails (high by default).
set -uo pipefail
cd "$(git rev-parse --show-toplevel)" || exit 2
level="${AES_AUDIT_LEVEL:-high}"
status=0

# A missing tool for a lockfile the project has is a failure, never a silent skip: a green audit that
# audited nothing is worse than a red one (2.4.1, aes-todo CH-004).
need() {  # need <command> <what it audits>
  command -v "$1" >/dev/null 2>&1 && return 0
  echo "::error::$1 is not installed, and the project has $2. Install it in the STACK section of aes.yml AND of aes-audit.yml."
  status=1; return 1
}

# The product's lockfiles only: .claude/ holds AES's own skills (third-party, vendored), which the
# project cannot fix (2.4.1). The ^ also excludes a root-level node_modules/.
lockfiles() { git ls-files -- "$1" | grep -vE '(^|/)node_modules/|^\.claude/|^\.opencode/' || true; }

# npm: each folder with a tracked package-lock.json.
while IFS= read -r lock; do
  dir=$(dirname "$lock")
  need npm "$lock" || continue
  echo "== npm audit --audit-level=$level ($dir)"
  if ! npm audit --prefix "$dir" --audit-level="$level"; then status=1; fi
done < <(lockfiles '*package-lock.json')

# aes-todo: sin ejemplo .NET (el proyecto es Rust + web).

# Rust: each tracked Cargo.lock (the server may live in a folder, e.g. src/server). cargo-audit must be
# installed by both workflows (taiki-e/install-action, tool: cargo-audit).
while IFS= read -r lock; do
  need cargo-audit "$lock" || continue
  echo "== cargo audit ($lock)"
  cargo audit --file "$lock" || status=1
done < <(lockfiles '*Cargo.lock')

exit $status
