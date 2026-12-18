# Season engagement implementation plan

**Goal** — a runner who is unlikely to win should still have a reason to
finish the current game, look ahead on the board and come back after a drop.
Prioritize the player's next choice and a personal record of what they achieved.

This plan follows the [module map](./MODULES.md) and
[player experience proposal](./INTERACTIVE_RUNS.md). Checked tasks are in
the working tree. A host still decides whether to run the pilot. See the
[host checklist](./RUNBOOK.md#4-start) for setup.

## Pilot assumptions

Try a three-week run with a group expecting roughly twelve resolved games
per player. Keep the existing standings and let everyone play until the
announced closing date, including after the first runner finishes. Use a
curated pool of accessible games with clear pass conditions. A participant
with less time should be able to contribute a tip or complete a challenge
in the game they already drew.

| Cells including start and finish | 24 | 28 | 32 | 40 |
| --- | ---: | ---: | ---: | ---: |
| Modelled chance of finishing within 12 results | 71.2% | 56.1% | 40.0% | 13.9% |

This sensitivity check assumes independent outcomes, 80% passes, 20% drops
and a fair d6 in either direction. Start with all probability on cell 0.
For each of 12 turns transfer 0.8/6 to each forward destination and 0.2/6
to each backward one. Clamp at both ends and keep all mass at the finish
once reached. Ignore portals, items and other movement modifiers. These
are scenario estimates. They do not measure retention or predict how many
games a person can finish. Recalculate for the group's actual time budget.

## P0 · Protect existing runs and make the pilot reproducible

- [x] **M16** — [start and resume](../lib/modules/season/service/seasons.ts).
  Initialize the start time, starting balance, position and streaks on first
  activation. Keep them on resume. Write the audit and launch event in the
  transaction. Send one launch announcement. Preserve the separate reset.
- [x] **M16/M04** — [short run preset](../lib/modules/season/short-run.ts)
  for new layouts only. Cells 0–23, four bonuses, two penalties, no portals
  or event cells. Pass +1d6, drop −1d6. Positive balance and repeated drops
  do not increase distance. Keep the selected route and theme. Classic
  courses, clones and existing boards retain their own rules.
- [x] **M16/M12** — [saved board checks](../lib/modules/season/service/readiness.ts)
  for missing or unreachable challenges, retired templates, a single template
  consumed by the opener and linear jumps longer than a maximum base pass.
  Link to the relevant editor. Hosts can still launch a deliberately unusual run.
- [ ] Before inviting players, compare expected weekly play time with a sample
  of ten games. Replace titles that cannot be obtained or have no clear
  completion rule. Confirm who reviews submissions and how to ask for help.

## P1 · Make the first action and the next target visible

- [x] **M03/M09/M12/M15** — optional [opening challenge](../lib/modules/game/service/roll.ts).
  Enable items and effects, select active templates and turn on
  `iee.challengeOnFirstRoll`. The default is off. The first successful
  new draw or offer of games assigns one available template in the same
  transaction. Returning a game, retrying a request or replacing a roll
  cannot award a second opener. No backfill. The normal game continues
  even when the pool has run out. Cell draws share the exclusion list.
  The HUD and generated rules explain when a deadline begins.
- [x] **M03/M05** — [nearby runners](../components/dashboard/FieldWatch.tsx).
  Show the active viewer, closest active runner ahead, closest behind and
  runners on the same cell. Break ties in standings order. Leave full
  standings intact. Gaps use numbered cells and do not account for laps.
- [x] **M12/M20** — offer six editable [challenge ideas](../components/admin/challenge-ideas.ts)
  across Discovery, Mastery and Community. Start each draft without a timer.
  Let hosts pin an active template with `iee.firstRollEvent`. Preview its
  title and time limit in HQ and exclude it from the checkpoint preview.
  Skip a retired opener. Keep the random draw for pools without a pin.
- [ ] Try an untimed opener with players. Check that they understand which
  proof to submit and when to use the reward. Check [the actual item rules](./ITEMS_EFFECTS_SCENARIOS.md)
  before publishing. Points alone give little movement incentive on this preset.
- [x] **M09/M13/M20** — [technical replacements](../lib/modules/game/moderation/reroll.ts)
  for inaccessible games. A judge reviews a private explanation individually.
  The player confirms the free draw. It costs no movement or ordinary reroll
  and gives no extra opening challenge. The old game remains if the pool is empty.

## P2 · Give each sector a goal

Use the [checkpoint setup](./RUNBOOK.md#checkpoint-pilot) on a linear route.

- [x] **M04/M10** — [opt-in checkpoints](../lib/engine/board/milestones.ts)
  at 6, 12 and 18, limited to cells before the finish. HQ and the route
  show the next target, distance, earned stops and what a crossing unlocks.
  A move from 4 to 9 counts for 6. A drop to 5 and a second crossing give
  no extra reward. Use the final position after teleports and effects.
  Admin corrections, pending reactions, cancelled moves and loops give none.
- [x] **M10/M12/M15** — [store every crossing](../db/schema/moves.ts) in
  the confirmed turn transaction. One unique row per participant and position.
  A retreat or pause preserves progress. Reset deletes the associated moves
  and their checkpoints. Reading the map never writes progress.
- [x] **M03/M12** — [offer a challenge](../lib/modules/game/service/milestone-offers.ts)
  at the earliest unanswered checkpoint. Show up to two eligible templates
  in season order, with requirements, reward and deadline. Accepting one
  starts its timer. Players can keep playing, defer the choice or skip it
  permanently. If no options remain, the host can add templates later.
  Simultaneous answers cannot claim the same offer twice.
- [x] **M12/M20** — [pair different challenges](../lib/engine/board/milestone-pair.ts).
  Hosts can label a template Discovery, Mastery or Community and preview
  the first pair. Keep the first available challenge and prefer a second
  from a different category. Fall back to the original order when needed.
- [x] **M04/M10/M12** — [route chapters](./RUNBOOK.md#route-chapters)
  let a draft use biome entrances for checkpoint placement. Follow actual
  region boundaries even on a long route. Preview each landmark and its
  preferred category. Keep the alternate offer available. Lock the layout
  at launch so later edits cannot move an earned checkpoint.
- [x] **M04/M05/M20** — a [personal stamp](../components/board/ChapterStamp.tsx)
  for approval of either choice at a chapter. Keep a visit and an approved
  task visually distinct. Link the stamp to the region in season memories.
- [x] **M12/M20** — [return an answer for revision](../lib/modules/game/service/events.ts).
  Send the request privately. Keep the previous answer editable and leave
  at least 24 hours on a timed task. Check the submission version on every
  verdict, including bulk actions. Only approval can grant the reward.
- [x] **M04/M11/M12** — opt-in [tactical stops](../lib/modules/game/service/tactical-stops.ts).
  Each approved challenge funds one stop. Show the reward on the offer and
  the assignment. Preview the dice totals that would spend a stop and the
  destination after the marked cell's effect. A runner explicitly opts in
  on the pass form. The server carries the plan through review and reactions.
  Charge only a confirmed walk shortened by choice, once per approval.
- [x] **M04/M10/M16** — [Grand expedition](./RUNBOOK.md#grand-expedition)
  opens fresh runs with 120 cells across four illustrated biomes. Compare
  [eight forks](../lib/engine/board/forks.ts) on the map, then choose a
  rewarding main road or a shorter, riskier road in HQ. Count the steps
  on the chosen road. Let visitors try both routes independently at
  `/board/expedition`.
- [x] **M04/M10** — [generate reachable bypasses](../lib/modules/catalog/pool/board-generator.ts)
  on request. Spread pairs across eligible sectors and preserve cell counts.
  The short preset offers two choices, one at the start and one at cell 12.
  When points do not extend rolls, each generated pair also moves the runner
  one cell forward on a bonus or one back on a penalty.
- [ ] Check the placement of portals, bonuses and challenges within reach
  of an earned stop before enabling this rule in a ranked run.

**Acceptance** — a player can point to the next goal from HQ, explain the
reward, cross it without an exact roll, recover after a drop and start another
game while a judge reviews proof. Test with reduced motion and a 360 px screen.

## P3 · Keep a shared reason to play after the lead opens up

- [x] **M04/M06/M12** — [expedition events](./RUNBOOK.md#expedition-events).
  A confirmed pass can reveal the suspension bridge or observatory to the
  whole roster. Each has a dedicated challenge. Runners anywhere on the
  board and finishers can help. Count one approved contribution per person
  at each site. Restore the landmark for everyone at the target. Leave
  personal rewards available to latecomers and the route open throughout.
- [x] **M03/M05/M08** — [personal highlights](../components/profile/SeasonMoments.tsx).
  Count confirmed passes toward personal goals of one, three and five games.
  Keep the first pass, the first pass after a drop and the best forward
  move together in HQ and in the owner's archive. One pass can mark all
  three. These goals leave scores and standings unchanged.
- [x] **M04/M06/M12** — [season lighthouse](../lib/modules/season/service/lighthouse.ts)
  on the board and in HQ. Freeze the goal at launch or reset at 60% of
  human starters, rounded up, minimum one. One approved challenge per
  distinct human contributor lights the beacon at the goal. Late entrants
  and finishers count. The map shows total progress, personal status for
  the viewer and the illuminated tower. The goal gives no race advantage.
- [x] **M03/M05/M08** — [season memory](../components/profile/SeasonMemoryCard.tsx)
  after a runner finishes or the season closes. Switch seasons, revisit
  the route and passed games, and open the map at the last cell. Owners
  can revisit checkpoints, approved challenges and their own lighthouse
  contribution. Link unfinished tasks to HQ while the season is active.
  Finishing keeps ordinary rolls closed.
- [x] **M03/M05/M07** — [match runners](../components/dashboard/GameCompany.tsx)
  with the same game in the same season. Reveal advice on request. Let
  owners share, edit and withdraw a separate tip after a confirmed pass.
  Requests for help and highlights open editable general chat drafts.
  Neither action sends a message or copies private material.
- [x] **M04/M10** — [one-pass bypass](../lib/engine/board/bypass.ts).
  Show the base throws for the bonus and the penalty on the main path.
  The alternate lane treats both as ordinary cells for one forward walk
  and rejoins by the next sector boundary. Both routes use the same dice
  and ranking. Check all six faces on a d6, including a reaction and review.
  Warn the host when the saved board has no suitable pair.

## Rollout

Play through a short test season before inviting runners. Check the opening
challenge, a return for revision, a corrected approval, a voluntary stop
and a finish. Open the same profile as another player to check privacy.
Keep the season open long enough for corrections and final reviews.

**Rollback** — expedition locations, tasks and the goal lock at launch.
Retiring a template closes it to new participants across seasons. Existing
assignments keep their original terms. Plan different sites in the next draft.
Close any pending replacement reviews before disabling technical
replacements. Disabling bypasses returns unresolved moves to the main road.
Clear template categories to restore strict order. Disable stops and the
lighthouse independently. The balance
and beacon use existing approvals, so re-enabling restores their history.
Disable the opener or checkpoints while keeping items and
effects enabled so current challenges remain accessible. Disabling checkpoints
hides pending offers and stops new crossings. Re-enabling restores saved
progress for eligible positions without backfilling past moves. Keep the live
board intact. Choose a different layout for the next run. Stop rollout for
lost progress, duplicate grants or broken proof review. Preserve the audit
trail and reproduce in an isolated season.
