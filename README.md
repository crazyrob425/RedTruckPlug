# Red Truck Dealer

A browser-based 3D delivery-driving game prototype. The current game combines neighborhood deliveries, campaign progression, truck upgrades, and a leaderboard with a stylized Three.js scene.

## Current state

- **Runtime:** `index.html` loads `src/main.js`, the active Three.js game entry point.
- **Gameplay:** `src/gameplay/PaperboySystem.js` manages deliveries, campaign state, upgrades, scoring, and day progression.
- **Driving:** `src/physics/TruckPhysicsController.js` uses Rapier3D for vehicle collisions and movement.
- **Visuals:** `src/scene/` builds the neighborhood, vehicle, and supporting scene elements.
- **Audio:** `src/audio/WebAudioSynth.js` provides game audio.
- **Leaderboard:** `src/network/LeaderboardClient.js` uses a local browser fallback and `/api/leaderboard`; the Vite middleware stores its local board in a JSON file.
- **Seattle preview:** `/seattle-preview.html` renders a small Queen Anne / Kerry Park area from bundled Seattle GIS data with the existing Three.js dependency. It is a visual prototype, not yet part of gameplay; building heights are estimates and terrain is flat.
- **Build:** Vite, Three.js, Rapier3D, and React 19 are dependencies. React is not currently used by the active game entry point; `src/App.tsx` returns `null`.

The game scene does **not** yet use real Seattle geometry, neighborhood unlocks, online multiplayer, a production leaderboard service, or Android/PC packaging. The Seattle preview loads local files only and makes no live map or paid API calls.

## Run locally

Install dependencies with `npm install`, then run `npm run dev`. The dev server is configured for port 3000.

Open `http://localhost:3000/seattle-preview.html` to inspect the bundled Seattle data prototype.

`npm run build` makes a production build and the Vite build plugin downloads four GLB models from Google's hosted starter-app assets. A network connection is therefore currently required for a clean production build, although this does not use a paid API or billing key. There is no `test` script at present.

`npm run lint` runs `tsc --noEmit`. The current TypeScript configuration reports errors for the unused React entry (`src/main.tsx`); this is known tooling debt, not evidence that the game runtime has been typechecked.

## Product direction under consideration

Explore a browser-first, Seattle-based open-world campaign: contiguous neighborhood districts unlock as the player completes delivery and race objectives. The hard project constraint is $0: prefer bundled, reusable public data and existing open-source dependencies; do not add paid APIs, metered services, subscriptions, or required billing keys. A real-world 3D map may provide visual context, while game-owned road/collision data and assets provide reliable gameplay. Co-op/PvP multiplayer and Android/PC distribution are longer-term goals, not implemented features; reliable online hosting at scale may not remain free.

## Reuse strategy

Start each new capability by finding high-adoption, trusted open-source GitHub projects that may already solve it; assess and reuse a suitable project before spending effort designing a replacement. Stars and ratings help discover candidates, but are not proof of trust: check maintenance, security, tests, license, platform fit, and cost. Preserve notices and isolate integrations so they can be replaced if needed.

See [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) for proposed milestones, [RESEARCH_AND_DESIGN_NOTES.md](RESEARCH_AND_DESIGN_NOTES.md) for assumptions and design decisions, [REPO_SHORTLIST.md](REPO_SHORTLIST.md) for 50 initial GitHub reuse candidates, and [AI_HANDOFF.md](AI_HANDOFF.md) for a self-contained continuation brief for future AI contributors.
