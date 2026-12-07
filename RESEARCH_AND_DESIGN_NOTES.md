# Research and Design Notes

**Purpose:** Preserve the current direction and evidence for future contributors, including another AI model or a local model. Separate confirmed repository facts from proposals; verify external provider terms before implementation or release.

## Current repository facts

- The active entry point is `index.html` → `src/main.js`.
- The existing scene is a stylized, small-scale neighborhood built with Three.js. The truck visual is a miniature model; the game currently has a synthetic neighborhood rather than real Seattle streets.
- Rapier3D is used by `TruckPhysicsController.js`; campaign/delivery mechanics are in `PaperboySystem.js`.
- Vite supplies the dev/build workflow and a local JSON-file leaderboard middleware. This is not a hosted, multi-user persistence service.
- `src/App.tsx` returns `null`, and `src/main.tsx` is not loaded by `index.html`. The existing TypeScript check reports JSX/import configuration errors for this unused entry.
- `npm run build` succeeded during the initial review, with a large-bundle warning and a generated JavaScript chunk around 3 MB before gzip. The Vite build plugin fetches GLB assets from an external host.
- There is no test suite or test script in the package manifest.

## User's product direction

- First real-world campaign setting: Seattle.
- Levels progressively unlock different neighborhoods and landmark areas.
- Intended inspiration: Paperboy delivery gameplay, kart racing, and a GTA 2-like top-down/open-city feel. These are references for gameplay mood, not a request to copy protected assets or branding.
- Long-term platforms: browser, Android, and PC.
- Long-term modes: online co-op and PvP.
- Preserve AI credits by avoiding redundant research, unnecessary delegation, and broad tool calls while retaining necessary implementation and verification quality.
- GitHub-first reuse is a priority: for each new capability, search for high-adoption, trusted open-source projects before spending effort designing a custom implementation. Reuse/adapt as much existing code and functionality as responsibly fits.
- An initial pool of 50 GitHub candidates has been collected in `REPO_SHORTLIST.md`; repository stars, license metadata/text, recent push, and archive status were screened. The list is not a full security, code, or compatibility audit, and no new candidate is selected yet.

## Proposed design (not implemented)

### Seattle district progression

Possible campaign order, subject to route design and map-provider coverage:

1. Queen Anne / Seattle Center — introductory residential routes; Space Needle as a skyline/navigation landmark.
2. Belltown / Pike Place / Waterfront — denser streets and market/waterfront routes.
3. Capitol Hill — tighter urban blocks and park-side routes.
4. Fremont / Wallingford — canal crossings and neighborhood routes.
5. Ballard — residential and maritime-area routes near the Locks.
6. Pioneer Square / SODO — stadium/warehouse routes for advanced races and deliveries.

Keep districts bounded and contiguous. Completion objectives should unlock the next district, while prior districts remain available for replay/free roam. Landmarks should influence route choices and missions, not serve only as scenery.

### Realism approach

- Consider real-world 3D tiles as a visual backdrop, not a complete game world.
- Add game-owned roads/navigation, collision proxies, mission objects, vehicles, traffic, and other interactive assets.
- Photogrammetry can look convincing at typical map-view distances, but may be distorted, stale, or unsuitable for close ground-level inspection. It does not provide dependable gameplay collisions or interactive building interiors.
- Keep a stylized fallback and tune detail/streaming for Android.
- A miniature truck and a real-world map may create a scale mismatch. Decide explicitly whether the final game remains diorama-sized or moves to life-size vehicle scale; test camera, road widths, vehicle handling, and tile detail before choosing.

### Candidate technology boundary

- Current rendering: Three.js.
- A Cesium-based or other 3D Tiles renderer may supply the real-world scene. Treat it as a candidate integration, not a selected dependency.
- Keep map-provider code behind a narrow adapter so progression, missions, physics, and UI do not depend on a vendor-specific API.
- Multiplayer, if pursued, should use an authoritative server for progression and competitive outcomes; the client may predict movement for responsiveness.
- Search existing, mature projects and libraries before designing replacement systems. Prefer reuse of complete, well-bounded capabilities (including tooling and platform support) when evidence supports the fit.
- Evaluate each candidate for license and attribution obligations, recent maintenance/releases, security history, tests, supported platforms, active dependencies, integration complexity, performance, and recurring API/hosting costs. Stars and marketing claims are not enough.
- Prefer consuming a supported package or integrating an upstream module over bulk-copying source. Keep a record of source URL, exact version/commit, license, required notices, and any local patches. Do not copy restricted map imagery/data or code with incompatible terms.

## Research references and caveats

- [God's Eye View repository](https://github.com/bilawalsidhu/gods-eye-view): candidate reference for a browser-based real-world globe client. Confirm the intended upstream repository, license, architecture, and reuse permissions before adopting code. It should not be assumed to be a game engine.
- [Google Photorealistic 3D Tiles documentation](https://developers.google.com/maps/documentation/tile/3d-tiles): Google documents access to Photorealistic 3D Tiles through compatible renderers such as CesiumJS. Verify current Seattle coverage and terms for the intended application.
- [Google Map Tiles API policies](https://developers.google.com/maps/documentation/tile/policies): attribution requirements and restrictions on caching/exporting Google Maps content affect architecture. Review current terms with the intended commercial/distribution model before shipping.

These references do not establish Seattle neighborhood coverage, current costs, performance on target devices, or permission for every planned use. The candidate shortlist is only an initial metadata screen, not a full audit; do not treat any candidate as selected. These are open research items, not settled decisions.

The initial GitHub candidate pool and its screening limitations are documented in [REPO_SHORTLIST.md](REPO_SHORTLIST.md). It supports discovery, not blind copying or an automatic dependency choice.

## Reuse and upstream review checklist

For each substantial feature area (world rendering, geospatial/collision data, multiplayer, accounts/persistence, platform packaging, performance tooling):

1. Search for highly rated/high-adoption GitHub projects and maintained libraries that solve the same problem; use popularity to discover candidates, not as the trust verdict.
2. Verify repository identity, license and notices, release/maintenance history, security posture, automated tests, dependencies, supported devices, and whether the project accepts the intended product use.
3. Check whether the candidate works with the current Three.js/Rapier/Vite stack. Build a small compatibility proof before replacing current systems; compare integration/upgrade burden, runtime performance, resource/service costs, and failure modes.
4. Reuse a suitable existing solution before investing in a bespoke design. If credible candidates do not fit, record what was evaluated and why before building new.
5. Record the decision, sources, exact upstream version/commit, and attribution requirements. Prefer upstream contributions or thin adapters over a long-lived private fork.

Reuse is a strong preference, not permission to import code blindly. Do not trade away licensing compliance, security, reliability, or the user's budget to maximize the amount of copied code.

## Open decisions

- Which exact God's Eye repository/upstream does the user mean, and is it licensed/structured for integration or only useful as a technical reference?
- Which map provider and usage model meet Seattle coverage, attribution, budget, commercial rights, and Android needs?
- Is the desired final scale miniature-diorama or full-size vehicle/world?
- What should count as district completion and unlock progression?
- What initial online player count and co-op/PvP modes are worth targeting?
- Which Android and PC devices are the minimum support targets?

## How to update these notes

Record each significant decision with its date, evidence/source, tradeoffs, and whether it is final or still a proposal. Preserve uncertainty instead of turning an assumption into a fact.
