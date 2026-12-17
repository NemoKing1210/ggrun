# Playing a season together

Product and design proposal for the [GGRun modules](./MODULES.md). The
playthrough happens in the assigned game. GGRun gives people a reason to
choose it, a group to play alongside and a place to share what happened.
The proposals below leave current game rules in force until a separate
implementation decision.

## One evening in the proposed experience

A player returns to Pine Pass on cell 8. They see the season theme, open
their assignment and get a puzzle game. They can see where to find it and
what counts as a pass. A teammate who finished it has left a short tip
about the controls. The player can ask a question in the public chat or
go straight to the game.

Tomorrow they reopen the same assignment, finish and report the result.
While a judge reviews it, the token stays on 8. A confirmed four-step move
takes them to 12, alongside another runner. A spectator can see the move,
read the player's optional recommendation and open that part of the map.
The player's private reward stays in their HQ.

## Three ways to frame the same turn

| Direction | First thing the player sees | What it adds | Where it struggles | What to keep |
| --- | --- | --- | --- | --- |
| Expedition | The current landmark, assignment and next stop | Each unfamiliar game becomes part of a journey. It works even with one player online. | A large map can bury the game and its conditions on a phone. | Keep the assignment visible in HQ. Put the complete course below it with a shortcut in the header. |
| Game club | The game and a spoiler-free note from a participant | People have a reason to return during a long playthrough. A finished game helps someone else. | A broad catalog makes exact matches rare. Public comments need a clear audience and spoiler controls. | Show a relevant contribution when one exists. Let the player start a conversation without requiring a post. |
| Race | Nearby rivals and the gap in cells | Spectators can follow a lead change. The next local target matters even far from first place. | A long game can feel like a penalty. A projected die result can look guaranteed. | Show actual gaps and confirmed overtakes. Keep full rankings on demand. |

**Recommended starting point.** Use the expedition for continuity, the club
for company and the race for the payoff. Give the active task the largest
share of attention. A pending decision takes that place until it is resolved.
Compare the three layouts with the same game and players before choosing one.

## What the interface should do

| Moment | Main action | Supporting information or fallback |
| --- | --- | --- |
| Before a draw | Draw a game | Show the current cell and known season rules. Use a short concealed reveal when an accurate selection preview is unavailable. Skip motion on request. |
| A choice is open | Pick one offered title | Show the actual server offers. Keep a choice of several games special to rules that grant it. |
| Game assigned | Find where to play | Show the title, platform, required conditions and their source immediately. Distinguish a direct store link from a search. Leave the title easy to copy if no link exists. |
| Returning to the game | Report an outcome | Keep the same conditions visible. Offer pass, drop and permitted reroll with their costs. Keep help and discussion available. |
| Awaiting approval | Check the submitted request | Say who acts next and where the answer will arrive. An approved reroll gives permission to draw a replacement. |
| Reaction required | Answer the reaction | Bring the eligible choices forward. Wait for confirmation before moving the token. |
| Turn confirmed | Inspect the result | Show origin, dice, modifiers, landing and final position together. Allow immediate skip. Offer a short optional public note and a way back to the next game. |
| Season finished | Revisit the journey | Keep the games and memorable moves accessible from the profile and season archive, including for participants who never reached the podium. |

Keep the [HUD](./DESIGN.md) and [existing landscapes](./ADVENTURE_MAP_PLAN.md).
Use amber for the current action. At 360 px the player should still find
the game and its goal without opening a modal.

## The field as a shared space

[RGG-LAND's event history](https://rgg.land/history) describes a long
numbered route and a participant list. This works well for finding rivals.
On a narrow screen, keeping both side by side would squeeze the stops.
The [HQ roster](../components/dashboard/FieldWatch.tsx) takes the player
straight to a token. The [field](../components/board/field/RouteField.tsx)
also offers a player selector and three zoom levels. Landscape art remains
available in a separate view for exploring a single sector.

[BingoSync](https://bingosync.com/about) supports private stars on a
shared board. GGRun uses a single personal flag so everyone can read the
same race without other players' plans covering the field. The device saves
the flag for this season and participant. Anyone sharing the same browser
as a spectator shares its spectator flag.

The numbered line measures forward distance, including wraparound when
enabled. [Possible stops](../components/board/field/plan.ts) account for
pass dice, eligible balance and the landing rule. For example, a player at
zero may reach 19 with a three if cell 3 sends them there. Pointing at 19
reveals the shortcut. Its walking distance remains 19. Items, reactions,
effects and placed objects can change the outcome on the server. Marking
a goal never submits a turn or changes the dice.

On a linear course with tactical stops enabled, each approved challenge
gives its runner one stop. When one is available, the map also shows the
dice totals that would spend it and the resulting destination. A player
may use it by confirming the marked cell while reporting a pass. Changing
the marker clears consent. The normal throw still runs on the server.
The [pilot guide](./RUNBOOK.md#optional-challenge-rewards-and-shared-goal)
covers objects, approval delays and the independent team lighthouse.

[Route chapters](./RUNBOOK.md#route-chapters) give the expedition a local
choice at each new landscape. Both offered tasks can earn its stamp.
The [owner's collection](../components/profile/SeasonMoments.tsx) also
celebrates progress away from the lead. A runner who drops back and then
passes a game still has that comeback in their season memories.

With [expedition events](./RUNBOOK.md#expedition-events), one runner can
discover the suspension bridge or observatory for the whole season.
Someone still at the start can help restore it alongside a finisher.
Each site has its own challenge and counts a runner once after approval.
Reaching the goal changes the scene for everyone. Later arrivals can still
earn their own rewards. The route stays open during the entire event.

## Work in small, testable changes

1. **The assignment (M03, M09, M13).** The [current card](../components/dashboard/RollCard.tsx)
   now shows the same conditions on reveal, return and pass confirmation.
   The [inventory dialog](../components/dashboard/InventoryLauncher.tsx) separates
   held items from active effects. Test whether people notice the goal
   before opening Details and can identify the next usable item. Keep
   selection probabilities and game sourcing outside this iteration.
2. **The host's preview (M13, M16, M17).** The [catalog preview](../lib/modules/catalog/repository/catalog.ts)
   samples non-blacklisted titles globally. The [actual pool](../lib/modules/catalog/repository/pool.ts)
   considers season, cell, participant history and effects. Show the host
   which conditions can relax and sample representative cells before launch.
   Label incomplete provider results as estimates. Decide separately whether
   platform compatibility should be mandatory, accepting more empty draws.
3. **Company while playing (M03, M05, M07).** [HQ](../components/dashboard/GameCompany.tsx)
   shows who else drew or passed the same catalog game in this season.
   An open assignment gives no evidence that someone is currently playing.
   Runners can reveal a tip from someone who passed the game or ask in
   general chat. [The author](../components/dashboard/GameTipControls.tsx) can
   edit or remove a tip and draft a separate highlight. Chat drafts need
   an explicit send. See [the audience rules](./RUNBOOK.md#sharing-game-tips).
4. **Shared highlights (M04, M06, M20).** Give a confirmed turn a stable
   reference before grouping [result and movement records](../lib/modules/game/service/turn.ts).
   Preserve the detailed event list. Today [request reasons can enter public events](../lib/modules/game/service/resolve.ts).
   Separate judge notes and optional public reviews at the data boundary
   before promising privacy. Check the feed API, sockets, public history
   and older records. Keep private rewards out of the public story.

## First playtest

Use the same fictional assignment in all three layouts. Rotate the first
layout shown. Observe a newcomer, a returning player and a spectator.

- Can the newcomer name the game, platform and pass condition and find a way to play it?
- After coming back, can the player report a result and tell whether it is public, under review or final?
- Can the spectator explain why the token moved and find the other player without seeing a hidden reward?
- Repeat with an empty chat, an unavailable store link, a long game and reduced motion. Record the first click, errors and requests for help before asking which design felt most inviting.

A change to scoring, draw policy or publication defaults deserves its own decision and tests.
