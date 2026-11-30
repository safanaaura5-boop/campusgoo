# CampusGo

CampusGo is a local campus-area delivery MVP for customers, couriers, and admins. The app is split into independent `frontend` and `backend` projects.

## Requirements

- Node.js 18+ and npm
- MySQL 8.0+ (Laragon MySQL 8 is suitable)
- Google Maps JavaScript API key for the interactive map and driving directions

## Database

Import [`backend/sql/campusgo.sql`](./backend/sql/campusgo.sql) using phpMyAdmin or the MySQL CLI. It creates the `campusgo` database, all six application tables, spatial `POINT`/`LINESTRING` columns, indexes, and sample records.

Demo accounts (password for each account: `password`):

| Role | Email |
| --- | --- |
| Admin | `admin@campusgo.test` |
| Customer | `customer@campusgo.test` |
| Courier | `courier@campusgo.test` |

These are local development credentials. Change them before exposing the app to a network.

## Run the backend

In a terminal:

```powershell
cd backend
Copy-Item .env.example .env
npm install
npm run dev
```

Set `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, and a private `JWT_SECRET` in `backend/.env`. The API listens on `http://localhost:4000`; health check: `http://localhost:4000/api/health`.

## Run the frontend

In a second terminal:

```powershell
cd frontend
Copy-Item .env.example .env
npm install
npm run dev
```

Set `VITE_GOOGLE_MAPS_API_KEY` in `frontend/.env`. Enable Google Maps JavaScript API and Directions API for that key. Restrict the key to your local development origin and the required APIs. Without a key, the app displays an explicit setup message while the rest of the interface remains available.

The default API URL is `http://localhost:4000/api`; override it with `VITE_API_URL` if needed. Restart Vite after changing environment variables.

## Included workflows

- **Customer:** register/login, create a nearby delivery, select pickup/drop-off pins on the map, track order status, and rate completed deliveries.
- **Courier:** register/login, toggle availability, view assigned orders, and advance delivery status.
- **Admin:** review orders and map routes, assign orders and manage courier availability, activate/deactivate users, view/edit route distance and duration metadata, update payment status, and hide/show customer ratings.

The initial delivery fee is fixed at Rp10.000 for the MVP. Online transfer and e-wallet payment status are recorded for admin management; no payment-provider integration is included.
