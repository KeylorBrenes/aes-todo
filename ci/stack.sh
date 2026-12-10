#!/usr/bin/env bash
# AES — The project's stack adapter (standard/05 §14, 2.5). The ONLY place that knows the stack.
#
# AES's scripts and workflows know no language: they call this adapter. The orchestrator writes it at
# inception with the aes-stack skill (recipes in .claude/skills/aes-stack/references/ecosystems.md) and
# changes it, in a spec/ PR, before the first code of a new ecosystem or language arrives. ci/stack-check.sh
# (AES) fails CI if the repository contains an ecosystem or a language this file does not declare, if a
# declared package ecosystem has no audit, or if a declared tool is missing: the stack never fails open.
#
# Contract:
#   ECOSYSTEMS    the package managers in use (ids of ci/ecosystems.tsv, kind pkg)
#   LANGUAGES     the source languages in use (ids, kind lang)
#   TOOLS         the commands the functions below need (checked by stack-check.sh and aes-doctor.sh)
#   <eco>_audit   one per ecosystem: receives the tracked files of that ecosystem (manifests and
#                 lockfiles) as arguments; exit ≠ 0 if there are vulnerabilities at AES_AUDIT_LEVEL
#   stack_validate  build, lint and tests of everything (what `bash ci/validate.sh` runs)
#   stack_quick   optional: the quick checks of each commit, no tests (ci/aes-each-commit.sh)
#   stack_setup   optional: local installs a fresh clone needs (npm ci…). CI installs runtimes with
#                 .github/actions/aes-stack (the same action in aes.yml and aes-audit.yml)
#
# Libraries and frameworks inside an ecosystem (Material UI, Ant Design, Rails, Expo…) change nothing
# here: the ecosystem's validate and audit already cover them.
#
# Usage: bash ci/stack.sh validate | quick | audit | setup | declared | tools | functions
set -uo pipefail
cd "$(git rev-parse --show-toplevel)" || exit 2

# ---------- The project's declaration: Rust (src/server) + React (src/web) + Playwright (tests/acceptance) ----------
# aes-todo, CH-006 (AES 2.5.0): ported from the old ci/validate.sh and ci/audit.sh, and the STACK steps of
# aes.yml and aes-audit.yml (now .github/actions/aes-stack).
ECOSYSTEMS=(npm cargo)
# sql: the migrations of src/server/migrations are applied by the server's tests (cargo test, stack_validate).
LANGUAGES=(rust typescript javascript sql)
TOOLS=(node npm cargo cargo-audit)

# npm: each folder with a lockfile (src/web, tests/acceptance). They arrive as arguments: manifests and lockfiles.
npm_audit() {
  local f status=0
  for f in "$@"; do
    [[ "$f" == *package-lock.json ]] || continue
    echo "== npm audit --audit-level=${AES_AUDIT_LEVEL:-high} ($(dirname "$f"))"
    npm audit --prefix "$(dirname "$f")" --audit-level="${AES_AUDIT_LEVEL:-high}" || status=1
  done
  return $status
}

# cargo: each tracked Cargo.lock (src/server). cargo-audit is installed by .github/actions/aes-stack.
cargo_audit() {
  local f status=0
  for f in "$@"; do
    [[ "$f" == *Cargo.lock ]] || continue
    echo "== cargo audit ($f)"
    cargo audit --file "$f" || status=1
  done
  return $status
}

stack_setup() {
  local f
  for f in $(git ls-files -- '*package-lock.json' | grep -vE '(^|/)node_modules/|^\.claude/|^\.opencode/'); do
    npm ci --prefix "$(dirname "$f")" --no-audit --no-fund
  done
}

# A new migration's version is its UTC date and time, never the next number by hand (CH-020). The first
# three are already applied and keep their names.
check_migrations() {
  local f name status=0
  for f in src/server/migrations/*; do
    name=${f##*/}
    case "$name" in 0001_init.sql|0002_account.sql|0003_login_attempts.sql) continue ;; esac
    [[ "$name" =~ ^20[0-9]{2}(0[1-9]|1[0-2])(0[1-9]|[12][0-9]|3[01])([01][0-9]|2[0-3])([0-5][0-9]){2}_[a-z0-9_]+\.sql$ ]] && continue
    echo "FAIL [migrations] $f: its name must be YYYYMMDDHHMMSS_description.sql (UTC date and time)."
    status=1
  done
  return $status
}

# The domain layer knows neither Axum nor SQLx (CH-020). Comments may mention them.
check_layers() {
  local hits
  hits=$(grep -rnwE 'axum|sqlx' --include='*.rs' src/server/src/domain | grep -vE '^[^:]+:[0-9]+:[[:space:]]*//')
  [[ -z "$hits" ]] && return 0
  echo "FAIL [layers] src/server/src/domain must not depend on Axum or SQLx:"
  echo "$hits"
  return 1
}

# The quick checks (2.12.0): seconds and no tests, that every commit must pass on its own.
# ci/aes-each-commit.sh runs it before each commit and over a branch; stack_validate starts with it.
# First the rules about the code (aes-harness, item 7), then format, lint (clippy, ESLint and Prettier)
# and typecheck. Clippy instead of `cargo check`: it type-checks too, and validate needs it anyway.
stack_quick() {
  bash ci/aes-comment-width.sh 100 src || return 1
  if [[ -f src/server/Cargo.toml ]]; then
    check_migrations && check_layers \
      && cargo fmt --check --manifest-path src/server/Cargo.toml \
      && cargo clippy --manifest-path src/server/Cargo.toml --all-targets --locked -- -D warnings \
      || return 1
  fi
  if [[ -f src/web/package.json ]]; then
    { [[ -d src/web/node_modules ]] || npm --prefix src/web ci --no-audit --no-fund; } \
      && npm --prefix src/web run lint \
      && npm --prefix src/web run typecheck \
      || return 1
  fi
}

stack_validate() {
  # One block per part of the product. Every command that exists must pass; none is optional in silence.
  # The quick checks first: they fail in seconds, before the tests.
  stack_quick || return 1
  if [[ -f src/server/Cargo.toml ]]; then
    cargo test --manifest-path src/server/Cargo.toml --locked || return 1
  fi
  if [[ -f src/web/package.json ]]; then
    npm --prefix src/web test && npm --prefix src/web run build || return 1
  fi
}
# ---------- end of the project's declaration ----------

# Below: the contract's mechanics. Do not adapt.
files_of() {  # the tracked files of a package ecosystem, by ci/ecosystems.tsv
  local re
  re=$(awk -F'\t' -v id="$1" '$1 == id && $2 == "pkg" { print $3 }' ci/ecosystems.tsv)
  [[ -n "$re" ]] || return 0
  git ls-files | grep -E "$re" | grep -vE '(^|/)node_modules/|^\.claude/|^\.opencode/|^\.aes/' || true
}

case "${1:-}" in
  validate) stack_validate ;;
  setup) declare -F stack_setup >/dev/null && stack_setup ;;
  quick) if declare -F stack_quick >/dev/null; then stack_quick; else echo "no stack_quick"; fi ;;
  audit)
    status=0
    for eco in "${ECOSYSTEMS[@]}"; do
      if ! declare -F "${eco}_audit" >/dev/null; then
        echo "::error::ci/stack.sh declares the ecosystem $eco but has no ${eco}_audit: an ecosystem without an audit is never green (AES 05 §14)."
        status=1; continue
      fi
      mapfile -t files < <(files_of "$eco")
      (( ${#files[@]} )) || { echo "== $eco: no files of it in the repository"; continue; }
      "${eco}_audit" "${files[@]}" || status=1
    done
    exit $status ;;
  declared) echo "ecosystems: ${ECOSYSTEMS[*]}"; echo "languages: ${LANGUAGES[*]}" ;;
  tools) printf '%s\n' "${TOOLS[@]}" ;;
  functions) declare -F | awk '{ print $3 }' ;;
  *) sed -n '2,25p' "$0" >&2; exit 2 ;;
esac
