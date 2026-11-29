# PUSULA — FINANCE02-B1 implementation and acceptance

- Date: 2026-11-29
- Status: **PARTIAL / IN_PROGRESS**
- Repository: `akinarslan/muhasebe-saas`
- Worktree: `C:\Users\tb\Desktop\muhasebe-saas\.data\finance02`
- Branch: `feat/finance02-a-20261128`

## Result

The additive M021 candidate and the B1 invoice lifecycle passed the disposable
PostgreSQL acceptance. The acceptance preserved the existing canonical journal,
posting, allocation, and invoice identities; invoice approval created one
canonical K4 expense, the existing K3 payment path allocated one payment, and
a reversal restored the as-of invoice balance. No second ledger was added.

This is not full FINANCE02-B1 acceptance. The B1-specific real Chrome/restart
workflow, cash-versus-credit UI acceptance, partial supplier payment scenarios,
and B1 performance baseline remain incomplete or NOT_RUN. The prior
FINANCE02-A acceptance remains historical local baseline evidence only.

## B1 criteria

| Criterion | Result | Evidence / limitation |
|---|---|---|
| B1.1 Dynamic category history | PASS for exercised scenarios | Category seed/edit/history and immutable category snapshot passed; sensitive category safeguards remained active. |
| B1.2 Expense economics | PARTIAL | The approved credit invoice and canonical K4 expense were exercised. A complete cash/credit UI matrix was not run. |
| B1.3 Draft invoice edit | PASS | Draft create/edit replay and stale-version rejection passed. |
| B1.4 Approval | PASS for exercised scenarios | Real TOTP step-up and concurrent idempotent approval produced one canonical K4 expense. |
| B1.5 Supplier payments | PARTIAL | One full payment through the existing K3 path allocated once; reversal restored the balance. Partial-payment variations were not run in this B1 scenario. |
| B1.6 Local PostgreSQL economics/security | PASS for this acceptance | Disposable PG18.6, M001–M021 history, 192 checks, fixture stopped. |
| B1.7 Additive migration/RLS | PASS for this acceptance | M021 upgrade/re-entry and preservation checks passed; M001–M020 file bytes match `origin/main`. |
| B1.8 Finance UI/personnel separation | PARTIAL | Regression/UI tests passed; B1-specific Chrome interaction was not exercised. |
| B1.9 Real Chrome/restart | NOT_RUN for B1 | This `--finance02-b1` run does not launch the B1 browser flow. Prior M020 Chrome evidence is not substituted. |
| B1.10 Regression/build/audits/performance | PARTIAL | Tests, TypeScript, ESLint, offline Prisma, production build, and dependency audits passed. B1-specific performance budgets and human acceptance are NOT_RUN. |

## PostgreSQL acceptance

Command:

```powershell
Set-Location 'C:\Users\tb\Desktop\muhasebe-saas\.data\finance02'
node --require ./scripts/testing/local-network-only.cjs --conditions=react-server --import tsx ./scripts/db/verify-r2-local.ts --approve-local-fixture --finance02-b1
```

Latest result: **PASS**, scenario `db02`, 192 checks, `stopped=true`, no
reported error. Detailed machine-readable evidence is in
`PUSULA_FINANCE02_B1_POSTGRES_20261129.json`.

The executed B1 checks include:

- M021 additive upgrade preserved the canonical ledger and invoice identities.
- Real TOTP step-up, editable draft idempotency, and stale-version denial.
- Concurrent invoice approval remained idempotent and produced one K4 posting
  with an immutable category snapshot.
- The existing payment path created one 156.00 allocation and the invoice
  became paid as of its service period.
- Reversing that payment restored the outstanding 156.00 balance.

Two failed attempts were retained as history, not treated as acceptance:

1. A duplicate `K3:OPEN:<fund>` source key showed the fixture was trying to
   open a fund that already had an opening. The test now uses the existing
   canonical cash fund rather than creating a second opening event.
2. The next attempt reached payment/allocation, then queried a hard-coded
   December period even though the synthetic invoice used the fixture's current
   period. The B1 assertions now query the invoice's actual service period.

M001–M020 were not edited: all 20 migration SQL file hashes match the
`origin/main` blobs. The M021 migration SQL SHA-256 is
`e891aef10da71ae093bf209be53fb4b851934fb3663e204c5b55e94230618966`.
The M021 acceptance reported equal before/after preservation counts and hashes
for the legacy and financial rows it fingerprints. This is disposable local
acceptance, not permission to migrate a live database.

## Migration inventory safeguards

The full Vitest run initially exposed 27 failures in stock/backup migration
inventory tests because M018–M021 were not in those tools' reviewed source
inventory. The inventory now pins the exact hashes of the known successor
migrations. Stock migration checks still accept only its original M001–M016
scope; backup source profiles still return only their explicitly supported
M001–M015/017 prefixes and reject newer database histories. No cloud, restore,
or migration-application gate was removed.

After this update, the focused stock/backup guard tests passed 49/49 and the
full suite passed 77 files / 792 tests.

## Validation

| Check | Result |
|---|---|
| Disposable PostgreSQL B1 acceptance | PASS — 192 checks; fixture stopped |
| Focused stock/backup migration guard tests | PASS — 4 files / 49 tests |
| Full Vitest suite | PASS — 77 files / 792 tests |
| TypeScript (`validate-finance02-a.mjs tsc`) | PASS |
| Full repository ESLint (`npm run lint`) | PASS |
| Offline Prisma Client generation | PASS — Prisma Client 7.10.1; no env files or datasource |
| Secrets-free Next.js 16.4.6 Webpack production build | PASS |
| Full `npm audit` | PASS — 0 vulnerabilities |
| Production `npm audit --omit=dev` | PASS — 0 vulnerabilities |
| Committed diff whitespace check | PASS with `core.whitespace=cr-at-eol`; default Git flags only M021 CRLF line endings (576 lines), not trailing spaces |
| GitHub Actions | One active workflow, `pusula-close-only`; manual `workflow_dispatch` only, no push trigger |
| GitHub deployments API | Empty result |
| Repository deployment config | No Vercel/Netlify/Fly/Render/Wrangler/Docker deployment config found |

Disk remained above the 3 GB stop threshold (14.99 GB free at the latest
measurement). No new dependency installation or `node_modules` copy was made.
The deployment review found no repository or GitHub-recorded auto-deployment
trigger; external provider settings are not visible from this worktree.

## Changed files

- B1 schema/migration and local acceptance: `prisma/schema.prisma`,
  `prisma/migrations/202611290021_finance02_b1_expense_lifecycle/migration.sql`,
  `scripts/db/local-r2-setup.ts`, `scripts/db/verify-people-app.ts`,
  `scripts/db/verify-r2-local.ts`.
- Migration safety inventories: `scripts/backup/source-profile.ts`,
  `scripts/backup/source-profile-pins.json`, `scripts/stock/migrate.ts`,
  `tests/backup-release-profile.test.ts`.
- Product and contracts: `src/components/cloud-desk.tsx`,
  `src/components/expense-desk.tsx`, `src/components/finance-desk.tsx`,
  `src/components/people-panel.tsx`, `src/lib/cloud/expense-contracts.ts`,
  `src/lib/people-contracts.ts`,
  `src/server/cloud/business/accounting/accounts.ts`,
  `src/server/cloud/business/accounting/expenses.ts`,
  `src/server/cloud/business/people.ts`.
- Regression tests: `tests/finance-ui-reads.test.ts`,
  `tests/finance-workspace.test.tsx`, `tests/people-contracts.test.ts`.
- Handoff/acceptance: `AGENTS.md`, `ROADMAP.md`, `TASK_STATE.md`,
  `LAST_REPORT.md`, and this report. The PostgreSQL JSON acceptance is retained
  beside this report.

Excluded and preserved: modified
`reports/PUSULA_FINANCE02_A_GET_BUDGETS_PHASE1_20261128.json` and
`reports/PUSULA_FINANCE02_A_GET_BUDGETS_PHASE2_20261128.json`; untracked
`reports/PUSULA_FINANCE02_B_IMPLEMENTATION_20261128.md`,
`reports/PUSULA_LAST_REPORT_BEFORE_FINANCE02_A_MAIN_20261128.md`,
`reports/PUSULA_LAST_REPORT_BEFORE_FINANCE02_A_ROOT_20261128.md`,
`reports/PUSULA_LAST_REPORT_BEFORE_FINANCE02_B1_20261129.md`,
`reports/PUSULA_PHASE1_B_20261126.json`, and
`reports/PUSULA_PHASE2_B_20261126.json`.
Secrets, environment files, real customer/personnel/financial data, PostgreSQL
data directories, `node_modules`, `.next`, and disposable fixture/runtime logs
are excluded.

## Delivery and scope

The 27-file B1 source/test/report package was committed as
`d279ccd723615ea037655c5ae461a6fac7d0fab2`
(`feat(finance02-b1): add invoice lifecycle candidate`) and pushed by
fast-forward to `origin/main`. Immediately after the source push, `git rev-parse
HEAD` and `git ls-remote origin refs/heads/main` both returned
`d279ccd723615ea037655c5ae461a6fac7d0fab2`. The separate dirty repository-root
checkout was untouched. This report/handoff synchronization is a separate
documentation-only push: `15ba9a7ed12bb5902d2859f67d35ad9d429d6f30`
(`docs(pusula): record FINANCE02-B1 delivery`). Its post-push local/remote SHA
equality passed.

Pre-push review found one manual `pusula-close-only` GitHub Actions workflow
with no push trigger, an empty public deployments API result, and no deployment
configuration in the repository. External provider settings are not visible.
No live Neon access, migration, deployment, actual business data, backup/restore,
or closer workflow was used.

FINANCE02-B1 remains **PARTIAL / IN_PROGRESS**. FINANCE02-B2/B3/B4/C/D were not
started. Next: complete B1-specific real Chrome/restart and cash/credit plus
partial-payment coverage, then reassess release readiness. Do not equate this
local PostgreSQL pass with production or human acceptance.
