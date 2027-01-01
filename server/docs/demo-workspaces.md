# Temporary demo workspaces

Demo sessions use the same MongoDB collections, bearer authentication, lead access
filters, CSV exporter and dashboard aggregation as ordinary sessions. They are
disabled by default. No additional service, transaction or replica set is required.
Existing records without demo fields remain ordinary records.

## API and client integration

`POST /api/demo/start` is public. Send JSON `{"role":"admin"}` or
`{"role":"sales"}` with no query parameters or additional fields. Each successful
call creates a separate workspace. It never adopts an existing account or workspace.
Do not retry automatically or start a demo over a signed-in permanent session.

**201** (illustrative placeholders, not a working credential):

```json
{
  "success": true,
  "message": "Demo started",
  "data": {
    "user": {
      "id": "<user-id>",
      "name": "Maya Brooks",
      "email": "maya.brooks+<workspace-id>@example.test",
      "role": "sales",
      "workspaceId": "<workspace-id>"
    },
    "workspace": {
      "id": "<workspace-id>",
      "name": "Northstar Studio",
      "isDemo": true,
      "demoExpiresAt": "<ISO-8601 UTC timestamp>"
    },
    "token": "<temporary bearer token>"
  }
}
```

Use `Authorization: Bearer <token>` on protected routes. `GET /api/auth/profile`
returns the same workspace metadata and the authenticated user with `isDemo: true`.
Use **workspace.isDemo** for display on both responses. Show the deadline and an
End demo control; never put tokens in URLs, logs, analytics or screenshots. Only
use fictional data. Exported files outlive the workspace.

`POST /api/demo/end` requires that bearer token, no query parameters and no body
or `{}`. **200** `{"success":true,"message":"Demo ended","data":null}` means the
session was invalidated; physical cleanup may still be pending. A permanent
session receives 403. Expired, ended or unknown sessions receive 401. Clear local
session and workspace caches on end or 401. Closing a tab alone does not end a
session. No refresh or conversion endpoint exists.

Errors use `{success:false,message,data}` with `data:null` or validation details
for 400. Start returns 503 when disabled; capacity or provisioning failures use
503 with `Retry-After: 60` (seconds, a suggestion, not a reservation). IP throttling
returns 429 with `Retry-After`. Lead capacity returns 429; delete a lead as admin
or wait for a new session. Do not expose invitation or account creation actions
inside the demo.

## Identity and permissions

The server selects Avery Stone (admin) or Maya Brooks (sales). Noah Ellis and
Priya Shah are additional sales members. All four have distinct IDs, unique
workspace-qualified `example.test` emails and independent unusable password
markers. Password login rejects demo accounts before password comparison.

* Admin: workspace analytics, team list, all workspace leads, create/edit/delete,
  assign/reassign active team members, search/filter/sort and export.
* Sales: assigned leads only, including analytics, search/filter/sort and export.
  New leads are self-assigned. Sales cannot reassign, delete or list the team.
* Neither role can issue or revoke invitations, accept invitations with a demo
  session, register with that session, change membership, ownership, privileges
  or expiry. Public registration remains independent for anonymous visitors.
  It creates new identities, never promotes or copies demo data.

Every protected request verifies the signature and time, reloads the user and
workspace and checks active membership, demo markers, workspace binding, selected
identity, active lifecycle and the server deadline. The JWT workspace claim is
an additional binding, not authority. JWT expiration is the fixed deadline
rounded down to whole seconds. Neither activity nor a client clock extends it.
Already authorized requests may finish; new access does not wait for cleanup.

The seed uses bulk inserts, 90 fictional lead names, six sources, five statuses
and a mix of assignees. UTC day offsets include today, yesterday, recent weeks,
the preceding 30 days and older history for dashboard comparisons. Timestamps
never exceed the start time. A lead cap below 90 truncates the seed, reducing
history and available editing space.

## Operating limits

| Variable | Default | Valid values |
| --- | ---: | --- |
| `DEMO_ENABLED` | `false` | `true` or `false` (gates new starts) |
| `DEMO_DURATION_MINUTES` | 30 | 1–1440 |
| `DEMO_MAX_ACTIVE_WORKSPACES` | 20 | 1–1000 |
| `DEMO_MAX_LEADS_PER_WORKSPACE` | 150 | 1–10000 |
| `DEMO_RATE_LIMIT_MAX` | 5 | 1–10000 |
| `DEMO_RATE_LIMIT_WINDOW_MINUTES` | 15 | 1–1440 |

Numeric settings are positive decimal integers. These are initial limits, not
verified hosting capacity. The Express IP limiter counts enabled starts including
invalid attempts and successes, separately from login/registration. Its memory
is process-local, resets on restart and depends on correct proxy configuration.
Workspace and lead limits are database-wide across instances sharing the same
configuration. Keep settings consistent; drain sessions before reducing limits.

## Provisioning, recovery and cleanup

1. Wait for model initialization and sweep stale parents. Insert a fresh
   `provisioning` workspace into a bounded slot. A partial unique index on
   `demoSlot` for `isDemo:true` arbitrates simultaneous reservations. A second
   partial unique index on `(workspaceId,demoSlot)` does the same for seeded
   and newly created leads. A slot read is only a hint; collisions retry up to
   ten attempts. Heavy contention can result in early rejection. Deletion
   frees the slot. Keep Mongoose index creation enabled and indexes intact.
2. Insert users, then leads, sign the scoped token and conditionally transition
   `provisioning` to `active` before returning it. Any failure triggers scoped
   rollback after reservation. If interrupted, an unactivated reservation
   becomes stale after two minutes. An activated session whose response was
   lost is reclaimed at its original deadline.
3. End, rollback and sweeps conditionally mark the specific demo parent
   `closing`. This state cannot be reactivated. Delete leads and users only
   where `isDemo:true` and both `demoOwnerId` and `workspaceId` equal that
   parent's ID. Delete the closing parent last. No invitation records are
   created. Failure retains a retryable closing parent and counts against
   capacity until cleanup succeeds. Concurrent sweeps can replay the same
   deletes. Diagnostics omit credentials and record contents.
4. Startup and non-overlapping minute sweeps also reconcile explicitly marked
   children with matching ownership IDs whose parent is missing, covering a
   late insert racing termination and a process crash. Lead creation checks
   the parent again after insertion. A parent-only TTL index would bypass
   child cleanup and is intentionally avoided. Shutdown clears the timer and
   awaits the current sweep. Sweeps continue when starts are disabled.

Sleeping hosts or database outages can delay physical removal; cleanup resumes
on wake, restart or the next enabled start. Monitor deferred cleanup warnings,
available disk, database indexes and process memory. Keep server clocks in sync.

## Bounded local measurements

One isolated standalone MongoMemoryServer run with initialized indexes, Supertest,
four workspace slots and default seed size: first start **55.1 ms**, three more
concurrent starts **43.3 ms total**, fifth start **503 in 4.7 ms**. MongoDB
`dbStats.dataSize` was **108,356 bytes** for 380 documents (approximately 26.5 KiB
logical data per workspace, excluding indexes, allocation and backups). A sweep
with its clock advanced 31 minutes removed all 380 documents in **18.4 ms**.
These are single local observations, not production latency or sizing estimates.
