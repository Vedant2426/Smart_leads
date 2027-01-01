# Smart Leads Dashboard

GitHub Repository: https://github.com/Vedant2426/Smart_leads

A production-grade full-stack CRM-style Lead Management Dashboard built using the MERN stack with TypeScript. The application provides secure authentication, role-based access control, advanced lead filtering, pagination, CSV export functionality, and a responsive dashboard UI designed with scalable architecture and clean engineering practices.

---

# Live Deployment

### Frontend
https://smarlead.netlify.app

### Backend API
https://smart-leads-2eo6.onrender.com

> Note: Backend is hosted on Render free tier, so the first API request may take a few seconds due to server cold starts.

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
- Netlify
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

## Production (separate frontend and API)

* **API / Render:** select root `server`, Node 22.22.1, build
  `npm ci --include=dev && npm run build` (TypeScript needs build dependencies),
  start `npm start` (`node dist/server.js`). Set `NODE_ENV=production` at runtime.
  Leave `PORT` to the provider. Use `/api/health/ready` for database readiness
  and `/api/health` for liveness. Confirm one trusted ingress hop that sets the
  client IP; the API trusts one proxy in production.
* **Required server settings:** supply a private `MONGODB_URI` including the
  intended database, a distinct high-entropy `JWT_SECRET` (≥32 characters)
  and `FRONTEND_URL` for invitation links. Set `CORS_ORIGIN` to the exact
  frontend origin, e.g. both URLs `https://app.example.invalid` (replace with
  the actual host; no path or trailing slash). `JWT_EXPIRES_IN` defaults to
  `7d`. Check Atlas network access, database permissions, workspace migration
  status and unique indexes before accepting traffic; readiness checks the
  connection, not index creation. See `server/docs/workspace-migration.md`.
* **Frontend / Netlify:** `netlify.toml` sets base `client`, build
  `npm run build`, publish `dist` relative to base and SPA rewrites for the
  current routes. Install build dependencies. Set **`VITE_API_BASE_URL` at
  build time** to the public API including `/api`, e.g.
  `https://api.example.invalid/api`. Rebuild after changes. No Netlify API
  proxy is configured; `/api` alone requires a same-origin proxy. Never put
  secrets in `VITE_*`. Keep route rewrites in sync with `client/src/App.tsx`.
* Demos are disabled by default. Set server `DEMO_ENABLED=true` only after
  reviewing limits in `server/.env.example` and `server/docs/demo-workspaces.md`.
  Omit client `VITE_DEMO_DURATION_MINUTES` or match `DEMO_DURATION_MINUTES`.
* Before pushing, confirm linked branches and auto-deploy settings. On an
  approved preview, verify deep links and refresh, invitation acceptance,
  allowed origin, and browser visibility of `Date` and `Retry-After`.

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
