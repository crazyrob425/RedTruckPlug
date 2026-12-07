# Initial GitHub Reuse Shortlist: 50 Projects

**Screening snapshot:** GitHub repository metadata queried on 2026-12-06 Pacific time. Star counts and last-push dates change. GitHub reports push timestamps in UTC, so a few pushes dated Dec. 7 UTC occurred on Dec. 6 Pacific time.

This is a researched candidate pool, **not** a declaration that all 50 are safe or suitable to integrate. The initial screen checked repository metadata (stars, license identifiers or license text, last push, and archived status). It did not audit every codebase, security advisory, dependency tree, build, API, or current platform support. Before adopting any candidate, review its current license and notices, releases/maintenance, security history, tests, dependencies, compatibility, performance, and operating costs.

Stars help prioritize discovery; they do not prove trust or code quality. License identifiers below are from GitHub metadata unless marked “verified from license file.” Do not combine every project in a category: several are alternative solutions.

## 1. Seattle maps, tiles, and routing

| # | Repository | Stars | License | Last push (UTC) | Candidate use and fit |
|---:|---|---:|---|---|---|
| 1 | [CesiumGS/cesium](https://github.com/CesiumGS/cesium) | 16,020 | Apache-2.0 | 2026-12-04 | Mature geospatial globe/3D Tiles renderer. Evaluate for Earth-scale streaming; integration with the existing Three.js scene needs a proof of concept. |
| 2 | [NASA-AMMOS/3DTilesRendererJS](https://github.com/NASA-AMMOS/3DTilesRendererJS) | 2,554 | Apache-2.0 | 2026-12-06 | Three.js-compatible 3D Tiles renderer. Verified `3d-tiles-renderer` v0.5.4 supports Three.js >=0.167 (the project uses 0.183.2); the renderer does not include Seattle data, so it is held under the $0 constraint until a reusable, terms-cleared tileset is found. |
| 3 | [maplibre/maplibre-gl-js](https://github.com/maplibre/maplibre-gl-js) | 12,267 | BSD-3-Clause, verified from license file | 2026-12-06 | Vector-map rendering for map/routing views and lower-cost 2D context; not a photogrammetry renderer. |
| 4 | [maplibre/martin](https://github.com/maplibre/martin) | 4,119 | Apache-2.0 | 2026-12-07 | Self-hosted vector-tile server/tooling. Useful only if hosting and updating map data is justified. |
| 5 | [Project-OSRM/osrm-backend](https://github.com/Project-OSRM/osrm-backend) | 8,272 | BSD-2-Clause | 2026-12-06 | Fast OpenStreetMap routing backend; evaluate as one route-graph option, not as the game physics/collision system. |
| 6 | [valhalla/valhalla](https://github.com/valhalla/valhalla) | 6,520 | MIT, verified from `COPYING` | 2026-12-04 | OpenStreetMap routing engine with a different feature/operations tradeoff from OSRM and GraphHopper. |
| 7 | [graphhopper/graphhopper](https://github.com/graphhopper/graphhopper) | 6,844 | Apache-2.0 | 2026-12-04 | Alternative OSM routing service/library; Java backend means additional deployment/runtime considerations. |
| 8 | [felt/tippecanoe](https://github.com/felt/tippecanoe) | 1,643 | BSD-2-Clause | 2026-12-01 | Generates vector tiles from geospatial data; data-source licenses/attribution still apply separately. |

## 2. 3D rendering, effects, and asset optimization

| # | Repository | Stars | License | Last push (UTC) | Candidate use and fit |
|---:|---|---:|---|---|---|
| 9 | [mrdoob/three.js](https://github.com/mrdoob/three.js) | 120,523 | MIT | 2026-12-06 | Existing renderer and scene graph. Prefer extending it over replacing the engine without measured need. |
| 10 | [pmndrs/react-three-fiber](https://github.com/pmndrs/react-three-fiber) | 34,187 | MIT | 2026-12-06 | React renderer for Three.js; only a candidate if a deliberate React/UI architecture migration is justified. |
| 11 | [pmndrs/drei](https://github.com/pmndrs/drei) | 10,242 | MIT | 2026-12-07 | High-value helpers for React Three Fiber; depends on adopting that ecosystem. |
| 12 | [pmndrs/postprocessing](https://github.com/pmndrs/postprocessing) | 3,044 | Zlib | 2026-11-22 | Three.js post-processing effects to compare with the current custom EffectComposer passes. |
| 13 | [gkjohnson/three-mesh-bvh](https://github.com/gkjohnson/three-mesh-bvh) | 3,612 | MIT | 2026-12-06 | Accelerated mesh raycasts and spatial queries; could help selection, collision queries, or interaction on dense scenes. |
| 14 | [donmccurdy/glTF-Transform](https://github.com/donmccurdy/glTF-Transform) | 2,126 | MIT | 2026-11-30 | glTF tooling for reducing and preparing 3D assets in a repeatable pipeline. |
| 15 | [zeux/meshoptimizer](https://github.com/zeux/meshoptimizer) | 9,169 | MIT | 2026-12-04 | Mesh optimization/compression techniques for asset size and rendering efficiency. |
| 16 | [BabylonJS/Babylon.js](https://github.com/BabylonJS/Babylon.js) | 26,603 | Apache-2.0 | 2026-12-06 | Mature web 3D engine and feature reference; an alternative engine, not a component to layer onto Three.js. |
| 17 | [playcanvas/engine](https://github.com/playcanvas/engine) | 17,443 | MIT | 2026-12-07 | Web graphics/game engine and editor ecosystem; compare only if Three.js constraints prove substantial. |
| 18 | [pixijs/pixijs](https://github.com/pixijs/pixijs) | 49,047 | MIT | 2026-12-01 | Fast 2D renderer for HUD/effects reference or a carefully isolated overlay; avoid a second renderer unless profiling justifies it. |

## 3. Driving, simulation, and game logic

| # | Repository | Stars | License | Last push (UTC) | Candidate use and fit |
|---:|---|---:|---|---|---|
| 19 | [dimforge/rapier](https://github.com/dimforge/rapier) | 6,245 | Apache-2.0 | 2026-11-01 | Upstream for the Rapier 3D physics package already used by the game. Improve integration before swapping physics engines. |
| 20 | [pmndrs/cannon-es](https://github.com/pmndrs/cannon-es) | 2,098 | MIT | 2024-01-06 | Lightweight JavaScript physics alternative/reference; last push is old, so do not adopt without a fresh activity and compatibility check. |
| 21 | [jrouwe/JoltPhysics.js](https://github.com/jrouwe/JoltPhysics.js) | 593 | MIT | 2026-11-21 | WebAssembly-backed Jolt physics option; smaller adoption signal, so compare on target hardware before considering a migration. |
| 22 | [recastnavigation/recastnavigation](https://github.com/recastnavigation/recastnavigation) | 8,448 | Zlib | 2026-02-27 | Established navigation-mesh generation/pathfinding for pedestrian or agent movement; not a substitute for road routing. |
| 23 | [donmccurdy/three-pathfinding](https://github.com/donmccurdy/three-pathfinding) | 1,380 | MIT | 2026-10-06 | Navigation-mesh utilities integrated with Three.js; test whether the bounded district geometry suits its workflow. |
| 24 | [Mugen87/yuka](https://github.com/Mugen87/yuka) | 1,468 | MIT | 2026-12-03 | JavaScript game-AI behaviors, steering, and vehicle/agent logic; promising for traffic and rival-driver prototypes. |
| 25 | [phaserjs/phaser](https://github.com/phaserjs/phaser) | 40,978 | MIT | 2026-12-05 | Mature 2D game framework and examples for arcade mechanics, input, and progression ideas; not a drop-in 3D engine. |

## 4. Multiplayer and game services

| # | Repository | Stars | License | Last push (UTC) | Candidate use and fit |
|---:|---|---:|---|---|---|
| 26 | [colyseus/colyseus](https://github.com/colyseus/colyseus) | 7,630 | MIT | 2026-11-28 | TypeScript/Node room-based multiplayer framework; strong candidate for a small authoritative co-op/PvP prototype. |
| 27 | [heroiclabs/nakama](https://github.com/heroiclabs/nakama) | 13,824 | Apache-2.0 | 2026-12-04 | Broader game backend with matchmaking, leaderboards, chat, and multiplayer; evaluate hosting/operations and scope before adoption. |
| 28 | [socketio/socket.io](https://github.com/socketio/socket.io) | 63,283 | MIT | 2026-12-03 | Mature event-based real-time transport for lobbies and application messages; does not itself make game outcomes authoritative. |
| 29 | [uNetworking/uWebSockets.js](https://github.com/uNetworking/uWebSockets.js) | 9,203 | Apache-2.0 | 2026-11-24 | High-performance, lower-level WebSocket server; use only if profiling requires its extra implementation/operations complexity. |
| 30 | [geckosio/geckos.io](https://github.com/geckosio/geckos.io) | 1,489 | BSD-3-Clause | 2026-03-27 | WebRTC/UDP-like game networking candidate; assess current maintenance, NAT behavior, and mobile/browser reliability. |
| 31 | [partykit/partykit](https://github.com/partykit/partykit) | 5,753 | MIT | 2026-10-09 | Stateful room/multiplayer application framework; evaluate platform/hosting coupling and service terms. |

**Do not stack all networking choices.** Shortlist one authoritative multiplayer framework/backend first; add a separate transport only if a proven requirement remains.

## 5. Interface, animation, and visual design

| # | Repository | Stars | License | Last push (UTC) | Candidate use and fit |
|---:|---|---:|---|---|---|
| 32 | [radix-ui/primitives](https://github.com/radix-ui/primitives) | 19,813 | MIT | 2026-12-06 | Accessible UI primitives for React; current game UI is plain HTML/CSS, so evaluate migration/integration cost first. |
| 33 | [motiondivision/motion](https://github.com/motiondivision/motion) | 36,149 | MIT | 2026-12-06 | DOM/React motion library for polished HUD and menu animation; use only where it improves the current UI. |
| 34 | [juliangarnier/anime](https://github.com/juliangarnier/anime) | 75,538 | MIT | 2026-12-01 | DOM/SVG/CSS/canvas animation candidate for menus, transitions, and HUD effects. |
| 35 | [theatre-js/theatre](https://github.com/theatre-js/theatre) | 13,266 | Apache-2.0 | 2024-08-14 | Timeline/motion-design authoring for cinematic sequences; old last-push date requires a maintenance check before adoption. |
| 36 | [georgealways/lil-gui](https://github.com/georgealways/lil-gui) | 1,664 | MIT | 2025-10-12 | Lightweight developer/debug controls; useful for tuning, not a finished player-facing UI. |
| 37 | [cocopon/tweakpane](https://github.com/cocopon/tweakpane) | 4,848 | MIT | 2026-03-15 | Developer-facing runtime parameter panel for visual/physics tuning; not a substitute for accessible game menus. |
| 38 | [lucide-icons/lucide](https://github.com/lucide-icons/lucide) | 26,333 | ISC, verified from license file | 2026-12-06 | Consistent open icon family for HUD/menu design; preserve required notices. |

## 6. Sound and music

| # | Repository | Stars | License | Last push (UTC) | Candidate use and fit |
|---:|---|---:|---|---|---|
| 39 | [goldfire/howler.js](https://github.com/goldfire/howler.js) | 25,481 | MIT | 2025-11-23 | Cross-browser audio asset playback and sprites; compare with the existing custom Web Audio synthesis and sound handling. |
| 40 | [Tonejs/Tone.js](https://github.com/Tonejs/Tone.js) | 15,022 | MIT | 2026-12-05 | Web Audio synthesis, timing, and interactive music; useful for procedural sound/music experiments. |
| 41 | [pixijs/sound](https://github.com/pixijs/sound) | 483 | MIT | 2026-12-06 | Audio playback and filters within the PixiJS ecosystem; lower priority unless Pixi is selected. |
| 42 | [KilledByAPixel/ZzFX](https://github.com/KilledByAPixel/ZzFX) | 823 | MIT | 2026-11-03 | Tiny procedural sound-effect synthesizer for lightweight arcade feedback; evaluate quality and accessibility. |

## 7. AI and local-model tools

| # | Repository | Stars | License | Last push (UTC) | Candidate use and fit |
|---:|---|---:|---|---|---|
| 43 | [huggingface/transformers.js](https://github.com/huggingface/transformers.js) | 16,482 | Apache-2.0 | 2026-12-03 | Optional browser-side ML inference; model downloads, device load, and each model's license must be assessed. |
| 44 | [ollama/ollama](https://github.com/ollama/ollama) | 189,399 | MIT | 2026-12-05 | Local model runner for developer workflows or optional local services; not a lightweight browser runtime. Model licenses vary. |
| 45 | [ggml-org/llama.cpp](https://github.com/ggml-org/llama.cpp) | 137,959 | MIT | 2026-12-07 | Local inference runtime; investigate only for a clearly valuable optional AI feature, accounting for device resources and model terms. |

AI should not be a required paid service or core-game dependency. Begin with deterministic, conventional game AI such as Yuka-style steering/behavior; only add language/ML features after a no-cost, device-appropriate use case is demonstrated.

## 8. Packaging, build, and quality

| # | Repository | Stars | License | Last push (UTC) | Candidate use and fit |
|---:|---|---:|---|---|---|
| 46 | [ionic-team/capacitor](https://github.com/ionic-team/capacitor) | 17,233 | MIT | 2026-12-04 | Package the browser game as an Android app and access native capabilities through plugins; validate WebGL performance and plugin terms. |
| 47 | [tauri-apps/tauri](https://github.com/tauri-apps/tauri) | 113,654 | Apache-2.0 | 2026-12-06 | Lightweight desktop wrapper for a web frontend; verify current platform support and webview behavior. |
| 48 | [vitejs/vite](https://github.com/vitejs/vite) | 84,477 | MIT | 2026-12-07 | Existing build tool; study its asset/code-splitting and plugin features before adding new tooling. |
| 49 | [microsoft/playwright](https://github.com/microsoft/playwright) | 101,974 | Apache-2.0 | 2026-12-06 | Browser automation for smoke, input, HUD, and regression tests. |
| 50 | [vitest-dev/vitest](https://github.com/vitest-dev/vitest) | 17,682 | MIT | 2026-12-07 | Vite-native unit/integration test runner for campaign, unlock, and utility logic. |

## Best first combinations to evaluate

These are **shortlists for proof**, not approved migrations:

1. **Real Seattle scene:** compare `NASA-AMMOS/3DTilesRendererJS` (direct Three.js integration) against `CesiumGS/cesium` (full globe stack). Test one small district before choosing. Map imagery/data provider and licensing are separate decisions from the renderer.
2. **Efficient scene assets:** keep Three.js and Rapier; test `three-mesh-bvh` for spatial queries and `glTF-Transform`/`meshoptimizer` for asset pipelines. Measure before and after on desktop and Android.
3. **Road/agent behavior:** keep the existing driving physics; evaluate `Yuka` for agent steering and `RecastNavigation` or `three-pathfinding` for pedestrian/agent navigation. Use actual road graphs for cars where navmeshes are a poor fit.
4. **Online sessions:** prototype with **either** Colyseus or Nakama and make the server authoritative for outcomes. Socket.IO and uWebSockets.js are transport choices, not additional gameplay backends to combine by default.
5. **Polished interface/audio:** try one animation library (Motion or Anime.js) and Lucide icons with the existing DOM HUD. Evaluate Howler for asset playback and Tone.js only where procedural synthesis improves the current audio.
6. **Cross-platform quality:** keep Vite/browser as the base; prove Capacitor on Android and Tauri on PC separately. Add Vitest for rules and Playwright for browser flows.

## Repositories intentionally not promoted

- `systemed/tilemaker` is popular and active, but its license text is the nonstandard WTFPL; do not adopt without explicit legal review.
- `qiao/PathFinding.js` has many stars but no license detected in the repository metadata/root listing; do not reuse its code until a valid license is confirmed.
- `greensock/GSAP` has high adoption, but the GitHub API did not identify an OSI license. It is omitted from this open-source shortlist pending license review.
- `modelcontextprotocol/servers` describes a mixed licensing transition and is developer tooling, not game runtime code; evaluate individual server licenses if relevant.
- `behavior3/behavior3js` has low adoption and its last push was in 2021; it did not pass the initial maintenance screen.

## Next research gate

Review the highest-fit candidates first: the Three.js 3D Tiles renderer vs. Cesium, map/road data terms, Colyseus vs. Nakama, and the asset optimization tools. For each, inspect the current release, security advisories, tests, license/attribution, support matrix, and dependencies; run the smallest local compatibility proof. Record a clear adopt/hold/reject decision and why before building equivalent features.
