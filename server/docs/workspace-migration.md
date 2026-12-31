# Legacy workspace migration strategy

Phase 4A introduces required workspace scoping for users and leads. Existing databases created
before Phase 4A may contain users without `workspaceId` and leads without `workspaceId`,
`createdBy`, or `assignedTo`. Those records are intentionally left untouched and inaccessible:

- Authentication rejects a user with no workspace membership, or a user whose workspace no longer
  exists, with `401` and `"Workspace membership is unavailable"`.
- Every lead query is scoped by the authenticated user's `workspaceId` in MongoDB. Sales queries
  additionally require `assignedTo` to equal the authenticated user. Legacy leads missing these
  fields therefore never appear in listings, counts, search, filters, direct reads, updates,
  deletes, or CSV exports.
- The API does not automatically create, infer, or backfill workspace assignments on startup.

## Migration rules

1. **Never auto-assign all legacy records to one shared workspace.** Unrelated users and leads must
   be mapped explicitly to the workspace that owns them.
2. **Use a controlled, backed-up environment.** Do not connect this repository, its tests, or local
   scripts to production systems. Run any migration from an approved operations environment after a
   database backup and with the application stopped for writes.
3. **Create workspaces one organization at a time.** Each workspace has a `name`, `createdBy`
   (ObjectId of the mapped administrator), `createdAt`, and `updatedAt`. Workspace names do not
   imply ownership; the mapping must be confirmed from business records.
4. **Map users before leads.** For each legacy user, set `workspaceId` to the confirmed workspace
   ObjectId and confirm that `role` (`admin` or `sales`) is correct for that workspace. Email remains
   globally unique for the MVP. Do not change a user's email or password during migration.
5. **Map leads only to users in the same workspace.** Each legacy lead must receive:
   - `workspaceId`: the owning workspace ObjectId
   - `createdBy`: a user ObjectId belonging to that workspace (an administrator is a safe fallback
     when the original creator is unknown)
   - `assignedTo`: a user ObjectId belonging to that workspace

   Do not assign a lead to a user from another workspace. If the correct assignee is unknown, leave
   the lead unresolved (and therefore inaccessible) until an explicit assignment is approved.
6. **Verify before restoring writes.** Check that every mapped user references an existing
   workspace, every mapped lead references a workspace and two users in that same workspace, and
   expected record counts reconcile. Then validate login, profile, listing, direct access, and CSV
   export with representative admin and sales accounts.
7. **Rollback plan.** Restore the pre-migration backup if verification fails. Because unresolved
   legacy records remain inaccessible rather than half-scoped, partially mapped data must not be
   exposed until reconciliation completes.

## Recommended operational sequence

1. Inventory legacy records: count users missing `workspaceId` and leads missing any of
   `workspaceId`, `createdBy`, or `assignedTo`.
2. Prepare a reviewed mapping table (legacy user/lead identifiers to organization, workspace, role,
   and assignee) outside the application.
3. Back up the database and pause writes.
4. Create each workspace and apply the reviewed user mappings in small, auditable batches.
5. Apply lead mappings in small, auditable batches, using only users already mapped to the same
   workspace. Leave ambiguous leads unresolved.
6. Run the verification queries and API smoke checks, then resume writes.
7. Audit logs/mapping results and retain them with the migration record.

## Local development and tests

Ephemeral test databases (`mongodb-memory-server`) start empty and fixtures create explicit isolated
workspaces. For a local development database containing only disposable pre-Phase 4A data, the
simplest path is to reset that local database and register a fresh workspace through
`POST /api/auth/register-workspace`. Never run destructive reset commands against production.
