# CampusGo

CampusGo is a responsive campus-area courier simulation. The current website is a self-contained React + Vite + Tailwind app backed by a relational mock database in browser `localStorage`; it does not require the Express API, a Google Maps key, or a database server to run the new demo flows.

## Run the website

```powershell
cd frontend
npm install
npm run dev
```

Open the Vite URL (normally `http://localhost:5173`). Change roles using the role switcher in the header. Demo data remains in this browser between refreshes; use **Reset data demo** to restore the initial state.

## Frontend structure

- `frontend/src/components/`: navbar/role switcher, Leaflet map, order cards, courier selector, status badges, and rating modal.
- `frontend/src/pages/`: customer booking/tracking, courier dashboard, and admin geospatial/database inspector.
- `frontend/src/data/mockDatabase.js`: six related sample tables with campus locations, three couriers, sample orders, routes, payments, and a rating.
- `frontend/src/utils/`: Rupiah/date formatting, Haversine distance, delivery estimates, route geometry, and nearest available courier selection.

OpenStreetMap tiles need internet access. If the browser is offline, the map remains centered on the campus fallback coordinates; cached browser tiles may still appear.

The separate `backend` folder and `backend/sql/campusgo.sql` are retained from the MySQL/JWT implementation and are not used by the local mock simulation.
