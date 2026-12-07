# AI Handoff: Red Truck Dealer Seattle Direction

This is a continuation brief for a future AI contributor, including a model running locally or in a separate coding session. Read this first, then read `README.md`, `IMPLEMENTATION_PLAN.md`, and `RESEARCH_AND_DESIGN_NOTES.md`. Treat repository state and user clarification as authoritative if they differ from this snapshot.

## User's direction

The user wants to explore evolving Red Truck Dealer into a real-world Seattle open-world driving/delivery game, inspired by Paperboy, kart racing, and the feel of GTA 2. Districts and city landmark areas should unlock as the campaign progresses. Long-term goals include online co-op/PvP and browser, Android, and PC support. The user asked how realistic the graphics can become and is interested in real map/neighborhood rendering.

The user explicitly asked to conserve AI credits because they cannot purchase more. Avoid unnecessary delegation, repeated research, broad scans, and redundant tool calls, but do not skip necessary reasoning, implementation, or verification.

The user explicitly wants GitHub-first development: before spending effort designing a custom implementation for any new capability, search for high-rated/high-adoption, trusted open-source projects that may already solve it. Lean heavily on battle-tested repositories and reuse/adapt as much proven code and functionality as is practical to make the game reliable, optimize it, and grow it. Stars/ratings are discovery signals, not proof of trust. Verify license/attribution, maintenance, security, tests, platform compatibility, performance, and ongoing costs; record upstream versions and preserve notices. If credible candidates do not fit, document what was evaluated and why before designing from scratch.

## What this AI completed

- Explored the project structure, active entry point, dependencies, major modules, build setup, and leaderboard approach.
- Confirmed `index.html` loads `src/main.js`; `src/App.tsx` returns `null` and the React entry is not used by the game page.
- Confirmed the repository is a Three.js browser game with Rapier3D vehicle physics, Vite build tooling, plain HTML/CSS HUD, procedural visuals/audio, and a local Vite JSON-file leaderboard.
- Ran `npm run build` successfully during initial exploration; it emitted a large-chunk warning. A TypeScript check reported JSX/import-path configuration errors for `src/main.tsx`. There is no test script/test suite in the package manifest.
- Researched map imagery at a high level. Google Photorealistic 3D Tiles can be rendered by compatible renderers such as CesiumJS; Google requires attribution and its policies restrict caching/exporting map data. Coverage, cost, terms for the intended product, and device performance remain unverified.
- Recommended a hybrid approach: map tiles for visual context, game-owned road/navigation/collision data and gameplay objects, one bounded Seattle district first, then progression and multiplayer later.
- Proposed, but did not implement, district order: Queen Anne / Seattle Center; Belltown / Pike Place / Waterfront; Capitol Hill; Fremont / Wallingford; Ballard; Pioneer Square / SODO.
- Added `README.md`, `IMPLEMENTATION_PLAN.md`, and `RESEARCH_AND_DESIGN_NOTES.md`. These are documentation only. No game feature, map provider, multiplayer system, or platform packaging was implemented.
- Queried GitHub metadata and created `REPO_SHORTLIST.md` with 50 categorized candidates, star counts, license evidence, last-push dates, fit/caveats, and suggested combinations. This is an initial screen, not a full code/security/platform audit; no candidate has been adopted.
- Linked the docs and the current roadmap. Review current `git status` before making any changes; don't assume this branch or worktree is the same in a later session.

## What remains

The user has not selected a map provider, approved a map API/billing arrangement, confirmed the exact “God's Eye” upstream repository/license, or decided whether the finished game should remain miniature/diorama scale or become full-size. Do not silently decide these as settled product requirements.

The immediate roadmap task is Milestone 0 in `IMPLEMENTATION_PLAN.md`: deeply vet the highest-fit entries in `REPO_SHORTLIST.md` before custom design (especially 3DTilesRendererJS vs. Cesium and Colyseus vs. Nakama), then verify Seattle provider coverage/terms/cost and test visual quality/performance for a small Queen Anne / Seattle Center slice. The previous recommendation is not proof that the selected district has adequate coverage or that provider terms permit the intended distribution.

## Instructions for continuing work

1. Inspect `git status` and read the three project docs before editing. Preserve user changes and don't overwrite unrelated dirty files.
2. Keep the scope to the current milestone. Do not begin city-wide map integration, multiplayer infrastructure, or platform packaging before the map/scale/provider proof of concept is validated.
3. Before proposing bespoke infrastructure or a rewrite, search for high-adoption, trusted GitHub repositories/libraries that already address the need. Start with `REPO_SHORTLIST.md`, then evaluate current upstream/license/security/maintenance and integration fit; record candidate URLs and exact versions. Don't treat stars alone as proof or merge incompatible features just to maximize reuse. Only spend substantial design effort on a new implementation after documenting why viable candidates are unsuitable.
4. If the task is investigation only, update the research notes with sources, date, limitations, and whether each conclusion is confirmed or proposed.
5. If implementation is explicitly requested, make a small vertical slice with the narrowest necessary changes. Reuse a suitable upstream component where possible; keep rendering/provider code separate from gameplay and campaign state. Use a game-owned navigation/collision layer.
6. Verify the exact behavior changed. Run targeted checks; note existing build/typecheck limitations separately from regressions caused by new code.
7. Update `IMPLEMENTATION_PLAN.md` when milestone status, priorities, or assumptions change, and update this handoff when meaningful work is completed or decisions change. Keep all docs factual and concise enough for another model to follow.

## Research links

- [Candidate God's Eye View repository](https://github.com/bilawalsidhu/gods-eye-view) — inspect the exact upstream, license, and architecture before considering reuse; it is not assumed to be a game engine.
- [Google Photorealistic 3D Tiles](https://developers.google.com/maps/documentation/tile/3d-tiles)
- [Google Map Tiles API policies](https://developers.google.com/maps/documentation/tile/policies)

Use the latest official provider documentation when researching. Do not store API keys or secrets in the repository or handoff.
