# Intertwined Trajectories

An interactive, research-informed Three.js narrative: a small glass light is born, meets another light, follows it,
connects, loses it, falls dark and finds its own light again, then chooses whether to open to a new connection.

Built with Vite, React, three.js (via React Three Fiber), custom GLSL materials and a custom motion / physics layer.
The site is fully static: it runs without Claude, Figma or any server code.

## Requirements

- Node.js 20 or newer (22 LTS recommended) and npm
- A browser with WebGL 2 (current Chrome, Edge, Firefox, Safari; iOS 16+ / Android Chrome)

## Install and run locally

```bash
npm install
```

```bash
npm run dev
```

Open the address Vite prints (usually http://localhost:5173).

## Production build

```bash
npm run build
```

The finished website is written to `dist/`. Check it locally with:

```bash
npm run preview
```

The build uses relative paths, so `dist/` works from the domain root, a sub-folder (for example GitHub Pages
`/<repo>/`) or any static file server.

## Deploy (static hosting)

Upload the **contents** of `dist/` to any static host:

- **Netlify (used by the project):** `netlify.toml` holds the settings. On netlify.com: Add new site > Import an existing
  project > GitHub > this repository > Deploy. Every push to `main` then updates the site.
- **Vercel / Cloudflare Pages:** build command `npm run build`, output directory `dist`.
- **GitHub Pages:** publish the `dist/` folder (for example with an action that runs `npm ci && npm run build` and
  uploads `dist`).
- **Any web server (nginx, Apache, S3):** copy `dist/` and serve `index.html`. No rewrites are needed.

Opening `dist/index.html` directly from the file system (`file://`) is not supported by browsers for WebGL textures
and video; use any local server instead, for example:

```bash
npx serve dist
```

## Background videos

Animated backgrounds are loaded from `public/assets/backgrounds/<scene>.mp4` (or `.webm`) with the poster PNG of the
same scene as a fallback until the first frame plays. See `docs/scene-asset-manifest.md` for the exact file name per
scene and its Figma source. If a video file is absent, the poster is shown.

## Controls

The experience uses three gestures: **tap**, **hold** and **drag** (mouse, touch or pen). Keyboard: Enter / Space
(tap and hold), arrow keys (move and drag), Esc (pause). Settings include reduced motion and sound.

## Tests

```bash
npm test
```

```bash
npm run test:e2e
```

Unit tests use Vitest; end-to-end tests use Playwright against the production build. Test-only debug hooks are enabled
only with the `?test` query parameter or in development.

## Project structure

- `src/narrative/` storyboard as data (beats, transitions, light targets, events for sound)
- `src/engine/` canvas host, relational light and heartbeat state, optical field, transitions
- `src/motion/` springs, noise, affective trajectories (arc-length motion on the authored Figma paths), crowd, flight
- `src/shaders/` glass, aura, light field and transition materials
- `src/scenes/` prologue, scenes and endings; `src/graph/` Graph World; `src/ui/` minimal controls
- `public/assets/` original Figma assets (characters, components, graph, backgrounds)
- `docs/` scene-asset manifest, research-to-implementation traceability, QA report (not part of the site)
