# CampusGo

CampusGo is a React + Vite application backed by an Express REST API and MySQL. Authentication uses signed JWTs, and page access and personal records are scoped by the signed-in account and role.

## Database setup

Import `backend/sql/campusgo.sql` into MySQL/Laragon for a new database. If you already imported the older API schema, select that database (for example `campusgo_local`) and run `backend/sql/auth-profile-migration.sql`, then `backend/sql/geospatial-migration.sql`, once each. The migrations preserve existing records, populate missing campus coordinates, add the spatial indexes, and create the campus polygon zone.

Copy `backend/.env.example` to `backend/.env`, set a private random `JWT_SECRET`, and check the database connection values. Do not commit `.env`.

## Run locally

In separate terminals:

```powershell
cd backend
npm install
npm run dev
```

```powershell
cd frontend
npm install
npm run dev
```

The API listens on `http://localhost:4000`; Vite normally serves `http://localhost:5173`. Configure `VITE_API_URL` in `frontend/.env` if the API uses another address.

## Roles and account pages

- **Customer / Mahasiswa:** own profile and map location; own order activity.
- **Courier / Mitra:** own profile, own order activity, and own service details/location.
- **Admin:** all-user spatial overview and partner verification.

After login, users are redirected to their role dashboard. Frontend protected routes improve navigation, while Express verifies the JWT, reloads the account's active state and role from MySQL on every protected request, and scopes personal endpoints using that account's user ID. Admin accounts must be provisioned by an administrator; public registration only creates customer or courier accounts.

Courier accounts are the provider/partner role in this schema. New couriers receive an editable draft service record and require Admin approval. OpenStreetMap tiles require an internet connection.

## MySQL Spatial API

- `GET /api/spatial/nearby?lat=-6.914744&lng=107.60981&radius_km=3` returns verified partners and couriers ordered by database-calculated `ST_Distance_Sphere` distance. An MBR bounding rectangle narrows candidates through the point spatial indexes before exact spherical distance filtering. Radius can be any value from 0.1 to 50 km; the Admin UI provides 1, 3, and 5 km presets.
- `GET /api/spatial/zones` returns active campus boundaries as a GeoJSON FeatureCollection.
- `GET /api/spatial/zones/:id/contains?lat=...&lng=...` checks a point using MySQL `ST_Contains` and returns the polygon GeoJSON.
- `GET /api/orders/:id/route` returns a LINESTRING GeoJSON only when the authenticated account owns the order or is its assigned courier; Admin can inspect every route.
- `GET /api/admin/overview` returns Admin-only POINT records and zone/route GeoJSON used to render the geospatial dashboard.

MySQL geometry columns use SRID 4326 and are `NOT NULL` where a spatial index is defined. New accounts start at the campus fallback point and can update their profile/service points from the map or browser GPS.

The SQL seed includes local demo accounts `admin@campusgo.test`, `customer@campusgo.test`, and `courier@campusgo.test` (password: `password`). Change these credentials before using the installation outside local development.
