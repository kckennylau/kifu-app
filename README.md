# Kifu

A Go (igo) game recorder for iPhone, installed from Safari with Add to Home Screen.

- `docs/` is the app, served by GitHub Pages. No build step.
- `npm test` runs the rules and SGF tests; `npm run serve` serves it locally.
- On every release, change `VERSION` in `docs/sw.js` so phones fetch the update.
