# Backend automated tests

## Running

Run from `server/`:

- `npm test` — run every backend test once and exit with the test status
- `npm run test:unit` — isolated unit tests that do not connect to MongoDB
- `npm run test:integration` — Supertest/HTTP tests against ephemeral MongoDB instances
- `npm run test:watch` — local watch mode

Tests use synthetic data only. `tests/setup/env.ts` sets safe test environment values before
application modules load, and each integration file starts its own `mongodb-memory-server`
instance on a dynamically allocated local port. Tests never load development or production
credentials. Each integration file clears collections between tests and stops MongoDB and
connections during teardown. Process-level tests spawn isolated child servers, use dynamic
ports, and force-kill children in `finally` blocks if graceful shutdown fails.

Fixtures create explicit workspaces and workspace-scoped users/leads. No fixture relies on legacy
unscoped records except tests that deliberately verify those records are rejected.

## Layout

- `tests/unit/` — environment validation and log redaction
- `tests/integration/auth.integration.test.ts` — workspace registration, login, token validation, role changes, local admin script, legacy registration disabling
- `tests/integration/workspace.integration.test.ts` — workspace registration cleanup, workspace membership rejection, cross-workspace isolation, sales assignment isolation, scoped search/filter/pagination/CSV, metadata protection
- `tests/integration/rate-limit.integration.test.ts` — production-default login and workspace registration limiters
- `tests/integration/leads.integration.test.ts` — workspace-scoped CRUD, role permissions, validation, pagination, sorting, filtering, literal search
- `tests/integration/csv.integration.test.ts` — CSV headers, quoting, filtering, formula neutralization, row cap
- `tests/integration/reliability.integration.test.ts` — health, readiness, HTTP error envelopes
- `tests/integration/process.integration.test.ts` — startup env failure, graceful SIGTERM shutdown, database-unavailable responses
- `tests/helpers/` — database lifecycle, workspace/user/lead fixture factories, CSV parser, API envelope assertions, child-process helpers

Rate-limit tests live in a dedicated file so each limiter starts with fresh in-memory state while
using the unchanged production limits. Limiter state is not reset or weakened for tests.

## Phase 4A intentional contract changes

- `POST /api/auth/register` is disabled (`410 Gone`) because unscoped public sales registration is
  no longer permitted. Public registration now uses `POST /api/auth/register-workspace`, which
  creates a workspace and its administrator.
- Login, workspace registration and profile responses include workspace information
  (`workspace: { id, name }`, `user.workspaceId`). Auth tests that previously asserted a global
  sales role now assert the workspace owner is an administrator of the newly created workspace.
- Lead fixtures and tests now seed workspace and ownership metadata because all lead operations
  are database-scoped by `workspaceId` and, for sales users, `assignedTo`.
- Legacy admin provisioning now creates a dedicated workspace rather than an unscoped account.

## Known limitations and deferred coverage

- Employee onboarding/invitations and assignment-management UI are deferred to Phase 4B.
- There is no API to list workspace users yet; tests seed sales users directly in the isolated
  database. Admin lead create/update can assign a lead only to a user already in the same workspace.
- Legacy migration is documented in `server/docs/workspace-migration.md`; no automatic migration
  runs on startup.
- CSV exports currently stop at `PAGINATION.MAX_EXPORT_ROWS` (10,000) silently. The test suite
  verifies the cap but does not treat silent truncation as desired long-term behaviour.
- CSV export errors in the frontend still show a generic Axios status message because blob
  responses are not JSON-decoded for server error messages.
