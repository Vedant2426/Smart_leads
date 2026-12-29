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

## Layout

- `tests/unit/` — environment validation and log redaction
- `tests/integration/auth.integration.test.ts` — registration, login, token validation, role changes, local admin script
- `tests/integration/rate-limit.integration.test.ts` — production-default login and registration limiters
- `tests/integration/leads.integration.test.ts` — CRUD, authorization, validation, pagination, sorting, filtering, literal search
- `tests/integration/csv.integration.test.ts` — CSV headers, quoting, filtering, formula neutralization, row cap
- `tests/integration/reliability.integration.test.ts` — health, readiness, HTTP error envelopes
- `tests/integration/process.integration.test.ts` — startup env failure, graceful SIGTERM shutdown, database-unavailable responses
- `tests/helpers/` — database lifecycle, fixture factories, CSV parser, API envelope assertions, child-process helpers

Rate-limit tests live in a dedicated file so each limiter starts with fresh in-memory state while
using the unchanged production limits. Limiter state is not reset or weakened for tests.

## Known limitations and deferred coverage

### Workspace isolation (Phase 4)

The current product still has a single global lead collection: any authenticated sales user can
read or export every lead, and there is no owner/assignment/workspace model. Phase 3A tests only
assert role permissions on that existing model and do not assert global visibility as a desired
product behaviour. Phase 4 should add tests for:

- users in different workspaces cannot list, search, filter, export, read, update, or delete each
  other's leads (including direct-ID access)
- sales users only see leads they own or are assigned to, across listing, filtering, search and CSV
- administrators manage all leads within their own workspace and cannot cross workspace boundaries
- assignment/ownership changes take effect for existing tokens and sessions
- malformed or missing workspace context is rejected safely

### CSV truncation

CSV exports currently stop at `PAGINATION.MAX_EXPORT_ROWS` (10,000) silently. The test suite
verifies the cap but does not treat silent truncation as desired long-term behaviour. A future
change should expose truncation metadata/headers or reject oversized exports with actionable
guidance, with tests updated accordingly.

### Known application issue to track separately

The existing log redactor does not fully remove a token when a string contains the combined form
`Authorization: Bearer <token>` (it removes `Bearer` but can leave the token). Tests cover the
currently intended redaction patterns; this edge case should be addressed separately rather than
silently changed during test infrastructure work.
