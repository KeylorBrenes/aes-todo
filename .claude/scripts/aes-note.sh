#!/usr/bin/env bash
# AES 2.1 — Adds a row to the orchestrator's pending notes, stamped with the REAL time (FL-009).
#
# Usage:
#   bash .claude/scripts/aes-note.sh finding "<phase / role>" "<finding>" "<type>" "<impact on AES>"
#   bash .claude/scripts/aes-note.sh failure "<agent / model>" "<symptom>" "<detected by>" "<[layer] proposed control>"   (all four)
#        The control starts with its layer (2.6, 00 §7): [lint] [type] [arch] [script] [test] [hook] — deterministic —
#        or [prose: <why it cannot be deterministic>]. A correction becomes code before it becomes a rule.
#   bash .claude/scripts/aes-note.sh stats       how many controls of docs/agent-failure-log.md are deterministic
#   bash .claude/scripts/aes-note.sh decision "<item ID>" "<question>" "<decision>" "<impact>"
#   bash .claude/scripts/aes-note.sh consolidate <ID>  (at close, on the close branch: moves the findings
#        into docs/harness-findings.md and the failures into docs/agent-failure-log.md, as FL-NNN entries;
#        decisions stay for the orchestrator, who numbers them D-NN in the item)
#   bash .claude/scripts/aes-note.sh clear <ID>  (empties the item's notes once they are consolidated at close)
#
# Each item has its own notes, in .aes/items/<ID>/ (2.6.5): several orchestrators can work at once, and
# consolidating one item no longer takes the other's rows. The item comes from AES_ITEM, else the branch
# (qa/<ID>, task/<ID>/…, spec/<ID>-…, chore/<ID>-…), else an ID in the first field ("US-004 TASK-002 /
# programmer"), else the only item reserved with aes-items.mjs. Without any, the note goes to .aes/ with a
# warning, and the first item to close takes it.
#
# Finding types: Confirmation · Friction · Agent failure · Control gap · Design · Cost · Improvement (in either
# language: they are written in the project's). Start of an item: aes-note.sh start <ID> <model>.
# Writes to .aes/ (ignored by git); consolidated into docs/ when the item closes. The table headers
# follow the project language (AES_LANG in .claude/aes.env: en or es).
set -euo pipefail

kind="${1:-}"; shift || true
root=$(git rev-parse --show-toplevel)
# The notes live in the main checkout's .aes/ (not in git), also when this runs in a worktree, such as the
# close's (2.6.3): there they were missing and the metrics row was copied by hand (aes-todo CH-009).
main=$(cd "$(git rev-parse --git-common-dir)/.." && pwd)
base_dir="$main/.aes"
mkdir -p "$base_dir"
id_re='(US|EN|BUG|CH|ST)-[0-9]{3,}'
item_of() {  # item_of <first field>: the item this note belongs to, or nothing
  local b
  if [[ -n "${AES_ITEM:-}" ]]; then printf '%s' "$AES_ITEM"; return; fi
  b=$(git rev-parse --abbrev-ref HEAD 2>/dev/null || true)
  if [[ "$b" =~ ^(qa|spec|chore|task|bug|hotfix)/($id_re) ]]; then printf '%s' "${BASH_REMATCH[2]}"; return; fi
  if [[ "${1:-}" =~ (^|[^A-Za-z0-9])($id_re)([^0-9]|$) ]]; then printf '%s' "${BASH_REMATCH[2]}"; return; fi
  local locks=("$base_dir"/locks/item-*)
  if [[ ${#locks[@]} -eq 1 && -d "${locks[0]}" ]]; then printf '%s' "${locks[0]##*/item-}"; return; fi
}
dir_for() {  # dir_for <item or nothing>
  if [[ -n "$1" ]]; then mkdir -p "$base_dir/items/$1"; printf '%s' "$base_dir/items/$1"
  else
    echo "aes-note: which item is this note for? Pass AES_ITEM=<ID> (or put the ID in the first field). Left in .aes/." >&2
    printf '%s' "$base_dir"
  fi
}
dir=$base_dir
now=$(date '+%Y-%m-%d %H:%M')
esc() { local s="${1//|/\\|}"; printf '%s' "${s//$'\n'/ }"; }
lang=""
[[ -f "$root/.claude/aes.env" ]] && lang=$(sed -nE 's/^AES_LANG="?(en|es).*/\1/p' "$root/.claude/aes.env" | sed -n 1p)
lang=${lang:-en}

header() { # $1 file, $2 English title|columns, $3 Spanish title|columns
  local spec; [[ $lang == es ]] && spec=$3 || spec=$2
  local title=${spec%%|*} cols=${spec#*|}
  [[ -s "$1" ]] || printf '# %s\n\n| %s |\n|---|---|---|---|---|\n' "$title" "${cols//;/ | }" > "$1"
}
row() { printf '| %s | %s | %s | %s | %s |\n' "$now" "$(esc "$1")" "$(esc "$2")" "$(esc "$3")" "$(esc "${4:-—}")" >> "$file"; }

# A finding's type in the project's language, whichever language the agent wrote it in (2.6.2: aes-todo's
# Spanish log had "Confirmation" and "Improvement" rows).
ftype() {
  local en es
  case "${1,,}" in
    confirmation|confirmación|confirmacion) en=Confirmation; es=Confirmación ;;
    friction|fricción|friccion) en=Friction; es=Fricción ;;
    "agent failure"|"fallo de agente") en="Agent failure"; es="Fallo de agente" ;;
    "control gap"|"hueco de control") en="Control gap"; es="Hueco de control" ;;
    design|diseño|diseno) en=Design; es=Diseño ;;
    cost|costo|coste) en=Cost; es=Costo ;;
    improvement|mejora) en=Improvement; es=Mejora ;;
    *) printf '%s' "$1"; return ;;
  esac
  if [[ $lang == es ]]; then printf '%s' "$es"; else printf '%s' "$en"; fi
}

case "$kind" in
  start)
    # The start note of an item (aes-cycle), written in the project's language.
    (( $# == 2 )) || { echo "Usage: aes-note.sh start <ID> <orchestrator's model>" >&2; exit 1; }
    dir=$(dir_for "$1"); file="$dir/findings-pending.md"
    header "$file" "Findings pending consolidation|Date and time;Phase / role;Finding;Type;Impact on AES" \
                   "Hallazgos pendientes de consolidar|Fecha y hora;Fase / rol;Hallazgo;Tipo;Impacto en AES"
    if [[ $lang == es ]]; then row "$1 inicio / orquestador" "Inicio; modelo $2" "Confirmación"
    else row "$1 start / orchestrator" "Start; model $2" "Confirmation"; fi ;;
  finding)
    (( $# >= 3 )) || { echo "Usage: aes-note.sh finding <phase/role> <finding> <type> [impact]" >&2; exit 1; }
    # AES_RECORD=lean (2.9.0): only what went wrong is recorded; a confirmation, a friction or an idea is not.
    if [[ "$(sed -nE 's/^AES_RECORD="?([a-z]+).*/\1/p' "$root/.claude/aes.env" 2>/dev/null | tail -n1)" == lean ]] \
       && ! grep -qiE 'fail|fallo|gap|brecha' <<< "$3"; then
      echo "AES_RECORD=lean: a \"$3\" finding is not recorded (only failures and control gaps)."; exit 0
    fi
    dir=$(dir_for "$(item_of "${1:-}")"); file="$dir/findings-pending.md"
    header "$file" "Findings pending consolidation|Date and time;Phase / role;Finding;Type;Impact on AES" \
                   "Hallazgos pendientes de consolidar|Fecha y hora;Fase / rol;Hallazgo;Tipo;Impacto en AES"
    row "$1" "$2" "$(ftype "$3")" "${4:-—}" ;;
  failure)
    dir=$(dir_for "$(item_of "${1:-}")"); file="$dir/failures-pending.md"
    # The four fields, always (2.3): with three, the control ended up under "Detected by" (aes-todo FL-008…FL-020).
    (( $# == 4 )) || { echo "Usage: aes-note.sh failure <agent/model> <symptom> <detected by> <proposed control>  (four fields; \"—\" if there is no control yet)" >&2; exit 1; }
    header "$file" "Agent failures pending consolidation|Date and time;Agent / model;Symptom;Detected by;Proposed control" \
                   "Fallos de agentes pendientes de consolidar|Fecha y hora;Agente / modelo;Síntoma;Detectado por;Control propuesto"
    layer_re='^\[(lint|type|arch|script|test|hook|prose: [^]]{8,})\]'
    if [[ "$4" != "—" && ! "$4" =~ $layer_re ]]; then
      echo "aes-note: the control starts with its layer: [lint] [type] [arch] [script] [test] [hook], or [prose: <why it cannot be deterministic>] (AES 00 §7). Prefer the deterministic ones: prose is copied and forgotten, a check is not." >&2
      exit 1
    fi
    row "$@" ;;
  stats)
    log="$root/docs/agent-failure-log.md"
    [[ -f "$log" ]] || { echo "No docs/agent-failure-log.md yet."; exit 0; }
    # Each entry is a "## FL-NNN" heading with a "Proposed control" (or "Control propuesto") line.
    total=$(grep -cE '^## FL-[0-9]+' "$log" || true)
    controls=$(grep -E '^- \*\*(Proposed control|Control propuesto|Control added|Control añadido):\*\*' "$log" || true)
    det=$(grep -cE '\[(lint|type|arch|script|test|hook)\]' <<< "$controls" || true)
    prose=$(grep -cE '\[prose' <<< "$controls" || true)
    untagged=$(( total - det - prose ))
    pct=0; (( total > 0 )) && pct=$(( det * 100 / total ))
    echo "Failure controls: $total — deterministic $det ($pct %), prose $prose, without a layer (before 2.6) $untagged."
    exit 0
    ;;
  decision)
    dir=$(dir_for "$(item_of "${1:-}")"); file="$dir/decisions-pending.md"
    (( $# >= 3 )) || { echo "Usage: aes-note.sh decision <ID> <question> <decision> [impact]" >&2; exit 1; }
    header "$file" "Decisions pending transcription to the item|Date and time;Item;Question;Decision;Impact" \
                   "Decisiones pendientes de transcribir a la historia|Fecha y hora;Historia;Pregunta;Decisión;Impacto"
    row "$@" ;;
  consolidate)
    # 2.1: transcribing notes is mechanical, so a script does it, not a role (09 §7). Run it in the
    # close branch's worktree: the notes are read from the main checkout's .aes/ (AES_NOTES_DIR overrides it).
    id=${1:?Usage: aes-note.sh consolidate <ID>}
    src=${AES_NOTES_DIR:-$base_dir/items/$id}
    # Notes written before 2.6.5, or without an item, are in .aes/ itself: the first close takes them.
    legacy=$base_dir; [[ -n "${AES_NOTES_DIR:-}" ]] && legacy=""
    hf="$root/docs/harness-findings.md"; ff="$root/docs/agent-failure-log.md"
    # Rows without an item are moved into this item's notes (as *.legacy), so the next close does not take
    # them again and "clear <ID>" removes them.
    rows() {
      local f l="${legacy:+$legacy/$(basename "$1")}"
      if [[ -n "$l" && -f "$l" ]]; then mkdir -p "$src"; cat "$l" >> "$1.legacy"; rm -f "$l"; fi
      for f in "$1" "$1.legacy"; do [[ -f "$f" ]] && grep -E '^\| [0-9]{4}-' "$f"; done; true
    }
    insert_rows() { # $1 file, $2 heading regex, $3 rows: after the last row of the table under the heading
      local tmp; tmp=$(mktemp)
      # Rows through the environment: awk -v would turn the escaped pipes (\|) into |.
      if ! AES_ROWS="$3" awk -v re="$2" '
        { line[NR] = $0 }
        END {
          h = 0; for (i = 1; i <= NR; i++) if (line[i] ~ re) { h = i; break }
          if (h == 0) { for (i = 1; i <= NR; i++) print line[i]; exit 2 }
          t = h + 1; while (t <= NR && line[t] !~ /^\|/) t++
          while (t <= NR && line[t] ~ /^\|/) t++
          for (i = 1; i < t; i++) print line[i]
          print ENVIRON["AES_ROWS"]
          for (i = t; i <= NR; i++) print line[i]
        }' "$1" > "$tmp"; then
        rm -f "$tmp"; echo "No table under $2 in ${1#"$root"/}." >&2; return 1
      fi
      mv "$tmp" "$1"
    }
    f_rows=$(rows "$src/findings-pending.md")
    if [[ -n "$f_rows" ]]; then
      [[ -f "$hf" ]] || { echo "docs/harness-findings.md does not exist." >&2; exit 1; }
      insert_rows "$hf" '^## (Log|Registro)' "$f_rows"
      echo "Findings: $(grep -c . <<< "$f_rows") rows → docs/harness-findings.md"
    fi
    x_rows=$(rows "$src/failures-pending.md")
    if [[ -n "$x_rows" ]]; then
      [[ -f "$ff" ]] || { echo "docs/agent-failure-log.md does not exist." >&2; exit 1; }
      n=$( { grep -oE '^## FL-[0-9]+' "$ff" || true; } | grep -oE '[0-9]+' | sort -n | tail -n1 || true); n=$((10#${n:-0}))
      while IFS= read -r r; do
        IFS='|' read -r _ when agent symptom detected control _ <<< "$r"
        n=$((n + 1)); trim() { sed -E 's/^ +| +$//g' <<< "$1"; }; when=$(trim "$when")
        if [[ $lang == es ]]; then
          printf '\n## FL-%03d — %s\n- **Agente / harness / modelo:** %s\n- **Tarea / historia:** %s\n- **Síntoma:** %s\n- **Detectado por:** %s\n- **Causa probable:** —\n- **Control propuesto:** %s\n- **Aprobado por / fecha:** —\n- **Verificado en:** —\n' \
            "$n" "$(trim "${when%% *}")" "$(trim "$agent")" "$id" "$(trim "$symptom")" "$(trim "$detected")" "$(trim "$control")" >> "$ff"
        else
          printf '\n## FL-%03d — %s\n- **Agent / harness / model:** %s\n- **Task / story:** %s\n- **Symptom:** %s\n- **Detected by:** %s\n- **Probable cause:** —\n- **Proposed control:** %s\n- **Approved by / date:** —\n- **Verified in:** —\n' \
            "$n" "$(trim "${when%% *}")" "$(trim "$agent")" "$id" "$(trim "$symptom")" "$(trim "$detected")" "$(trim "$control")" >> "$ff"
        fi
      done <<< "$x_rows"
      echo "Failures: $(grep -c . <<< "$x_rows") entries → docs/agent-failure-log.md (up to FL-$(printf '%03d' "$n"))"
    fi
    [[ -s "$src/decisions-pending.md" ]] && echo "Decisions pending in ${src#"$main"/}/decisions-pending.md: the orchestrator writes them as D-NN in the item."
    [[ -n "$legacy" && -s "$legacy/decisions-pending.md" ]] && echo "Decisions without an item in .aes/decisions-pending.md: check whether they are this item's."
    [[ -z "$f_rows$x_rows" ]] && echo "Nothing to consolidate."
    exit 0 ;;
  clear)
    # Run by the human (or the orchestrator) after the close PR is merged: the notes are already
    # consolidated in docs/. Not a role's job (09 §7).
    if [[ -n "${1:-}" ]]; then rm -rf "$base_dir/items/$1"; echo "Notes of $1 cleared ($now)."
    else
      rm -f "$base_dir/findings-pending.md" "$base_dir/failures-pending.md" "$base_dir/decisions-pending.md"
      echo "Notes without an item in .aes/ cleared ($now). An item's: aes-note.sh clear <ID>."
    fi
    exit 0 ;;
  *)
    echo "Usage: aes-note.sh start|finding|failure|decision|consolidate|stats|clear ..." >&2; exit 1 ;;
esac
echo "Noted in ${file#"$main"/} ($now)"
