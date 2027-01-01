# HantiRaad — Real Estate Marketplace

HantiRaad is a full-stack real estate marketplace designed to connect property owners, real estate agents, and people looking to rent or buy properties in Hargeisa, Somaliland.

The platform allows users to explore property listings, view property details, save favorites, and contact agents. Agents can manage property listings and inquiries, while administrators manage platform activities and approve property listings and agent accounts.

## Features

### User Features

- Browse available properties for rent and sale.
- View detailed property information and images.
- View an interactive property map when an approved, available listing has valid saved coordinates.
- Filter and explore property listings.
- Save and manage favorite properties.
- Send inquiries to property agents.
- Manage personal profile information.
- Change account password.
- Switch between Somali and English.

### Agent Features

- Register as a real estate agent.
- Submit an account for administrator approval.
- Create and manage property listings.
- Upload property images using Cloudinary.
- Upload and manage private property documents and video media through the authorized property workflow.
- Update existing property information.
- Select or clear optional property coordinates on a map when creating or editing a listing.
- Manage customer inquiries.
- Track property availability and approval status.

### Administrator Features

- Access the administration dashboard.
- Review and manage property listings.
- Approve or reject property submissions.
- Review and manage agent accounts.
- Manage user accounts.
- Monitor inquiries.
- View platform statistics and charts.
- Use Global Admin Manual Finance to record Commission, Service Fee, and Subscription payments, review their lifecycle, and inspect audit history.

### Global Admin Manual Finance

Manual Finance is available only to the global `admin` role from AdminDashboard. A Global Admin creates a payment as Pending, then verifies or rejects it; rejection requires a reason. Only Verified payments contribute to Total Revenue and the separate Commission, Service Fee, and Subscription totals. Pending and Rejected amounts are summarized separately. Every creation and successful review transition has an append-only audit event.

Amounts are parsed from decimal USD input to integer cents and stored as BSON Decimal128. Creation, ledger reservation, and audit creation run in a MongoDB transaction; the ledger ceiling is enforced atomically. The manual collections are separate from historical finance records. This feature has no ZAAD/eDahab or other payment-provider integration. Subscription-category payments are one-time manual records; plans, recurring billing, automated subscription management, and entitlements are not included.

Agency finance is not added or expanded here. The established agency permission decision remains unchanged: Agency Owners and Agency Admins may manage their agency financial transactions, and Agency Members must not access them. The new Manual Finance API and UI are Global Admin-only.

### Property Maps

Agents can click the map to choose a property location or drag its marker to adjust it. Saved coordinates load when editing a listing, and the agent can clear them. Map selection does not require entering the property title or price again.

Coordinates are optional and use the existing `location` object:

```json
{
  "location": {
    "coordinates": {
      "latitude": 9.56,
      "longitude": 44.06
    }
  }
}
```

When supplied, latitude and longitude must both be present and numeric. Latitude must be between -90 and 90; longitude must be between -180 and 180. Both may be omitted, so properties created before map coordinates were supported continue to work. The coordinates travel with the existing property create and edit requests and property responses; no separate map API endpoint is required.

Property details show an interactive map and visible OpenStreetMap attribution only when the public property has valid coordinates. The Google Maps directions link uses those saved coordinates as its destination. Properties without coordinates continue to display normally.

Maps use Leaflet and React Leaflet with OpenStreetMap standard raster tiles. The default tile URL is `https://tile.openstreetmap.org/{z}/{x}/{y}.png`. It can be overridden with the optional frontend environment variable `VITE_OSM_TILE_URL`; the application works without setting it.

Leaflet requests tiles for the visible map viewport and uses the browser's normal HTTP cache. The browser respects tile-server cache headers such as `Cache-Control`, `Expires`, and `ETag`; browser retention and freshness rules mean a revisit may request tiles again. The application does not bulk-prefetch tiles, provide offline tile downloads, use a custom tile proxy, or add cache-busting parameters. Standard OpenStreetMap tiles are donation-funded and best-effort, with no SLA or unlimited-use guarantee. Follow the [OpenStreetMap tile usage policy](https://operations.osmfoundation.org/policies/tiles/).

## Technology Stack

| Area           | Technologies                                          |
| -------------- | ----------------------------------------------------- |
| Frontend       | React, JavaScript                                     |
| Maps           | Leaflet, React Leaflet, OpenStreetMap raster tiles    |
| Styling        | Tailwind CSS                                          |
| Build Tool     | Vite                                                  |
| Routing        | React Router                                          |
| HTTP Client    | Axios                                                 |
| Charts         | Recharts                                              |
| Icons          | Lucide React                                          |
| Backend        | Node.js, Express.js                                   |
| Database       | MongoDB                                               |
| ODM            | Mongoose                                              |
| Authentication | JWT, bcryptjs                                         |
| Image Storage  | Cloudinary                                            |
| Security       | Helmet, CORS, Express Rate Limit                      |
| Testing        | Node.js Test Runner, Supertest, MongoDB Memory Server |

## Project Structure

```text
hantiraad/
│
├── backend/
│   ├── config/
│   ├── middleware/
│   ├── models/
│   ├── routes/
│   ├── scripts/
│   ├── services/
│   ├── tests/
│   ├── .env.example
│   ├── package.json
│   └── server.js
│
├── frontend/
│   ├── public/
│   ├── src/
│   │   ├── api/
│   │   ├── assets/
│   │   ├── components/
│   │   ├── context/
│   │   ├── pages/
│   │   └── translations/
│   ├── .env.example
│   ├── package.json
│   └── vite.config.js
│
├── docs/
├── .gitignore
└── README.md
```

## Requirements

Before running the project, make sure you have:

- Node.js `20.19+`, `22.13+`, or `24+` (recommended: Node.js `24`, see `.nvmrc`).
  - Both `backend/.npmrc` and `frontend/.npmrc` set `engine-strict=true`, so `npm install` will fail on unsupported Node.js versions (such as Node.js `18`).
- npm installed.
- MongoDB database (local MongoDB or MongoDB Atlas).
- Cloudinary account for property image storage.

## Installation and Setup

### 1. Clone the repository

```bash
git clone <YOUR_REPOSITORY_URL>
cd hantiraad
```

Replace `<YOUR_REPOSITORY_URL>` with your actual Git repository URL.

### 2. Set up the backend

```bash
cd backend
npm install
```

Create your environment file:

```bash
cp .env.example .env
```

Open `backend/.env` and configure the following variables:

```env
PORT=5000
NODE_ENV=development

MONGO_URI=your_mongodb_connection_string

JWT_SECRET=your_secure_secret_at_least_32_characters

CLOUDINARY_CLOUD_NAME=your_cloudinary_cloud_name
CLOUDINARY_API_KEY=your_cloudinary_api_key
CLOUDINARY_API_SECRET=your_cloudinary_api_secret

CLIENT_URLS=http://localhost:5173

# Safe local-development default: 0 (do not trust X-Forwarded-For).
# Valid values:
#   0 or false               - direct connection (default)
#   1..10                    - exact reverse proxy hop count (e.g. 1 for a single proxy,
#                              2 for a multi-hop chain such as Cloudflare -> Nginx/PaaS)
#   loopback | linklocal | uniquelocal (case-insensitive)
#   Valid IPv4 / IPv6 / CIDR literals (comma-separated supported)
# TRUST_PROXY=true is rejected on startup because it allows spoofed
# X-Forwarded-For headers to bypass IP-based rate limiting.
TRUST_PROXY=0
```

`MONGO_URI`, `JWT_SECRET`, the Cloudinary variables, `CLIENT_URLS`, `PORT`, `NODE_ENV`, and `TRUST_PROXY` are server-side configuration. `JWT_SECRET` must be at least 32 characters. `TRUST_PROXY` must identify a bounded proxy hop count or trusted addresses/subnets; do not use permissive `true`. `MANUAL_FINANCE_CAST_DIAGNOSTICS=true` is an opt-in temporary safe diagnostic setting and should normally remain unset/disabled; it does not change the user-facing error response. Never copy server secrets into frontend variables.

Use your own credentials. Never commit your actual `.env` file or expose private credentials.

Start the backend development server:

```bash
npm run dev
```

The backend API runs on:

```text
http://localhost:5000
```

Health check:

```text
http://localhost:5000/api/health
```

### 3. Set up the frontend

Open another terminal:

```bash
cd frontend
npm install
```

Create the frontend environment file:

```bash
cp .env.example .env.local
```

Configure the API URL in `frontend/.env.local`:

```env
VITE_API_URL=http://localhost:5000/api
```

`VITE_OSM_TILE_URL` is optional. If it is not set, property maps use `https://tile.openstreetmap.org/{z}/{x}/{y}.png`.

Start the frontend development server:

```bash
npm run dev
```

Open the local URL displayed by Vite, normally:

```text
http://localhost:5173
```

## Testing

### Backend Tests

From the backend directory:

```bash
npm test
```

The backend test suite uses Node.js Test Runner and Supertest.

### Frontend Lint

From the frontend directory:

```bash
npm run lint
```

### Frontend Tests

From the frontend directory:

```bash
npm test
```

The frontend suite uses Node.js Test Runner and test doubles; it does not replace browser end-to-end or live-service checks.

### Frontend Production Build

```bash
npm run build
```

To preview the production build locally:

```bash
npm run preview
```

### Latest recorded verification

On 2026-12-28, the full backend suite passed **304/304**, the full frontend suite passed **23/23**, frontend lint passed, and the production build passed. These are local automated test/build results. Browser visual QA, live-server behavior, deployment, and target database index state were not verified. The tests use isolated in-memory MongoDB instances; they do not verify a production database.

## Security Considerations

HantiRaad includes security measures such as:

- JWT-based authentication.
- Password hashing using bcrypt.
- Role-based access control.
- Agent account approval.
- Helmet security headers.
- CORS origin restrictions.
- API rate limiting.
- Input validation.
- Restricted property image uploads.
- Centralized error handling.

Keep database credentials, JWT secrets, and Cloudinary credentials private.

Manual Finance uses three new collections and does not migrate or reinterpret historical finance records. The required unique and query indexes must be provisioned and verified explicitly before enabling Manual Finance writes. Automatic index creation is disabled, startup does not provision indexes, and payment creation/review fail closed if required index definitions are not ready. The provisioning command is documented below and in [Current release scope](docs/CURRENT_RELEASE_SCOPE.md).

The frontend environment variable `VITE_API_URL` is public in the browser build. Never put private credentials in frontend environment variables.

## Deployment Preparation

Before deploying:

1. Configure production MongoDB credentials.
2. Configure production Cloudinary credentials.
3. Set a strong production JWT secret.
4. Set `NODE_ENV=production`.
5. Configure `CLIENT_URLS` with the actual frontend production origin.
6. Set the frontend `VITE_API_URL` to the deployed backend API URL.
7. Build the frontend using `npm run build`.
8. Configure the hosting provider to serve the React application and support SPA route fallback.
9. Verify authentication, property management, image uploads, and API connectivity in production.

Deployment configuration depends on the selected hosting providers.

### Manual Finance database prerequisite

Before permitting Manual Finance payment creation or review on a database, deploy the application code and then, from `backend/`, run the explicit provisioning/verification command against the intended `MONGO_URI`:

```bash
npm run provision:manual-finance-indexes
```

This command creates the declared indexes on `ManualPayment`, `ManualPaymentAuditEvent`, and `ManualFinanceLedgerState`, then verifies their definitions. It is safe to repeat, fails on conflicting/unexpected definitions, and does not drop or replace unrelated indexes. **Important:** the verifier uses a strict index allowlist: any additional non-`_id` index on these collections, even one that is otherwise harmless, can cause verification to fail and Manual Finance writes to remain blocked. The provisioner does not remove such indexes. Review unexpected indexes and explicitly reconcile the index policy before enabling writes; do not blindly drop indexes. Do not run this command as part of ordinary server startup. Do not enable finance writes until verification succeeds against the intended database. This audit did not provision or inspect target database indexes.

For rollback, stop Manual Finance writes before rolling back application code. Keep the three Manual Finance collections and their records/indexes; do not drop them as a code rollback step. Historical finance collections remain untouched. Re-enable writes only after deploying compatible code and verifying the required indexes again.

## Current scope and API reference

See [Current release scope](docs/CURRENT_RELEASE_SCOPE.md) for implemented versus excluded features, permission boundaries, verification evidence, and unverified areas. See [Active API reference](docs/audit/API_INVENTORY.md) for current mounted endpoints and response shapes. Dated audit reports under `docs/audit/` are historical snapshots, not current API or release specifications.

## Project Information

**Project Name:** HantiRaad
**Project Type:** Full-Stack Real Estate Marketplace
**Project Category:** Web Application
**Development Context:** Telesom Academy Graduation Project
**Primary Location:** Hargeisa, Somaliland

---

HantiRaad — Connecting people with the right property.
