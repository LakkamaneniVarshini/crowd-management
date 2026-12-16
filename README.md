# Crowd Management Dashboard

A responsive Next.js dashboard for monitoring venue activity. It includes authenticated access, visitor entry records, occupancy and analytics views, and live occupancy and alert updates.

## Requirements

- Node.js compatible with the installed Next.js version
- npm
- Network access to the Kloudspot staging API at `https://hiring-dev.internal.kloudspot.com`

## Run locally

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Sign in with an account authorized for the staging API. The app does not include or require API credentials in a local environment file; credentials are entered on the sign-in screen and sent server-side to the staging login endpoint.

## Available commands

```bash
npm run dev     # Start the Next.js development server
npm run build   # Create a production build
npm run start   # Serve the production build
npm run lint    # Run ESLint
```

## App pages

- `/` - Sign-in screen
- `/overview` - Venue overview with occupancy, footfall, average dwell, time-series charts, and live updates
- `/entries` - Visitor entry and exit records with venue, date-range, and pagination controls

The date filters include Today, Yesterday (entries), Last 7 days, and Last 30 days. The dashboard compares the selected period with the preceding matching period where supported by the API.

## API and live data

The browser calls same-origin Next.js route handlers. Those handlers attach the server-side session token and proxy requests to the staging service.

| Next.js route | Purpose |
| --- | --- |
| `POST /api/auth/login` | Authenticates against the staging login endpoint and stores the returned token in an HTTP-only cookie. |
| `POST /api/auth/logout` | Clears the local session cookies. |
| `GET /api/auth/me` | Returns the signed-in user's available profile details. |
| `GET /api/dashboard` | Loads available sites and the occupancy, footfall, dwell, and demographics analytics for the selected date range. |
| `GET /api/crowd-entries` | Loads available sites for the visitor records page. |
| `POST /api/crowd-entries` | Loads paginated entry and exit records for a site and time range. |
| `GET /api/live-events` | Authenticates a Socket.IO connection to the staging service and streams live occupancy and alert events to the browser. |

If the staging service rejects a saved session while loading sites, the app clears the session and returns the user to sign-in. The Socket.IO feed requires a valid staging login and a reachable staging service.

## API documentation

The staging API's Swagger documentation is available at [hiring-dev.internal.kloudspot.com/api-docs](https://hiring-dev.internal.kloudspot.com/api-docs/). Access may require network connectivity to the staging environment.

## Deployment

This app uses server-side API routes, HTTP-only cookies, and a streaming connection for live events, so deploy it as a Next.js server application rather than a static export. The app is in the repository's `crowd-management` subdirectory; set that as the deployment root directory. The deployed server must be able to reach the Kloudspot staging API. Live updates also require the hosting platform to support streaming responses for the duration of the connection.
