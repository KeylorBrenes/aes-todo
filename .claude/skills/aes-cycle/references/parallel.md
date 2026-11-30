# Experiments in parallel (2.3, EXPERIMENTAL)

Two experiments, **off** by default. Do not turn them on until the human says the 2.3 integration rules (a regression that stays green on `qa/`, integration groups, worktrees, budgets) worked in a normal story. Each one is measured against a normal story of the same size: wall-clock, tokens and cost per role (`bash .claude/scripts/aes-oc.sh report <ID>` for OpenCode; the session's usage panel for Claude), FAIL cycles and your own time coordinating. Record the result in the retrospective and as a finding.

## A. Several QA agents on one story (`AES_PARALLEL_QA=N`, N ≥ 2)

Like a department that splits the work: each agent receives **only** its criteria.

1. In step 2.1 of the cycle, split the criteria into N groups of similar size, by screen or by API route, so that each group writes **its own test files** (for example `tests/acceptance/us-004-api.spec.ts` and `tests/acceptance/us-004-ui.spec.ts`). Two groups never write the same file. Shared fixtures are not touched by a group: if one needs a change, it goes first, alone.
2. One branch per group, from `qa/<ID>` once the story and the plan are committed: `qa/<ID>.g1`, `qa/<ID>.g2` (never pushed; CI does not run them).
3. Delegate **Q1** to each one in the background, with the same story and contract and, in addition: "Only the criteria AC-NN…; only the files <list>". Each one gets its own worktree, report and cost record.
4. When all have finished: merge each group into `qa/<ID>` (merge commits, in its worktree), and check RED **once** for the whole item (step 2.3). A conflict means the groups shared a file: a finding.
5. Close the group worktrees and delete the local branches.

What to watch: whether each agent's smaller context gives better tests (fewer Q2 rounds) or worse ones (inconsistency between groups: two styles, duplicated helpers), and how much the fixed start of each agent adds.

## B. Several orchestrators, one item each (`AES_PARALLEL_ITEMS=1`)

Like several developers, each on what does not depend on the others. Each orchestrator is its own Claude Code session in the same repository, and still works on **one** item.

1. At session start: `node .claude/scripts/aes-items.mjs` lists the items that are free (their "Requires" are accepted and nobody has them). Take one with `node .claude/scripts/aes-items.mjs claim <ID>`; at close, `release <ID>`.
2. What two "independent" items still share, and the rules for each:
   - **The backlog and the close documents** (`docs/backlog.md`, the catalogue, the findings, the profile): each item changes them only at its close, in a small PR that first brings in `dev` (merge). Do not reorder or rewrite other items' rows.
   - **Migrations:** a new migration takes a **timestamp** version, not the next number (`sqlx migrate add` already does it); the guard fails on a repeated version.
   - **Decisions that affect the whole project** (an error format, a convention): before deciding one, read the other open item's decisions (`git log origin/qa/<other>` and its PR). A cross-item one becomes an ADR, proposed to the human, not decided by one orchestrator alone.
   - **The machine:** the servers lock already makes acceptance runs take turns; builds add up.
   - **`dev` red stops everybody:** one item's broken regression blocks the other's merges. That is why rule 03 §8 (regression green on `qa/`) is a precondition of this experiment.
   - **The human:** two items mean twice the PRs and questions. Put the item ID at the start of every message to them.
3. The stabilization gate stays per item; an open Medium defect from one item does not stop the other one's tasks, but it does stop both from starting a new item.

What to watch: wall-clock per item and for the pair, merge conflicts in shared documents, contradictory decisions, and the human's waiting queue.
