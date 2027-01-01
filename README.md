# Smart Leads

A CRM for sales teams to assign leads, track follow-ups and see which channels bring in new business. Each team has its own workspace. Admins see the full pipeline, while sales reps see the leads assigned to them.

**[Try the live demo](https://smartleads-vedant.vercel.app/)** · [Run locally](#run-locally) · [API](#api) · [Deployment](#deployment)

![Smart Leads dashboard with period comparisons, lead volume, sources and recent assignments](client/public/showcase/dashboard.webp)

## Try both roles

Choose **Try admin demo** or **Try sales demo** on the landing page. Each session starts with a separate workspace containing four fictional team members and 90 leads. No signup is required.

- **Admin** — Reassign a lead, filter by status and export the results. The demo team roster is read-only.
- **Sales** — Create a lead and update its status. Check how the dashboard reflects your assigned pipeline.

Use fictional data only. Refreshing the tab restores a valid session. **End demo** ends access and starts cleanup. Sessions expire after 30 minutes by default, even if the tab is closed. [Demo lifecycle and capacity limits](server/docs/demo-workspaces.md)

<details>
<summary>Preview lead management and the team roster</summary>

![Lead search and editing panel with status and assignment controls](client/public/showcase/leads.webp)

![Team roster with member roles and membership status](client/public/showcase/team.webp)

</details>

## How it works

Registering a workspace creates its first administrator. Admins can invite sales reps by sharing an invitation link and revoke outstanding invitations. These permissions apply to regular workspaces.

| Action | Admin | Sales rep |
|---|---|---|
| View analytics, search leads and export CSV | Entire workspace | Assigned leads only |
| Create a lead | Choose an assignee | Assigned to self |
| Edit a lead | Any workspace lead | Assigned leads only |
| Reassign or delete a lead | Yes | No |
| View members and manage invitations | Yes | No |

**Dashboard.** Compare the last 7, 30 or 90 days with the prior period, or view all time. The dashboard groups leads by creation date and counts their current status. For example, a lead created in March and won in April counts as converted among leads created in March. All-time results omit the prior-period comparison.

**Lead management.** Search by name or email, combine source and status filters, and sort by creation date. The API paginates results and applies the same access rules to CSV exports. Exports have a row limit and neutralize spreadsheet formula prefixes.

## Architecture

```mermaid
flowchart LR
    Web["React app on Vercel"] -->|HTTPS| API["Express API on Render"]
    API -->|Mongoose| DB[("MongoDB Atlas")]
    API --> Cleanup["Demo cleanup"]
    Cleanup --> DB
```

- **Client** — React 19, TypeScript, Vite and Tailwind CSS. React Router handles navigation, Zustand manages sessions and TanStack Query caches server data by workspace and user. React Hook Form and Zod validate form input.
- **API** — Node.js, Express and TypeScript. Middleware verifies JWTs and validates requests. Services scope queries to the authenticated workspace and apply sales assignment rules. MongoDB aggregation produces the dashboard metrics.
- **Sessions** — Demo credentials stay in the current tab's session storage, separate from permanent login state. The API checks demo expiry independently of the cleanup schedule.

## Run locally

Use Node.js 22.22.1 (pinned in `.nvmrc`) and npm. Run each command block from the repository root.

```bash
npm --prefix server ci
npm --prefix client ci
[ -e server/.env ] || cp server/.env.example server/.env
[ -e client/.env ] || cp client/.env.example client/.env
```

Set `JWT_SECRET` in `server/.env` to a private random value of at least 32 characters. Keep the local MongoDB URI from [server/.env.example](server/.env.example). Set `DEMO_ENABLED=true` to try demos locally. Keep `VITE_API_BASE_URL=/api` in [the client configuration](client/.env.example) so Vite proxies requests to port 5000.

Start each process in a separate terminal. Wait for MongoDB to start before launching the API.

| Terminal | Command |
|---|---|
| Local MongoDB | `npm --prefix server run db:start` |
| Express API | `npm --prefix server run dev` |
| Vite frontend | `npm --prefix client run dev` |

Open [localhost:5173](http://localhost:5173). If you change the frontend origin, update both `FRONTEND_URL` and `CORS_ORIGIN` in the server environment.

## Tests

After installing dependencies, run the following from the repository root.

```bash
for app in client server; do
  npm --prefix "$app" run build &&
  npm --prefix "$app" run lint &&
  npm --prefix "$app" test || break
done
```

| Suite | Tools | Tests passed in the cleanup run | Test files |
|---|---|---:|---:|
| [Client](client/tests/) | Vitest, Testing Library, MSW | 109 | 18 |
| [Server](server/tests/) | Vitest, Supertest, mongodb-memory-server | 157 | 19 |
| **Total** | | **266** | **37** |

The client tests intercept requests to `/api`. Server tests use isolated MongoDB instances and may download a MongoDB binary on the first run. Neither suite needs production credentials.

## API

All paths below start with `/api`. Protected requests use `Authorization: Bearer <token>`.

| Resource | Routes |
|---|---|
| Liveness and database readiness | `GET /health`, `GET /health/ready` |
| Workspace signup and login | `POST /auth/register-workspace`, `POST /auth/login` |
| Current user and workspace | `GET /auth/profile` |
| Demo sessions | `POST /demo/start`, `POST /demo/end` |
| Analytics | `GET /dashboard/overview?range=30d` |
| List and create leads | `GET /leads`, `POST /leads` |
| Individual leads | `GET /leads/:id`, `PUT /leads/:id`, `DELETE /leads/:id` |
| Filtered CSV | `GET /leads/export/csv` |
| Team roster | `GET /workspace/members` |
| Manage invitations | `POST /invitations`, `GET /invitations`, `DELETE /invitations/:id` |
| Validate and accept an invitation | `POST /invitations/validate`, `POST /invitations/accept` |

The legacy `POST /api/auth/register` endpoint returns `410 Gone`. Sales reps join through invitations. See [invitation consistency](server/docs/invitation-consistency.md) and [workspace migration](server/docs/workspace-migration.md).

## Deployment

| Setting | Vercel | Render |
|---|---|---|
| Root | `client` | `server` |
| Install and build | `npm ci --include=dev` then `npm run build` | `npm ci --include=dev && npm run build` |
| Output or start command | `dist` | `npm start` |
| Check | `/` | `/api/health/ready` |

1. **Atlas** — Give the API user read/write access to the application database, including index creation. Allow the Render service's outbound IP ranges. Include the database name in the connection URI and percent-encode reserved characters in credentials.
2. **Render** — Set `NODE_ENV=production` and `NODE_VERSION=22.22.1`. Use Render's supplied `PORT`. Store `MONGODB_URI` and `JWT_SECRET` only on the server. Set `FRONTEND_URL` and `CORS_ORIGIN` to the same production frontend origin without a trailing slash. The API connects to MongoDB before listening. Verify indexes separately from the readiness check.
3. **Vercel** — Set `VITE_API_BASE_URL` to the HTTPS API URL ending in `/api`. Rebuild after changing it. [Vercel rewrites](client/vercel.json) support direct links and refreshes, including invitation links. Keep secrets out of public Vite settings.
4. **Public demos** — Demos default to disabled. Check proxy forwarding and [capacity settings](server/docs/demo-workspaces.md) before setting `DEMO_ENABLED=true`. Rate limits apply per API process. If you set `VITE_DEMO_DURATION_MINUTES`, match the server duration.

### Optional Docker Compose

Create a private root `.env` using [.env.example](.env.example). Set a random `JWT_SECRET` and use `http://localhost` for the local frontend origin. Run `docker compose up --build` from the repository root. Nginx serves the frontend and proxies `/api` to Express. MongoDB stays on the internal network.

---

**Vedant Awachar** · [Portfolio](https://vedantawachar.vercel.app/) · [GitHub](https://github.com/Vedant2426) · [LinkedIn](https://www.linkedin.com/in/vedantawachar/)
