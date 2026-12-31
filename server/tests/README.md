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
- `tests/integration/invitations.integration.test.ts` — admin-only invitation creation/listing/revocation, scoped workspace behavior, expiry, duplicate pending prevention, token confidentiality, public validation errors
- `tests/integration/invitation-acceptance.integration.test.ts` — sales-role acceptance, workspace-aware auth response, reused/duplicate account rejection, failed registration/claim recovery, safe workspace member listing
- `tests/integration/invitation-concurrency.integration.test.ts` — concurrent accept race yields one user and one accepted invitation
- `tests/integration/invitation-consistency.integration.test.ts` — interrupted activation recovery, activation-pending listing status, pending-member authentication/assignment rejection, revocation and expiry claim races, failed claim cleanup, existing active-user compatibility
- `tests/integration/invitation-lifecycle.integration.test.ts` — lost-token admin cancellation, reinvitation, claimed invitation without user recovery, revoked interrupted rejection, mismatched recovery credentials, concurrent activation/cancel race outcomes, cross-workspace cancellation rejection
- `tests/integration/invitation-recovery-cleanup.integration.test.ts` — expired interrupted rejection, abandoned pending cleanup, replacement invalidation, registration cleanup, completed membership expiry independence, cancellation-winning activation race
- `tests/integration/invitation-rate-limit.integration.test.ts` — production-default public invitation validation and acceptance limiters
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

## Phase 4B.1 invitation contracts

- Administrators create/list/revoke workspace invitations with `POST /api/invitations`,
  `GET /api/invitations`, and `DELETE /api/invitations/:id`. Creation is the only response that
  contains the complete invitation link; lists never expose tokens or token hashes.
- Public token validation and acceptance use `POST /api/invitations/validate` and
  `POST /api/invitations/accept`, protected by dedicated per-IP production rate limits. Acceptance
  derives email and workspace from the invitation, always creates a `sales` employee, and returns
  the same `{ user, workspace, token }` payload as login/workspace registration.
- `GET /api/workspace/members` is administrator-only and returns only `id`, `name`, `email`,
  `role`, and `joinedAt` for the authenticated workspace.
- Invitations expose `pending`, `activation_pending`, `accepted`, `expired`, and `revoked`; an
  invitation lists as `accepted` only while its workspace membership is active. Acceptance claims
  the invitation, creates a non-authenticating pending membership, verifies retry credentials on
  recovery, and activates only before expiry and while unrevoked. Admins can cancel pending or
  activation-pending invitations workspace-scoped, releasing linked pending members without
  deleting active users. Abandoned pending memberships linked to expired/revoked invitations are
  cleaned during invitation/registration operations. See `server/docs/invitation-consistency.md`
  for the status transitions, recovery rules, cancellation races, and frontend API contract.

## Known limitations and deferred coverage

- Invitation and lead-assignment UI are deferred to Phase 4B.2; invitation delivery is admin-copied
  links only and no email service is integrated.
- The frontend does not yet have an `/accept-invitation` route even though generated links point
  to `${FRONTEND_URL}/accept-invitation?token=...`.
- Globally unique account emails are retained: inviting an email that already has an account is
  rejected, and invitation acceptance never transfers an existing account.
- There is no background job to purge expired invitation records; expiry is enforced in
  application logic, abandoned pending memberships are cleaned during invitation/registration
  operations, and old records are retired when a new invitation is requested.
- If a process is interrupted after the invitation claim, retrying acceptance with the original
  token and matching password safely finalizes the pending membership. If the token is lost, an
  administrator can cancel the activation-pending invitation and issue a replacement; forward-only
  cleanup is bounded per operation.
- Legacy migration is documented in `server/docs/workspace-migration.md`; no automatic migration
  runs on startup.
- CSV exports currently stop at `PAGINATION.MAX_EXPORT_ROWS` (10,000) silently. The test suite
  verifies the cap but does not treat silent truncation as desired long-term behaviour.
- CSV export errors in the frontend still show a generic Axios status message because blob
  responses are not JSON-decoded for server error messages.
