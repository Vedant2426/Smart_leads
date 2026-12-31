# Invitation lifecycle and consistency strategy

Phase 4B.1 supports standalone MongoDB, including `mongodb-memory-server` without a replica set,
so multi-document transactions are intentionally not used. Consistency relies on unique indexes,
conditional single-document updates, a pending membership state, and bounded compensating cleanup.

## Statuses and transitions

Invitations expose five statuses:

| Status | Meaning |
| --- | --- |
| `pending` | Created, unexpired, not claimed and not revoked. |
| `activation_pending` | Claimed or accepted metadata recorded, but no active membership exists yet. |
| `accepted` | The associated membership is active. `acceptedAt` is set. |
| `expired` | `expiresAt <= now` before completed activation. |
| `revoked` | Administratively cancelled before expiry and before activation completed. |

Status is computed in this order:

1. `accepted` only when `acceptedAt` is set **and** an active member exists for the invitation's
   email and workspace.
2. `revoked` when `revokedAt < expiresAt` (manual cancellation remains `revoked` after expiry).
3. `expired` when `expiresAt <= now` (records retired after expiry retain `expired`).
4. `revoked` when `revokedAt` is set while still before `expiresAt`.
5. `activation_pending` when `claimedAt` or `acceptedAt` is set.
6. `pending` otherwise.

A completed active membership remains `accepted` and fully usable after the invitation's
`expiresAt` passes. Expiry and revocation only stop incomplete invitations and pending memberships.

## Invitation creation and indexes

- Tokens are 32 crypto-random bytes returned once in the invitation link. Only the SHA-256
  `tokenHash` is stored; a unique index on `tokenHash` prevents collisions.
- A partial unique index on `{ workspaceId, email }` with `partialFilterExpression: { revokedAt: null }`
  prevents duplicate pending, activation-pending, or completed active invitations in one workspace.
  Cross-workspace invitations remain independent; the global unique user-email index still applies.
- Expired unrevoked invitations for the target workspace/email are retired by setting `revokedAt`
  before insertion, releasing the unique slot for a replacement. Concurrent creations yield one
  `201` and `409` for the rest. An unexpired `activation_pending` invitation occupies the slot and
  must be cancelled by an admin before a replacement is issued, which invalidates the old token.
- `cleanupAbandonedIncompleteRegistrations(email)` removes pending memberships linked only to
  expired or revoked invitations for that email, scanning at most 100 invitations per operation. It
  never deletes active users or pending memberships linked to valid invitations.

## Membership states and authentication

Users have `membershipStatus: 'pending' | 'active'` and a nullable `pendingInvitationId`. Legacy
users without the field are treated as active.

Pending accounts:

- Fail login with the generic `401 Invalid email or password`.
- Fail protected routes because authentication reloads the user and rejects pending accounts.
- Are excluded from workspace member listings and rejected as lead assignees.
- Cannot be created by public workspace registration; only invitation acceptance creates them.

Registration completion returns a token only after the membership is active and the invitation is
finalized.

## Acceptance and recovery

Acceptance is claim-first and transaction-free:

1. Resolve the token hash and classify the invitation using the status rules above. Expired or
   revoked invitations return `410`, clean linked pending users, and never activate anyone.
2. For `pending`, check for an existing account, then atomically claim with a conditional update
   requiring `claimedAt: null`, `acceptedAt: null`, `revokedAt: null`, `expiresAt > now`, setting
   `claimedAt`. Failed account creation releases the claim so the invitation remains usable.
3. For `activation_pending`, recover only before expiry and only while not revoked.
4. Find the linked pending member. If one exists, verify the supplied password against its stored
   hash. A mismatch returns `401 Invalid invitation credentials` without changing the user,
   password, or invitation and without returning a token. The stored name, password hash, role,
   and workspace are preserved.
5. If no pending member exists (for example, interruption before user creation), create the
   workspace-scoped `sales` pending member using the supplied credentials. The global unique email
   index arbitrates races; duplicate accounts return `409` without transferring accounts.
6. Atomically finalize the invitation with a conditional update requiring the claim/acceptance
   marker, `revokedAt: null`, and `expiresAt > now`, setting `acceptedAt`.
7. Atomically promote the pending member to `active` and clear `pendingInvitationId`, conditional
   on its pending status and invitation link. Only then is the workspace-aware auth response
   returned.

If activation fails after finalization, compensation clears the incomplete `acceptedAt` marker so
the invitation remains recoverable as `activation_pending`. Concurrent accept attempts race on the
invitation claim/finalization and conditional pending-to-active transition; only one returns `201`
and later attempts receive `410`.

## Expiration and revocation

- Expiry is enforced during claim, activation finalization, and interrupted-registration recovery.
- Admin cancellation is workspace-scoped and accepts `pending` and `activation_pending`
  invitations only. Completed accepted memberships cannot be revoked and are never deleted.
- Cancellation conditionally sets `revokedAt` only for unexpired, unrevoked records, clears
  incomplete `acceptedAt`, deletes pending users linked by `pendingInvitationId` within that
  workspace, and never touches active users or unrelated pending memberships.
- If activation wins a cancellation race, the cancellation rolls back its revocation and returns
  `400`; the activated member remains accepted. If cancellation wins, activation fails and returns
  `410`; no active user remains.

## Frontend API contract

- `POST /api/invitations` (admin): `{ email }` → `{ invitation, invitationLink }`; links target
  `${FRONTEND_URL}/accept-invitation?token=<token>`.
- `GET /api/invitations` (admin): invitation summaries with `status` one of the five statuses;
  never includes tokens, token hashes, or links.
- `DELETE /api/invitations/:id` (admin): cancels pending/activation-pending invitations; returns
  the revoked summary. Cross-workspace IDs return `404`.
- `POST /api/invitations/validate`: `{ token }` → `{ email, workspaceName, expiresAt }`.
- `POST /api/invitations/accept`: `{ token, name, password }` → `{ user, workspace, token }` matching
  login/workspace registration, only for an active membership.
- `GET /api/workspace/members` (admin): `[{ id, name, email, role, joinedAt }]` excluding pending
  accounts.

Error envelopes remain `{ success: false, message, data }`; malformed payloads return `400` with
Zod field issues, unknown/foreign invitations `404`, expired/revoked/accepted reuse `410`,
existing accounts or active duplicates `409`, mismatched recovery credentials `401`, and rate
limits `429` (`60/15 min` validation with successful requests skipped; `10/hour` acceptance).

## Residual limitations

- Multi-document atomicity is unavailable on standalone MongoDB; compensation and conditional
  updates provide eventual consistency, and recovery requires the original token unless an admin
  cancels the activation-pending invitation.
- Abandoned-registration cleanup scans at most 100 invitations per operation and only removes
  pending users linked to expired/revoked invitations; no background sweeper is used. Admin
  cancellation directly deletes only pending users linked to the cancelled invitation.
- A completed invitation remains in the workspace/email unique slot. Deleting an active user and
  reinviting the same email would require clearing/retiring that invitation.
- Invitation delivery uses admin-copied links. The Team page reissues by creating a new invitation;
  an interrupted invitation must be cancelled first. There is no email service or background expiry job.
- Public validation returns the same fields for fresh and interrupted onboarding. The acceptance
  page offers the same form for both and explains the original-password requirement. It removes
  the query from browser history; refreshing requires reopening the original link. The initial
  request still reaches the frontend host. The included Nginx configuration skips access logging
  for this route; external hosting and proxies must also omit invitation query strings.
- Team and member lists are admin-only. Lead creation and updates accept `assignedTo`, but list
  and export queries do not support an assignee filter. Filtering only one client-side page would
  give incorrect totals, so the dashboard does not offer that filter.
