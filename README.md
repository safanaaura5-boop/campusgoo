# CampusGo

CampusGo is a React + Vite frontend backed by an Express REST API and MySQL. The database is the source of truth for account locations, partner services, campus zones, delivery routes, and distance calculations. Authentication uses signed JWTs, and page access and personal records are scoped by the signed-in account and role.

## Database setup

Import `backend/sql/campusgo.sql` into MySQL/Laragon. It recreates the CampusGo tables and seed data from the supplied `campusgo (2).sql`, adds the password, account location, partner-service, campus-zone, and duration-in-seconds fields required by the app, and replaces any prior CampusGo table contents. Back up any database data you need before re-importing.

For an existing database imported before the business-flow update, run `backend/sql/business-flow-migration.sql` once. It adds `orders.partner_service_id` and the `ACCEPTED` / `COMPLETED` order states without deleting existing rows.

Copy `backend/.env.example` to `backend/.env`, set a private random `JWT_SECRET`, and check the database connection values. Do not commit `.env`.

## Run locally

To build the frontend and serve the complete site and API from `http://localhost:4000`:

```powershell
cd frontend
npm install
npm run build
```

Then start the backend:

```powershell
cd backend
npm install
npm run dev
```

Open `http://localhost:4000`. Express serves `frontend/dist` and falls back to the SPA entry point for frontend routes while keeping unknown `/api/*` requests as JSON 404 responses.

For frontend development with Vite, `cd frontend; npm run dev` serves port 5173 and proxies `/api` requests to `http://localhost:4000`. API requests use the relative `/api` path by default; set `VITE_API_URL` only when using a separate API origin.

## Roles and account pages

- **Customer / Mahasiswa:** own profile and map location; own order activity.
- **Courier / Mitra:** own profile, nearby order queue, availability and position controls, own service details/location.
- **Admin:** spatial overview, partner verification, order/payment monitoring, and route metric management.

After login, users are redirected to their role dashboard. Frontend protected routes improve navigation, while Express verifies the JWT, reloads the account's active state and role from MySQL on every protected request, and scopes personal endpoints using that account's user ID. The database uses the supplied `CUSTOMER`, `COURIER`, and `ADMIN` role values; public registration only creates customer or courier accounts.

Courier accounts are the provider/partner role in this schema. New couriers receive an editable draft service record and require Admin approval. OpenStreetMap tiles require an internet connection.

## Spasial: tabel dan geometri

The schema in `backend/sql/campusgo.sql` uses the uploaded dump's native MySQL Spatial columns (longitude/latitude coordinates in SRID 4326):

- `users.location_point`: app-compatible account profile `POINT`, initialized from the account's courier point or the UBB campus fallback.
- `couriers.current_location`: courier `POINT`, updated by the courier.
- `partner_services.service_location`: the provider's service `POINT`.
- `campus_zones.boundary`: campus service-area `POLYGON`.
- `delivery_routes.route_geometry`: order `LINESTRING`, with source `distance_km` and `estimated_duration` (minutes), plus app-compatible `duration_seconds`.

Geometries indexed for spatial lookup are `NOT NULL` and have MySQL `SPATIAL INDEX` entries. Seed geometries are retained from the uploaded dump; generated WKT explicitly specifies `axis-order=long-lat`. GeoJSON follows the standard `[longitude, latitude]` order.

`ST_Distance_Sphere` calculates spherical distance in SQL (meters), `ST_Contains` checks whether a point is inside a campus polygon, `ST_AsGeoJSON` serializes boundaries/routes for Leaflet, and `MBRContains` narrows nearby candidates using the spatial indexes before exact distance filtering. `/api/spatial/distance` returns a two-point `LINESTRING` GeoJSON from the saved account location to a selected destination. This is a straight-line measurement, not road-network navigation.

## Peta pengguna dan pemilihan tujuan

The Profile page, Partner Services page, and Admin dashboard include a route explorer centered on the signed-in account's saved location. Nearby approved partners and couriers can be selected from a 1/3/5 km radius list; clicking the map also selects an arbitrary destination. The explorer requests the distance and route from the backend, then displays the database distance in meters and kilometers, plus the GeoJSON line and campus polygon overlays.

The profile editor can set its own location by clicking the map or using browser GPS. GPS permission denial, timeout, API errors, loading requests, and an empty nearby result each have visible UI states. If the account has no saved coordinates, the route explorer identifies that it is temporarily using the campus fallback point. OpenStreetMap tiles need internet access; the coordinate-based map remains available when tiles cannot load.

## Demo accounts

Import the SQL seed, then sign in using any of the following accounts. All seven supplied accounts use the bcryptjs-hashed demo password `123456`.

| Role | Email | Demo identity |
| --- | --- | --- |
| Customer | `rina.pelanggan@mail.com` | Rina Pelanggan |
| Customer | `dimas.pelanggan@mail.com` | Dimas Pelanggan |
| Customer | `sinta.pelanggan@mail.com` | Sinta Pelanggan |
| Courier | `budi.kurir@mail.com` | Budi Kurir |
| Courier | `sari.kurir@mail.com` | Sari Kurir |
| Courier | `fajar.kurir@mail.com` | Fajar Kurir |
| Admin | `admin@campusgo.id` | Admin CampusGo |

These are local demonstration credentials only. Change or remove them before exposing the installation to a network.

## MySQL Spatial API

- `GET /api/spatial/nearby?lat=-2.0705&lng=106.078&radius_km=3` returns verified partners and couriers ordered by database-calculated `ST_Distance_Sphere` distance, including each result's coordinates for map selection. An MBR bounding rectangle narrows candidates through the point spatial indexes before exact spherical distance filtering. Radius can be any value from 0.1 to 50 km; the UI provides 1, 3, and 5 km presets.
- `GET /api/spatial/distance?from_lat=...&from_lng=...&to_lat=...&to_lng=...` returns the database distance in meters/kilometers and the straight-line route as GeoJSON.
- `GET /api/spatial/zones` returns active campus boundaries as a GeoJSON FeatureCollection.
- `GET /api/spatial/zones/:id/contains?lat=...&lng=...` checks a point using MySQL `ST_Contains` and returns the polygon GeoJSON.
- `GET /api/orders/:id/route` returns a LINESTRING GeoJSON only when the authenticated account owns the order or is its assigned courier; Admin can inspect every route.
- `GET /api/admin/overview` returns Admin-only POINT records and zone/route GeoJSON used to render the geospatial dashboard.

MySQL geometry columns use SRID 4326 and are `NOT NULL` where a spatial index is defined. Seed locations match the UBB campus data in the supplied SQL dump. New accounts start at the campus fallback point and can update their profile/service points from the map or browser GPS.

## Alur bisnis end-to-end

1. Customer opens **Buat pesanan**, selects an approved partner service, sets pickup/dropoff points by searching an address through the authenticated Nominatim proxy, choosing a campus preset, clicking the map, or using GPS, then chooses a payment method. Selected addresses update the map coordinates and are stored as readable order labels. `/api/spatial/distance` calculates the route as GeoJSON, database distance, estimated duration, and preview fee. Creating the order writes `orders` with `PENDING`, `delivery_routes` with a `LINESTRING`, and `payments` with `PENDING`.
2. Payment options are Cash, Bank Transfer (BRI), and E-Wallet (DANA/GoPay). The official transfer destination is BRI `1234-01-009876-53-2`, a.n. CampusGo Official; the E-Wallet destination is `0812-3456-7890`, a.n. CampusGo Official. Transfer and E-Wallet orders require a JPG/PNG proof up to 5 MB. Files are signature-checked and served from `backend/uploads/payments`.
3. Each delivery fee is split into `total_amount`, a 10% `admin_fee`, and the remaining `courier_earning`; the same breakdown is stored on both `orders` and `payments`. Admin overview totals admin fees for paid transactions, while courier earnings count net amounts for completed, paid deliveries. Startup adds missing financial/proof columns to existing databases and backfills existing amounts without re-importing the seed.
4. Courier sets availability to `AVAILABLE`, updates the saved location from the map or browser GPS, and sees pending orders within 5 km. `/api/couriers/orders/nearby` orders the queue by `ST_Distance_Sphere`. Accepting an order uses row locks to atomically assign the courier, change the order to `ACCEPTED`, and set the courier to `BUSY`. The courier then advances it to `PICKED_UP` and `COMPLETED`; completion restores `AVAILABLE`. Courier order cards show the payment proof, admin fee, and net courier earning.
5. Customer **Pesanan saya** refreshes order/payment state from the API every five seconds and can submit a 1–5 star rating after completion. Admin dashboard refreshes overview, active spatial markers/zones/routes, partner verification, all orders, payments, and route metrics from the admin APIs, including paid admin-fee totals and image proof links.

Core flow endpoints: `GET /api/partner/services`, `POST /api/orders`, `GET /api/orders`, `GET /api/couriers/orders/nearby`, `PATCH /api/couriers/location`, `PATCH /api/couriers/availability`, `POST /api/orders/:id/accept`, `PATCH /api/orders/:id/status`, `POST /api/ratings`, `GET /api/admin/overview`, `GET /api/admin/routes`, `GET /api/admin/orders`, and `GET /api/admin/payments`. Frontend status refresh uses short polling rather than a websocket connection.
