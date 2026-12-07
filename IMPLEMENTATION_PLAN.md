# Implementation Plan

**Status:** Discovery/design plus a standalone zero-cost Seattle map-data preview. The game scene still has no real-world map integration, district progression, or multiplayer. Treat this as a living plan; update decisions and checkboxes as evidence changes.

## Product goal

Evolve Red Truck Dealer into a browser-first, real-world Seattle delivery-driving game with a campaign that unlocks neighborhoods and landmark areas. Preserve the approachable Paperboy / kart-racing loop while evaluating optional co-op and PvP. Target browser first, then Android and PC.

## Principles

- Prove the driving-and-delivery loop in one small area before expanding the map or player count.
- Keep map rendering, game-owned gameplay geometry, and campaign progression as separate responsibilities.
- Treat provider coverage, billing, attribution, and data-use terms as release requirements.
- **Hard budget: $0.** Do not add paid or metered APIs, subscriptions, required billing keys, or runtime services that can create charges. Prefer locally bundled public data and existing open-source dependencies; record any limits or service costs before proposing an exception.
- Use simplified, game-owned collision and navigation data; don't assume captured map meshes are usable physics geometry.
- Design performance tiers for Android early, without making mobile the constraint on the desktop visual target.
- Avoid introducing a production multiplayer backend until the single-player district slice is compelling.
- Make GitHub project discovery the first step for every new capability, before spending effort on a bespoke design. Start with high-adoption, trusted open-source candidates and reuse/adapt a suitable existing solution before considering a replacement.
- Use stars, ratings, forks, and adoption as discovery signals, not proof of trust. Accept a dependency or upstream module only after checking license compatibility, maintenance/release health, security posture, test quality, platform support, integration cost, performance, and ongoing service costs.
- If no candidate fits, document which credible options were considered and why they failed before designing a new system. Prefer a maintained dependency or isolated adapter over copying large code blocks. If code is vendored, preserve its license/notices and record the upstream URL, version/commit, and local changes.

## Milestones

### 0. Verify the map and product constraints

- [ ] Confirm which exact “God's Eye” repository/upstream is intended and whether its license and architecture suit this use.
- [ ] Triage the initial 50 candidates in `REPO_SHORTLIST.md`; deeply verify the best-fit projects for mapping, multiplayer, assets, AI, packaging, and testing before choosing any.
- [ ] Record license, attribution, maintenance, security, dependency, platform, integration, and operating-cost evidence for each selected candidate; reject or hold anything that fails a gate.
- [x] Verify the NASA-AMMOS 3D Tiles renderer package/license and Three.js peer compatibility; the renderer is free, but does not include Seattle map data.
- [x] Find and bundle a bounded Seattle building/street data sample from the City of Seattle's free GeoData portal; the preview has no live map-service dependency.
- [ ] Confirm the included datasets' distribution/attribution requirements before release.
- [ ] Inspect the Queen Anne / Kerry Park preview from the intended driving camera on desktop and a representative Android device.
- [ ] Find a $0 source for useful elevation/building-height detail, or record that the initial scene must use estimated massing and flat terrain.
- **Exit:** a documented no-cost data path with checked terms/attribution, plus a sourced shortlist of reusable components and any license, performance, or fidelity blockers. Do not select a metered imagery provider under the current budget constraint.

### 1. Seattle visual and driving vertical slice

- [x] Create a standalone visual preview around Queen Anne / Kerry Park from bundled Seattle GIS building footprints and streets.
- [ ] Build one bounded, playable Queen Anne route with a recognizable landmark.
- [ ] Integrate real-world geometry only from sources that can be bundled and used under verified terms; the current preview is not yet a playable scene.
- [ ] Add a game-owned road/navigation graph and simplified collision geometry for the playable route.
- [ ] Add one complete delivery objective, one replayable score challenge, and a checkpoint/respawn flow.
- [ ] Keep the existing stylized scene as a fallback while testing map quality and performance.
- **Exit:** a reliable end-to-end route that feels good to drive, runs at an agreed frame-rate/quality target on browser desktop and a target Android device, and does not add recurring cost.

### 2. Data-driven district campaign

- [ ] Define a district/level manifest: bounds, routes, landmarks, objectives, unlock requirements, and performance profile.
- [ ] Add saved campaign progression and clear unlock feedback.
- [ ] Prototype contiguous district transitions and map streaming without resetting the campaign.
- [ ] Build the next district (Belltown / Pike Place / Waterfront) only after the first slice is validated.
- **Exit:** a player can finish a district, unlock the next one, and return to previously unlocked content.

### 3. Multiplayer prototype

- [ ] Decide co-op/PvP modes, initial session size, persistence scope, and moderation requirements.
- [ ] Evaluate battle-tested self-hostable or peer-to-peer multiplayer options before implementing custom session, replication, or persistence infrastructure; do not assume reliable hosted multiplayer can be operated at $0 scale.
- [ ] Add client prediction/interpolation for driving, then test latency and reconnect behavior.
- [ ] Implement one co-op delivery objective and one PvP race/delivery mode before adding persistent-world features.
- **Exit:** a small, measurable playtest shows fair and stable multiplayer at the chosen session size.

### 4. Platform readiness and scale

- [ ] Fix or remove the unused React/TypeScript entry-point mismatch; add focused tests around campaign rules and movement.
- [ ] Profile rendering, memory, network use, and startup time on representative desktop and Android devices.
- [ ] Add quality tiers, input remapping/touch controls, pause/resume, and safe map-streaming failure behavior.
- [ ] Select Android and PC wrappers only after browser behavior and provider terms are validated.
- [ ] Reassess district streaming, operations cost, account security, and multiplayer hosting before expanding to more of Seattle.

## Immediate next action

Verify the bundled Seattle GIS data terms and attribution, then use the local preview to validate geometry quality and performance. Next, add freely reusable elevation/building-height detail if available and connect the static map to one playable route. Do not add a live paid/metered map provider, city-wide import, or unverified dataset.

## Handoff rules

When work resumes, first inspect repository status and this plan. Keep checked boxes limited to verified work, record important decisions in `RESEARCH_AND_DESIGN_NOTES.md`, and update this plan when priorities or assumptions change. Do not infer that a proposed milestone is implemented.
