# ShoreSquad

A small starter site for ShoreSquad — rally your crew, track weather, and organize beach cleanups.

## What I created
- `index.html` — HTML5 boilerplate with accessible layout and a simple planning dialog
- `css/styles.css` — color variables, responsive layout, and accessible UI styles
- `js/app.js` — lightweight interactivity: dialog, localStorage events, mock weather, clickable map markers
- `.vscode/settings.json` — Live Server config (port 5500)
- `.gitignore` — excludes `node_modules` and `.DS_Store` (and VS Code settings)

## Color palette (brand)
- Deep Navy: #0B3D91 (anchor, primary)
- Ocean Blue: #0E5A9B (support)
- Sea Teal: #17A2B8 (secondary)
- Coral Accent: #FF6B6B (CTA/highlight)
- Sand Neutral: #F4E7C5 (background/soft)
- Slate Text: #1F2A44 (body text)

This palette targets younger, energetic users who are outdoors-forward while keeping high contrast for accessibility.

## Recommended JavaScript features
- Lazy-load non-critical assets with IntersectionObserver
- Use requestIdleCallback for background tasks
- Debounce/throttle heavy event handlers (map events, input)
- Use Service Worker to cache weather and map tiles for offline use
- Consider Web Workers for any heavy geospatial calculations
- Keep bundle size small; prefer native APIs and minimal libraries

## UX & Accessibility principles
1. Clarity & affordance — buttons and interactive map elements must look interactive and provide clear labels.
2. Progressive enhancement — app works without JS (content-first) and layers interactivity on top.
3. Keyboard-first accessibility — ensure all controls and map markers are keyboard-focusable and usable.
4. Sufficient contrast & legible type sizes for outdoor/readable scenarios.
5. Lightweight performance — fast initial load, lazy-load heavy assets, avoid blocking the main thread.
6. Social & gamified hints — surface crew progress, badges, or simple counts to encourage participation.
7. Clear error states — for weather failover, show friendly fallback messages and allow retry.

## How to run (Windows PowerShell)
Open the workspace in VS Code and use the Live Server extension or run these commands:

```powershell
# initialize git (if desired)
cd "d:/C240/Week 13 again"; git init; git add .; git commit -m "chore: initial ShoreSquad scaffold"

# then open VS Code and start Live Server from the status bar
code .
```

Or open `index.html` and start Live Server in VS Code (port 5500).

---

If you'd like, I can:
- Add a real weather integration (OpenWeatherMap) with instructions for an API key
- Wire up a real map (Mapbox/Leaflet) and persist markers to a backend
- Add a small Service Worker to cache assets for offline use

Tell me which of those you'd like me to implement next.

## Backend & Weather proxy

This scaffold now includes a small Express server (`server.js`) that proxies OpenWeatherMap and provides a simple markers API.

Setup:

1. Copy `.env.example` to `.env` and add your OpenWeatherMap API key:

```powershell
cd "d:/C240/Week 13 again"
copy .env.example .env
# then open .env and set OPENWEATHERMAP_API_KEY
```

2. Install dependencies and run the server:

```powershell
npm install
npm start
```

The server runs on port 3000 by default (or `PORT` from `.env`) and exposes:
- `GET /api/weather?lat={lat}&lon={lon}` — proxied weather data (requires server-side API key)
- `GET /api/markers` — returns persisted markers
- `POST /api/markers` — add a marker {lat, lng, label}
- `DELETE /api/markers/:id` — delete a marker

The frontend will call these endpoints when available and fall back to `localStorage` if the server is not running.

## Tests

Run the Jest tests (supertest against the Express app):

```powershell
npm test
```

The tests verify the weather endpoint error mode (no API key) and basic markers CRUD behavior.