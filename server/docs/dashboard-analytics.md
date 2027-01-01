# Dashboard analytics (Phase 5B.1)

## Endpoint
- `GET /api/dashboard/overview?range=30d`
- Auth: `Authorization: Bearer <jwt>` (same `authenticate` middleware as other protected routes).
- Validation: `range` optional enum `7d | 30d | 90d | all`; default `30d`. Unsupported values return the normal `400` validation envelope.

## Response shape (synthetic example)
```json
{
  "success": true,
  "message": "Dashboard overview retrieved successfully",
  "data": {
    "range": "30d",
    "timezone": "UTC",
    "generatedAt": "2026-04-15T12:34:56.000Z",
    "boundaries": {
      "current": { "start": "2026-03-17T00:00:00.000Z", "end": "2026-04-16T00:00:00.000Z" },
      "previous": { "start": "2026-02-15T00:00:00.000Z", "end": "2026-03-17T00:00:00.000Z" }
    },
    "summary": {
      "metrics": [
        { "key": "total", "label": "Total leads", "definition": "Leads created in the selected period (creation cohort).", "value": 12, "comparison": { "current": 12, "previous": 10, "percentageChange": 20 } },
        { "key": "new", "label": "New", "definition": "Leads created in the selected period whose current status is New.", "value": 5, "comparison": { "current": 5, "previous": 4, "percentageChange": 25 } },
        { "key": "contacted", "label": "Contacted", "definition": "Leads created in the selected period whose current status is Contacted.", "value": 3, "comparison": { "current": 3, "previous": 0, "percentageChange": null } },
        { "key": "converted", "label": "Converted", "definition": "Leads created in the selected period whose current status is Won (converted). Current status only; no conversion timestamp is stored.", "value": 2, "comparison": { "current": 2, "previous": 2, "percentageChange": 0 } }
      ],
      "totalCurrentLeads": 42
    },
    "trend": {
      "bucket": "day",
      "points": [{ "date": "2026-03-17", "label": "Mar 17", "count": 0 }]
    },
    "sources": {
      "total": 12,
      "items": [{ "source": "website", "label": "Website", "count": 6, "percentage": 50 }]
    },
    "recentLeads": {
      "items": [{ "id": "<leadId>", "name": "Jane Smith", "status": "new", "source": "website", "assignedTo": "Alex Admin", "createdAt": "2026-04-10T10:00:00.000Z" }]
    },
    "definitions": { "cohort": "...", "status": "...", "comparisons": "..." }
  }
}
```

## Metric definitions
- **Scope/cohort**: summary, trend, sources, and recent leads are calculated from accessible leads created within the selected UTC window (`createdAt >= current.start` when present) and with `createdAt <= generatedAt` (the request timestamp captured once per request). The calendar upper boundary is `current.end` (exclusive, next UTC day start) and `generatedAt` additionally excludes records later on the same UTC day. `all` uses `createdAt <= generatedAt`.
- **Total leads**: count of leads in the creation cohort.
- **New / Contacted / Converted**: counts of leads in that same cohort whose *current stored* `status` is `new` / `contacted` / `won`.
- **Converted meaning**: uses existing `LEAD_STATUS.WON`; no `qualified`/`lost` are counted as converted. Smart Leads stores no status-transition timestamp, so this is not "converted during period" and the API does not claim historical conversion time.
- **totalCurrentLeads**: total accessible leads with `createdAt <= generatedAt` (same permission scope and same request-time upper bound). Future-dated / after-request records are excluded; not a raw unbounded count.

## Ranges and UTC boundaries
- Boundaries are UTC and day-aligned. `current.end` = start of the next UTC day after "now" (`00:00:00Z` of tomorrow, exclusive upper bound). `current.start` = `end - N days` for `7d/30d/90d`.
- Previous window is the immediately preceding equal-length window: `[start-N, start)`.
- `all`: `current.start = null`, `current.end = next UTC day boundary`, `previous = null`, no comparisons.
- The last included instant is `generatedAt` (request timestamp). Records with `createdAt > generatedAt` are excluded, including timestamps later on the same UTC day. Bucket end selection uses `generatedAt`, so a Sunday request never creates a future Monday bucket.
- Trend buckets:
  - `7d`/`30d`: `day` (UTC day start keys), zero-filled.
  - `90d`: `week` (ISO Monday UTC, `$dateTrunc` startOfWeek=`monday`), zero-filled.
  - `all`: adaptive bucket chosen from the earliest included accessible lead through `generatedAt`: `week` when <= 520 points, otherwise `month`, otherwise `quarter`, otherwise `year`; for extremely long histories where yearly points would exceed 520, the service uses fixed N-year buckets (MongoDB `$dateTrunc`/`$dateFromParts` grouping) so points are always <= 520, zero-filled, and never truncated (full history preserved).

## Comparisons
- Returned per summary metric for bounded ranges: `{ current, previous, percentageChange }`.
- `percentageChange = ((current-previous)/previous)*100` rounded to 1 decimal; `-0` normalized to `0`.
- If `previous === 0 && current === 0`: `percentageChange = 0`.
- If `previous === 0 && current > 0`: `percentageChange = null` (no misleading infinite growth).
- `all`: `comparison = null`.

## Sources
- Aggregated from the same creation cohort and access scope as summary/trend.
- Source is normalized before grouping: known enum values remain as-is; `null`/missing/any unsupported legacy value is grouped as one `unknown` bucket.
- Each item: `{ source, label, count, percentage }`; percentage is `count/total*100` rounded to 1 decimal (`0` when total is 0).
- Ordered by `count desc`, then normalized source key asc (deterministic).

## Recent leads
- Most recent 5 accessible leads in the selected cohort (`createdAt desc`, `_id desc` tie-breaker).
- Fields only: `id`, `name`, `status`, `source`, `assignedTo` (display name or `null`), `createdAt` (ISO). No email/password/token/workspace/internal fields.

## Authorization / workspace isolation
- Identity/workspace come from authenticated DB-backed context (`req.user` from auth middleware). Client-supplied workspace/user IDs are ignored.
- Access filter is built by existing `buildLeadAccessFilter`: always scopes `workspaceId` to authenticated workspace; sales users additionally scoped to `assignedTo = req.user.id`.
- The same access filter is applied before every aggregation/count/lookup. Assignee name lookup is limited to IDs present in recent leads and scoped to actor workspace.
- Admin sees accessible workspace leads; sales sees only own assigned leads. No cross-workspace leakage.

## Query/index decisions
- Cohort analytics use one MongoDB `$facet` aggregation with an early `$match` on access scope + cohort date bound (`createdAt >= start?` and `createdAt <= generatedAt`). No full-collection in-memory reads, no N+1.
- `totalCurrentLeads` is a separate `countDocuments` using access scope + `createdAt <= generatedAt` so short-range cohort facets do not scan unrelated historical records while still excluding after-request/future-dated records.
- All-time bucket selection does one indexed earliest-record lookup (`findOne` sort `createdAt asc,_id asc`, projection only).
- Uses existing indexes: `{ workspaceId: 1, createdAt: -1 }` and `{ workspaceId: 1, assignedTo: 1, createdAt: -1 }`. No new indexes added.
- `$dateTrunc` is used for week/month/quarter/year bucketing (MongoDB 5+; project tests run against MongoDB 7.0.x memory server).
- Response is bounded: fixed summary metrics, max 520 trend points for all-time, <= 90 day points for 30d/90d ranges as configured, 5 recent leads, source cardinality <= known sources + unknown.

## Empty-state behavior
- Returns zeroed metrics, zero-filled trend for bounded ranges, empty trend for all-time with no leads, empty sources/recent leads, valid boundaries/comparisons.

## Known limitations
- No status-history/converted-at timestamps; converted metrics are creation-cohort + current-status only.
- `totalCurrentLeads` excludes records after `generatedAt` and is therefore "current within the reporting upper bound", not a raw DB count.
- All-time trends use adaptive time buckets for very long histories; labels reflect bucket start (week/month/quarter/year or N-year year bucket start).
- Assignee display name is omitted (`null`) when the assignee record is missing/inaccessible.
- No caching/materialized analytics; acceptable for current scope.
