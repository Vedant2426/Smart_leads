# Smart Leads Dashboard

GitHub Repository: https://github.com/Vedant2426/Smart_leads

A production-grade full-stack CRM-style Lead Management Dashboard built using the MERN stack with TypeScript. The application provides secure authentication, role-based access control, advanced lead filtering, pagination, CSV export functionality, and a responsive dashboard UI designed with scalable architecture and clean engineering practices.

---

# Deployment

The frontend targets Vercel, the API runs on Render, and MongoDB Atlas stores
workspace data. See [production setup](#production-setup) for the hosting settings.

---

# Features

## Authentication & Authorization
- JWT-based Authentication
- Secure Login & Registration
- Password Hashing using bcrypt
- Protected Routes
- Role-Based Access Control (Admin / Sales)

## Leads Management
- Create Lead
- View Leads
- Update Lead
- Delete Lead (Admin Only)
- View Single Lead Details

## Advanced Filtering & Search
- Filter by Status
- Filter by Source
- Search by Name or Email
- Sorting (Latest / Oldest)
- Debounced Search
- Combined Filters Support

## Pagination
- Backend Pagination
- Frontend Pagination Controls
- Optimized Database Queries using skip & limit

## CSV Export
- Export Filtered Leads to CSV
- Downloadable CSV Reports

## Frontend Features
- Responsive Dashboard UI
- Reusable Components
- Loading States
- Error States
- Empty States
- Form Validation
- Protected Routing

## Engineering Features
- RESTful API Architecture
- Centralized Error Handling
- Clean Folder Structure
- TypeScript Strict Typing
- Environment Variable Configuration
- Docker Support

---

# Tech Stack

## Frontend
- React
- TypeScript
- TailwindCSS
- React Router DOM
- Axios
- TanStack Query
- Zustand
- React Hook Form
- Zod

## Backend
- Node.js
- Express.js
- TypeScript
- MongoDB
- Mongoose
- JWT Authentication
- bcryptjs

## Deployment & DevOps
- Vercel
- Render
- MongoDB Atlas
- Docker
- Docker Compose

---

# Architecture

The project follows a scalable full-stack architecture with clear separation of concerns.

## Backend Architecture
- Controllers handle request/response logic
- Services manage business logic
- Middleware handles authentication and authorization
- Validators manage request validation
- MongoDB models handle database interactions
- Centralized error handling ensures consistent API responses

## Frontend Architecture
- React Query manages server state
- Zustand manages authentication state
- Reusable UI components improve scalability
- Services layer centralizes API communication
- Custom hooks improve code reusability
- Protected routes handle authorization logic

---

# Folder Structure

```txt
Smart_leads/
│
├── client/
├── server/
├── docker-compose.yml
├── README.md
└── .env.example
```

---

# Setup and release

Use Node.js **22.22.1** (`.nvmrc`; both projects require ≥22.12.0). `server/`
and `client/` are independent npm projects. Run `npm ci` in each directory.

## Local development

1. Copy `server/.env.example` to `server/.env` and `client/.env.example` to
   `client/.env` only if those files do not exist. Generate a private random
   `JWT_SECRET` (at least 32 characters) with a password manager. Never commit it.
2. In `server/`, run `npm run db:start` for isolated local MongoDB. Keep it
   running and start `npm run dev` in another terminal in `server/`.
3. In `client/`, run `npm run dev`. Open `http://localhost:5173`. Vite proxies
   `/api` to the API on port 5000. Keep `CORS_ORIGIN` and required `FRONTEND_URL`
   aligned with the browser URL. Use only local development databases.

## Automated testing

In each project run `npm ci`, `npm run build`, `npm run lint` and `npm test`.
No private env files are needed. Vitest pins the browser API to same-origin
`/api` with strict MSW handlers. Server tests use isolated MongoDB; the first
run may need to download its binary.

## Production setup

Use `Vedant2426/Smart_leads` on GitHub, production branch `main`. Confirm
auto-deployment settings **before connecting or pushing**. Record the new
Vercel project's stable production domain and confirm the existing Render
service's public hostname. Replace all `<...>` placeholders below. Do not
commit `.env` files or copy server settings into Vercel.

| Setting | Vercel (new frontend project) | Render (existing web service) |
|---|---|---|
| Root directory | `client` | `server` |
| Framework / runtime | Vite, Node.js 22.22.1 (`client/.nvmrc`) | Node.js, `NODE_VERSION=22.22.1` |
| Install command | `npm ci --include=dev` | Included in build command |
| Build command | `npm run build` | `npm ci --include=dev && npm run build` |
| Output | `dist` | `dist/server.js` |
| Start command | None (static files) | `npm start` (`node dist/server.js`) |
| Health check | `/` | `/api/health/ready` |

Both packages require Node ≥22.12.0, pinned to 22.22.1 for hosting. Verify
the effective version in build logs. Keep development dependencies during the
build for TypeScript and Vite.

### MongoDB Atlas

Use the existing cluster and intended database. Confirm the database user
has scoped read/write and index creation permissions. Allow the Render
service's outbound IP ranges in Atlas Network Access. Use Atlas's driver
connection string with TLS, percent-encoded credentials and the database
name before the query string, for example
`mongodb+srv://<user>:<encoded-password>@<cluster-host>/<database>?retryWrites=true&w=majority`.
Store the complete URI only in Render. Check existing workspace mappings
and required unique indexes before traffic; see
[workspace migration](server/docs/workspace-migration.md) and
[demo limits and indexes](server/docs/demo-workspaces.md).

### Render environment

| Variable | Production value |
|---|---|
| `NODE_VERSION` | `22.22.1` |
| `NODE_ENV` | `production` |
| `PORT` | Render-provided; do not override |
| `MONGODB_URI` | `<private Atlas URI including database>` |
| `JWT_SECRET` | `<private high-entropy secret of at least 32 characters>`; preserve the existing secure value to keep sessions valid |
| `JWT_EXPIRES_IN` | `7d` |
| `FRONTEND_URL` | `https://<project>.vercel.app` (required for invitation links) |
| `CORS_ORIGIN` | `https://<project>.vercel.app` (exact browser origin) |
| `DEMO_ENABLED` | `false` by default; set `true` to allow public demo starts after checking capacity |
| `DEMO_DURATION_MINUTES` | `30` |
| `DEMO_MAX_ACTIVE_WORKSPACES` | `20` |
| `DEMO_MAX_LEADS_PER_WORKSPACE` | `150` |
| `DEMO_RATE_LIMIT_MAX` | `5` attempts per IP per process |
| `DEMO_RATE_LIMIT_WINDOW_MINUTES` | `15` |

Use the same canonical HTTPS origin for both frontend URLs, without a path,
wildcard or trailing slash. For a custom domain replace both values. Arbitrary
preview domains are not allowed by this single-origin policy. Production
trusts one reverse proxy; verify client IP forwarding before enabling demos.

The server validates configuration and connects to MongoDB **before** listening
on `PORT`. `/api/health` tests liveness; `/api/health/ready` checks the database
connection, not indexes. For a failed service, check the deployed revision,
build output and first redacted startup error before changing settings.

### Vercel environment and routing

Set `VITE_API_BASE_URL=https://<render-service>.onrender.com/api` in the
Production environment. The previously documented service hostname is
`smart-leads-2eo6.onrender.com`; verify it in Render before use. `/api` alone
is for a local proxy, not this split deployment. Omit `VITE_DEMO_DURATION_MINUTES`
for neutral copy or set it to the server's duration (`30`). Both settings
are public build-time values; rebuild after changing them.

`client/vercel.json` serves `/` via the built index and rewrites the six
other application paths to it, preserving invitation query parameters.
Static files and `/api` are outside those rules. Keep the paths aligned with
`client/src/App.tsx`. On an authorized deployment, check direct navigation
and refresh, fresh invitation links, sign-in, and browser access to `Date`
and `Retry-After`. Keep invitation URLs out of logs and support reports.

## Optional Docker Compose

Use the root `.env.example` for Compose only. Create a private root `.env`
with a generated `JWT_SECRET` and `FRONTEND_URL` (`http://localhost` for local
port 80). `CORS_ORIGIN` defaults to that origin. Run `docker compose up --build`
from the repository root. Only Nginx publishes a port. It serves the SPA and
proxies `/api` to the internal server; MongoDB uses a private network volume.
For a public installation use HTTPS, secure the database and verify proxy
trust and forwarding again if another load balancer is added.

---

# API Endpoints

## Authentication

| Method | Endpoint | Description |
|---|---|---|
| POST | /api/auth/register-workspace | Create Workspace and Administrator Account |
| POST | /api/auth/login | Login User |
| GET | /api/auth/profile | Get Current User and Workspace |

Legacy `POST /api/auth/register` is disabled (`410 Gone`) to prevent unscoped public sales accounts.
See `server/docs/workspace-migration.md` for legacy record migration guidance.

---

## Leads

| Method | Endpoint | Description |
|---|---|---|
| GET | /api/leads | Fetch Leads |
| GET | /api/leads/:id | Fetch Single Lead |
| POST | /api/leads | Create Lead |
| PUT | /api/leads/:id | Update Lead |
| DELETE | /api/leads/:id | Delete Lead |
| GET | /api/leads/export/csv | Export Leads CSV |

---

# Query Parameters

## Leads Filtering Example

```txt
/api/leads?status=qualified&source=website&search=rahul&sort=latest&page=1
```

Supported Parameters:

| Parameter | Description |
|---|---|
| status | Filter by lead status |
| source | Filter by lead source |
| search | Search by name/email |
| sort | latest / oldest |
| page | Pagination page |

---

# RBAC Roles

All roles are scoped to the authenticated user's workspace.

| Role | Permissions |
|---|---|
| Admin | Workspace-scoped full CRUD and CSV export, including Delete and lead assignment |
| Sales | Create leads assigned to self; read/update/export only leads currently assigned to self |

---

# Production Improvements Implemented

- Strict TypeScript Usage
- Centralized Error Handling
- Modular Folder Structure
- Reusable Components
- Debounced Search Optimization
- Pagination Optimization
- Protected Routes
- RBAC Security
- Environment-Based Configuration
- Dockerized Development Environment

---

# Author

Vedant Awachar

---

# License

This project was developed as part of a Full Stack Internship Assignment submission.
