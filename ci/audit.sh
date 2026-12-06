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

# npm: each folder with a tracked package-lock.json.
# aes-todo: audita src/web y tests/acceptance. Quedan fuera los lockfiles de .claude/ (skills de terceros
# copiadas: no son dependencias del producto).
while IFS= read -r lock; do
  dir=$(dirname "$lock")
  echo "== npm audit --audit-level=$level ($dir)"
  if ! npm audit --prefix "$dir" --audit-level="$level"; then status=1; fi
done < <(git ls-files -- '*package-lock.json' | grep -vE '(^|/)node_modules/|^\.claude/' || true)

# Rust: el servidor, si tiene lockfile.
if git ls-files --error-unmatch src/server/Cargo.lock >/dev/null 2>&1; then
  echo "== cargo audit (src/server)"
  if ! (cd src/server && cargo audit); then status=1; fi
fi

exit $status
