# Adventure map implementation plan

GGRun's board will become a fixed-camera, isometric expedition. A player finishing a game in their HQ will see their token travel between recognizable places and understand what happened on arrival. A spectator opening the board will see the same geography, the current positions and the outcomes the season makes public.

## Implemented season settings

The public board, season archive and player HQ share two illustrated settings. Hosts can select Expedition or Fantasy in the Board stage of the season editor. Automatic resolves a mandatory fantasy tag or an exclusively fantasy category group through the season's pool rules. The fantasy template selects Fantasy. Per-cell genres can override a season's genre filter, so automatic selection ignores the global genre group when that option is enabled. A hand-picked catalogue can use the explicit setting. Both worlds present the same stops, rules and authoritative turn results.

![The fantasy board in the running application, showing the dwarven forge and cells 11 to 16](./adventure-map-preview.jpg)

The first production art set uses eight ImageGen landscape plates. Each WebP is cropped from a two-by-two source sheet and loaded when its sector is displayed. Numbers, routes, tokens and object symbols are separate interactive layers. Assets are stored in [the adventure artwork directory](../public/adventure/). Editable 3D models would be a separate art production step.

| Expedition | Fantasy |
| --- | --- |
| Pine pass and radio mast | Elderwood and carved arch |
| Quarry and service bridge | Dwarven forge and stone bridge |
| Reed marsh and pump house | Moonlit mire and ruined shrine |
| Lock gates and concrete towpath | High citadel and cobbled approach |

### Playtest record

- A participant and a spectator followed the same development season in separate browser sessions. A confirmed walk to a teleport ended at cell 12 in both views and in the saved player position.
- A second turn waited for a judge. Approval produced one saved move. The player received the private reward and the public board respected the season's visibility setting.
- At a 360 CSS pixel viewport, the fantasy map fitted the page. The teleport inspector showed its destination, and sector navigation moved from the grove into the forge. Each sector's WebP is 97–137 KB. Frame times on a physical Android device remain to be measured.

## The first playable scene

![Concept frame of the pine pass and quarry connected by a single road over a bridge](./adventure-map-concept.webp)

This static ImageGen concept sets the camera, materials and landmark scale for the pilot. It shows five stops from a proposed 12-stop section of a 40-cell season. Production terrain will export separately from the markers, token and supply icon.

A timber road leaves a pine pass. A radio mast stands above the last switchback. Below it, the same road crosses a service bridge and opens onto the terraced wall of a quarry. The player is on cell 8. In the pilot, the server confirms a four-cell forward move to the supply point on cell 12. The token follows the road across the bridge. The outline of cell 12 lights up on arrival. If the server awards an item, its icon and name appear where the player can read them. On another turn a shield can absorb a penalty. That landing needs its own visual and text, so a player can tell that the shield worked.

The bridge marks a change of place. Cell rules, inventory and status come from the season. A supply point can stand in either biome. A numbered stop, its symbol and the player's token must be legible over both landscapes.

## Art direction and rendering

Use modular WebP landscapes with an orthographic camera, consistent lighting and baked shadows. The browser composes the terrain, a vector route and interactive HTML markers in the same coordinate space. This fits a game with fixed stops and no camera rotation, and lets us spend detail on the places players pass. React and the existing Framer Motion integration handle interaction and playback.

| Biome | How players recognize it | Route and landmark |
| --- | --- | --- |
| Pine pass | Dark conifers, pale ridge rock and patches of bare ground | A switchback below a radio mast |
| Quarry | Terraced rock faces, rusted steel, broad open sight lines | A service bridge under a gantry crane |
| Wetlands | Broken water reflections, reeds and low islands | A raised timber crossing past a pump house |
| Industrial waterfront | Concrete embankments, corrugated roofs and lock gates | A towpath to a floodgate control tower |

Build the pass and quarry first. Extend the same kit to the wetlands and waterfront after the pilot is readable on a phone. Give every sector an entrance, an exit, route anchors and clearance around labels. Keep numbers, path markings, loot and hazard signs in the interactive layers so that changes to a season can take effect immediately. Use the current HUD type, cut corners and cell symbols. Amber identifies focus and the active token. A gift, hazard or teleport has a distinct silhouette as well as its existing theme colour. Use existing item art, glyph fallbacks and status frames in the inspector.

## How the map works

- **Public board.** Put the map first on both the current and season-specific board pages. The overview shows biome landmarks, route direction and groups of players across the whole course. Selecting a sector opens its numbered stops. Selecting a stop opens the existing cell inspector with occupants, statuses, cell rules and any object and owner. Preserve the grid, linear list and saved view preference. Use the expedition as the default for people without a saved choice after the release checks pass.
- **Player HQ.** Use a compact version of the same sector beside the existing turn feedback. Show the dice, then the confirmed journey, then the existing wheel or consequence when applicable. A pending approval or reaction keeps the token at the last confirmed position. Show the result inline and provide a link to the same cell on the public board. Keep action buttons usable and allow the player to finish playback immediately.
- **Camera.** Start a participant near their token and a spectator in the overview. Include controls for the full route, adjacent sectors and returning to the selected participant. Manual navigation takes precedence over following movement. Other players' turns never take the camera away from an inspected cell. On a phone show one sector with readable controls and use the cell details panel on tap.
- **Motion.** Let the eye follow the token. A short sequence highlights its origin, follows the bends in the route and resolves the landing. A teleport marks departure and arrival with matching symbols. A penalty uses a local marker change, an absorbed penalty shows the shield, and a grant uses its actual outcome. Keep interaction feedback around 120–200 ms and target 0.6–1.2 s for ordinary travel. Compress long routes with a distance or lap summary. With reduced motion, show the final position and a short text summary immediately.

## Delivery sequence

| Stage | Implementation | Acceptance |
| --- | --- | --- |
| 1. Playable art pilot | Produce one desktop and one phone composition, then a 12-stop interactive scene spanning the pass and quarry. Use representative fixtures for forward travel, retreat, a bonus and a shield absorbing a penalty. Establish camera angle, asset scale, light, road width and marker priority. | At 360 px and desktop width a reviewer can point to the origin, trace the route and explain the landing without opening the legend. Repeat with reduced motion and with an image unavailable. Record the first-sector download and frame times before producing more art. |
| 2. Layout on real boards | Share the board read model across both public routes. Include stable participant IDs, the season's loop setting, actual ordered cells and a stable board identity. Map positions to anchors with a deterministic, versioned layout. Allocate consecutive stops to sectors. Small boards use fewer sectors, large boards reuse templates. Keep the route and marker layer usable while scenery loads. | Open an existing season with no visual settings. Test 1, 2, 12, 40 and 200 stops, linear and looped boards, empty states, a resized viewport and multiple players sharing a stop. The same cell stays at the same world anchor across refreshes. The overview identifies a loop closure and respects a linear finish. |
| 3. Confirmed movement | Extend the existing turn resolution to describe the actual walk in compact segments: origin, direction and distance, interruptions, landing before a redirect, final position and permitted consequences. Collect segments during the existing traversal. Key the public result by a stable move or event ID and affected participant IDs. Publish to the season after transaction commit. Return the same move ID to the acting player's HQ. Define the typed realtime contract and regenerate API documentation. | Compare the presentation result with the persisted outcome for passes, drops, wraps, teleports, object stops or pushes, shielded and cancelled moves, reaction and judge approval, and out-of-turn moves or swaps. Rollback produces no playback. Hidden drops stay private. Old rows and snapshots without route details render the current position. |
| 4. Live playback and HQ | Connect the map and HQ to the confirmed result. Deduplicate action responses and socket deliveries, serialize successive moves for one token and group swaps. Reconcile final positions with the server snapshot. On reconnect, a gap, a manual position correction or resuming a hidden tab, refresh positions. Keep the map independent of the board's elapsed-time display. | On a development season, complete one game with the HQ and a spectator board open. Both arrive at the same cell, and the HQ plays its dice and reward once. Repeat with two players moving close together, a duplicate event, a disconnected spectator and a staff position correction. |
| 5. Complete the expedition | Finish the other two biomes, transition art, landmarks, foreground masks and image variants. Add public-board overview and sector controls, token grouping, current-player focus and the existing inspector. Localize new labels, biome names and journey summaries in English, Russian and Ukrainian. Update the board section of the design guide. | All eight cell types, board objects and crowded cells remain identifiable across each terrain. Inspect an object and owner with a pointer or keyboard, return focus to the cell, and compare the map with the linear list. Check the active board, archive and HQ on phone and desktop. |
| 6. Performance and release | Load the current sector first, defer neighbouring scenery and reuse assets across the course. Measure cold-load transfer and playback on a representative Android phone and desktop at a recorded viewport and zoom. Verify production asset sizes. Keep the existing modes available during rollout and make the expedition the default after the checks pass. | Initial targets are at most 500 KB of compressed map artwork for the first mobile sector and a 95th-percentile frame time of 33 ms or less during a busy move on the reference phone. A 200-cell overview must work without downloading all detailed sectors. Run the tests, the live two-client checks, `pnpm verify` and the release build. |

Stages 2 and 3 can proceed independently after the pilot establishes anchors and visual semantics. Stage 4 needs both. Art production for the remaining sectors can proceed while live playback is integrated. The first release uses automatic biome distribution for existing seasons. Hand-authored sector layouts and biome-specific gameplay would be separate product decisions.

## Implementation notes and checks

- The existing board measures DOM positions between snapshots and animates a token along a screen-space arc. The new scene should use world coordinates for the line, artwork, hit targets and tokens, with one viewport transform. The grid and list can continue using their existing view preference. Both public routes already share the board component. [Board view](../components/board/board-view.tsx) · [Board refresh](../components/board/board-live-refresh.tsx) · [Board size and loop](../lib/engine/config/board.ts)
- The game engine already knows the direction, object encounters, pre-effect landing and final position. A normal turn currently writes a `moved` row in its transaction with origin, final destination, dice and cell type. The client cannot reconstruct a teleport or a full lap from these alone. Publish actual committed facts and reuse existing event identities where practical. A missed animation can recover from an authoritative snapshot. Respect `revealDropsInFeed` when projecting consequences into the public room. [Turn traversal](../lib/engine/turn/index.ts) · [Turn persistence](../lib/modules/game/service/turn.ts) · [Realtime contract](../lib/api/realtime.ts)
- HQ already owns a dice overlay, a reaction flow and a wheel result. Coordinate them with movement from the same action. Verify an immediate resolution, a delayed approval, an open reaction window and a reward that stays private. [Roll card](../components/dashboard/RollCard.tsx) · [HQ](../app/(public)/dashboard/page.tsx)
- Keep controls reachable without a drag gesture. Use labelled, focusable stops, sector navigation with a single tap, arrow-key navigation and a short spoken summary for the selected player's movement. Keep decorative layers out of the accessibility tree. Reuse the existing modal, focus styling and reduced-motion preference. [Design system](./DESIGN.md) · [Motion accessibility guide](https://motion.dev/docs/react-accessibility) · [W3C guidance on dragging](https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements.html)

<details>
<summary>ImageGen prompt for the concept frame</summary>

Create a single stylized-concept art direction frame for GGRun's planned adventure board. Wide landscape composition. A straight orthographic, isometric aerial view of a small, continuous, believable game-world diorama. A worn service road curves in an S from the pine ridge on the left, crosses a short timber and steel bridge over a narrow rocky ravine in the middle, and ascends terraced stone into a disused industrial quarry on the right. A slender radio mast in a clearing and a gantry crane above the cut stone faces are the two distant landmarks. Moody early morning raking light, weathered concrete, muted olive pine, limestone, weathered wood, rusty steel, restrained atmospheric depth, premium art-directed offline 3D strategy game render with crisp silhouettes and clear midtones. Frame the scene as a readable tabletop-scale sector, no horizon, with a low-clutter, continuous playable route visible from end to end. Include five equally legible small clipped-square dark-metal board stops anchored directly along the road, thin pale edges; on the first a tiny amber-selected player pawn, on the final one an emerald supply-crate icon. The third stop is at the bridge. The route is the focal point. Full-bleed environment; no frame, title, lettering, numbers, logos or menus. No fantasy architecture or magical lights.

</details>

<details>
<summary>ImageGen production prompts for the two landscape sheets</summary>

Both sheets used this shared direction.

> Environment art atlas, exactly four rectangular 16:9 landscape panels in a precise 2 by 2 contact sheet, edge to edge meeting at exact center coordinates, equal sizes, no gutters or borders. This asset is cropped into four separate scenic images for a premium isometric adventure board. Each panel is full bleed and has the SAME fixed orthographic aerial viewpoint (looking down at ~52 degrees, no sky or horizon), consistent scale, fully modelled physically based offline 3D render, crisp silhouettes, subtle filmic bounce and raking daylight, fine natural texture with clear broad forms. Each panel shows ONE wide connected walkable road traversing from left edge at 66% height to right edge at 37% height, with gentle natural bends; an uninterrupted passage through the middle of composition, enough quiet space along it for six interactive markers to be added later. The landmarks mainly occupy the upper half; keep road clearly visible. Scenic thumbnails should immediately read as different places. Textless illustration ONLY, no game UI, text, icons, numbers, pawn, board squares, dashed trails, frame or divider. No fake diorama platform or void.

Expedition used the following setting.

> Contemporary remote expedition through beautiful rugged terrain. TOP LEFT: old slender radio mast and its shack at a switchback in a forest of dark green pines, warm afternoon light, rocky ridge. TOP RIGHT: terraced limestone quarry, a rust orange gantry crane and stacked cut stone above a service road crossing a short timber and steel bridge. BOTTOM LEFT: wetlands, sage reeds, blue water reflecting the sky, timber causeway and old corrugated pump house. BOTTOM RIGHT: industrial waterfront with lock gates, a control house and faded yellow steel, a broad concrete towpath. Mature muted olive and cool grey palette, warm sunlight. No sky and no fantasy motifs.

Fantasy used the following setting.

> An entirely preindustrial high-fantasy world, rich tactile materials reminiscent of a hand-crafted fantasy CRPG environment. TOP LEFT: a sun-dappled enchanted woodland, mossy megaliths, immense oaks with amber leaves, a winding forest path under a timeless carved stone arch. TOP RIGHT: a dwarven mountain pass cut into cliffsides, stout basalt bridge, a glowing copper-lit forge entrance carved with simple geometric patterns. BOTTOM LEFT: moonlit silver marsh, deep teal water, bioluminescent lilies, twisted roots, a narrow ancient stone causeway and a ruined shrine. BOTTOM RIGHT: medieval castle on a ridge under cool daylight, weathered stone towers, purple banners and a cobbled approach road through a stone gate. No modern infrastructure, technology, vehicles, steel trusswork, wires, cranes or roads of asphalt. Avoid fairytale candy colors; clear visible route even in the moonlit marsh.

</details>
