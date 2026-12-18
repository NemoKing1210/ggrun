# RUNBOOK — event day

A step-by-step guide for the host/admin: how to launch a new season on event
day.
## 0. The day before

1. Make sure migrations are applied: `pnpm drizzle-kit push`.
2. Fill the game catalog: `/admin/games-catalog` → "Add a game manually".
   Blacklisted games never come up in rolls. A game can be deleted only if it
   has never been rolled for anyone (FK protects the history).
3. Check the rules: `/admin/seasons/<id>` → the rules text (Markdown) is saved
   and immediately visible at `/rules`.

## 1. Creating a season

1. In `/admin`, open **New season** and check the title and slug. **Course**
   starts on **Grand expedition** for a fresh board. You can also pick
   **Classic** (40 cells), **Short run** (24 cells) or clone an existing board.
2. Save the draft. Finalize the layout in **Board** before editing individual
   cells, names and effect values.

### Grand expedition

Try `/board/expedition` first. This independent interactive preview lets you
choose a starting cell and compare roads without changing any season.

The preset has four biomes of 30 cells each, eight forks, 24 bonuses and
16 penalties. A pass moves forward 1d6 and a drop moves back 1d6. Positive
points extend either move. Each generated penalty on this preset also sends
the runner one step back, even after the roll spends their last points.
Set up [chapter challenges](#route-chapters)
separately to offer a task at cells 30, 60 and 90.

- In a draft, **Branching paths** requires 11–200 cells with loops and
  bypasses off. Expand **Forks on this course** to check each split and merge.
  Forks start at cell 2 and repeat every 15 cells while the merge fits before
  the finish. Launch locks the switch and, on branching boards, the size
  and loop setting.
- Changing the switch with automatic placement regenerates the draft on
  save and replaces manual edits. Budget at least one bonus and one penalty
  per fork. For manual placement, put bonuses on the main road and penalties
  on the short road.
- From cell 2, the main road visits 3–6 and reaches 9 in five steps. The
  risky short road visits 7–8 and reaches 9 in three.
- In HQ, a pass offers a choice at the first fork the roll could take
  you past. Pick the short road before rolling or stay on the main road.
  Choose either a tactical stop or a shortcut for that pass. Landing
  exactly on the fork leaves the choice open. Once on a road, follow it
  to the merge. Retreating from a merge uses the main road.

## 2. Season rules config

The classic course uses these base values in `season.config`. Check the
selected preset and any overrides at `/admin/seasons/<id>`.

```json
{
  "dice": { "sides": 6, "passDiceCount": 1, "dropDiceCount": 2, "dropStreakMultiplier": true },
  "points": { "startingBalance": 0, "bonusAddsToRollOnPass": true, "resetBalanceAfterUse": true },
  "board": { "size": 40, "loop": false },
  "rerolls": { "allowed": true, "limitPerGame": 1 }
}
```

Saving is validated by the Zod schema — invalid JSON never reaches the DB.

## 3. Participants

1. Every player registers (`/register`) and logs in on their own.
2. The admin adds participants: `/admin/seasons/<id>/players` → pick a user →
   "Add".

## 4. Start

1. For a [short pilot](./SEASON_ENGAGEMENT_PLAN.md) choose **Short run** on
   a new season. This creates 24 cells without portals or event cells.
   Optionally select **Add two bypasses** to offer a choice at the start
   and again at cell 12. Cloning a board keeps the source layout.
2. In `/admin/catalog?tab=events`, start with one of six editable ideas or
   write your own challenge. Check the proof instructions and reward, then
   save an active template. Ideas use the editor's language. Players see
   the saved wording in every locale. In season settings enable items and
   effects, select the templates and turn on **Give a challenge on the first
   game draw**. Choose a specific **Opening challenge** or keep the random
   draw. Save and check the checkpoint preview. A timer starts when the game
   or game choice appears, so prefer an untimed opener. If the pinned
   template becomes unavailable, new players skip the opener. Removing it
   from the season pool in the editor switches the opener off.
3. Check the warnings on `/admin/seasons`. They reflect saved settings and
   the actual board. They never block a launch. Review the public rules,
   including any manually authored text, before starting the draft.
4. Activate the draft. Players start on cell zero with the configured starting
   balance and zero streaks. The feed receives one `season_started` event.
5. Players open `/dashboard`, draw a game, play and mark the outcome.

### Checkpoint pilot

1. Apply [migration 0029](../drizzle/0029_player_milestones.sql) through the
   usual schema deployment before enabling checkpoints. The feature starts off.
2. Use a linear board with at least eight cells. In the items and effects
   stage, enable the system, select active templates, switch on **Offer
   challenges at checkpoints** and save. Check the positions in the generated
   rules. The default uses 6, 12 and 18 strictly before the finish. A draft
   can also use [route chapters](#route-chapters).
3. For a 24-cell course with fixed positions, use at least three templates to offer one task per
   checkpoint. Four allow two options even at the last stop if the player
   accepts a task at each earlier one. Add one more for an opening challenge
   and leave headroom for event cells. These three sources share a pool.
   Reserve separate templates for [expedition events](#expedition-events).
   The first unused active template follows season selection order. Optionally
   assign categories to the selected templates in the same stage. The second
   choice prefers the first available template with a different category.
   If the first has no category or there is no such match, the second template
   in order is shown. A deferred choice reflects current availability.
4. Verify with a test participant. Crossing several points records each one
   and presents the lowest unanswered number first. The runner can select
   one task, keep playing or confirm a permanent skip. The choice remains
   available to finishers until the host closes the season. The normal
   challenge review queue handles accepted tasks.

The crossing is earned on confirmed forward movement. An exact roll is
unnecessary. Prior moves, manual position changes and out-of-turn movement
give no credit. A retreat never takes a checkpoint away.

Try a Discovery task such as finding a hidden room alongside a Mastery task
such as beating a level without healing. For a Community task, ask for a
short tip that another player could use. Keep the proof requirements and
reward visible. Preview the pair in settings and check that each task can
be completed in the selected games. Categories do not affect opening draws
or event cells.

### Route chapters

1. In a draft, choose a linear board with at least eight cells and a change
   of biome before the finish. In **Event pool**, turn on checkpoints and
   **Place checkpoints at biome entrances**. Each new region has one checkpoint
   at its first cell. A long stretch of the same landscape counts once. For
   example, **Highland crossing** on 24 cells has entrances at 4 and 17.
2. Check the names, positions and categories in the preview and generated
   rules. Pine Pass, Elderwood and both marshes favour Discovery. The quarry
   and forge favour Mastery. The gates and citadel favour Community. The first
   available local match takes priority, with the regular pairing rule for
   the other option. When there is no match the normal pool order applies.
3. Approve a submission for either choice to give the runner a stamp in HQ,
   on the map and in their own season memories. A skip, a pending answer or
   an approval from another source gives no stamp. The stamp is cosmetic.
   The challenge's configured reward still applies.

Launch locks the placement mode and the entrances. If a board edit would
move them, **Restore chapter layout** keeps the original size, loop setting
and route without undoing unrelated edits. Checkpoint offers can still be
turned off. Re-enabling them restores recorded progress, including stamps.
Bypasses still use their own six-cell ranges.

### Optional bypasses and technical replacements

Apply [migration 0031](../drizzle/0031_route_and_replacement.sql) with the
normal deployment before running this version. It adds two columns to the
moderation queues. Both features start off and are independent of each other.

- For a new automatic linear layout, enable bypasses and check the suggested
  ranges. The generator redistributes existing bonus and penalty counts.
  If points do not extend rolls, a generated bonus in a pair also moves the
  player one cell forward and a penalty moves them one back. Turning off
  bypasses leaves those steps on the cells. Changing the switch alone keeps
  the current layout. Regeneration replaces it.
- For a custom layout, enable bypasses on a linear course. With a d6 and
  no starting bonus, place a bonus on 2 and a penalty on 4 with a normal
  cell on 3. Check for the blue branch on the map. A pair must fit strictly
  between sector boundaries at 0, 6, 12 and so on, ending at the finish.
  Each cell must be reachable by a base pass from the current position.
  The runner opts in before rolling. This makes both landings normal for
  that move, including any step changes and wheel spins those cells would
  have triggered. Objects still act. A stop and a bypass are mutually
  exclusive. Review and reactions retain the choice. If the pair is no
  longer offered when the move resolves, the main path applies.
- In the dice settings, enable technical replacements even if regular
  rerolls are off. For an unavailable game the player sends a private
  explanation of at least five characters. Review the request individually
  under **Moderation** in the reroll queue. Both bulk actions skip it.
  The feed reports the decision without either party's explanation. On
  approval, the player confirms **Swap for free** from HQ. Position,
  balance and ordinary rerolls stay intact. If there is no other game,
  expand the pool and have the player retry. Resolve outstanding requests
  before switching the feature off. Unused approvals cannot be spent
  while the feature is off.

### Expedition events

1. In a season draft, choose a linear course with at least eight cells.
   Enable items and effects. Under **Event pool** open **Team events**.
   Both sites start off. Pick a separate active template for each site
   you want to use. Keep those templates out of the ordinary pool. Choose
   tasks that a finisher can complete without drawing another game.
2. Set the number of different contributors needed per site (1–100,
   default 2). The editor warns if there are too few human participants.
   Check the positions and the goal in the generated rules before launch.
   The templates, positions and goal lock when the season starts.
3. On a 24-cell course the bridge is at #7 and the observatory at #15.
   A confirmed pass by a human from below the site to or beyond it opens
   the challenge for everyone. One move can reveal both. A drop, a manual
   correction or a bot crossing cannot discover a site.
4. Open the site in HQ to preview the task, proof requirement, deadline
   and reward. The timer starts on acceptance. Each runner can accept
   once per site from any position while the season is active, including
   after finishing. Use the usual proof review queue. Only approved
   contributions count. The two sites keep independent totals.
5. At the target, everyone sees the restored landmark. A runner who
   arrives later can still accept the task and earn its ordinary reward.
   Team success grants no extra points and never changes movement.
   Retiring a template closes it to new participants across all seasons.
   Previously accepted tasks keep their saved terms. Removing a participant
   deletes their history and can undo shared progress. Use withdrawal to
   preserve it.

### Optional challenge rewards and shared goal

Use the **Event pool** section of the items and effects stage. Both switches
start off. Select active templates and provide at least one source of tasks
through the opening draw, checkpoints, event cells or expedition events.
Expedition approvals count toward both options. Check the generated
rules before inviting participants. For a first pilot, test one switch at a
time so changes in participation are easier to interpret.

- **Choose where to stop** requires [migration 0030](../drizzle/0030_tactical_stops.sql)
  and a linear course. Each approved challenge in this run earns one stop.
  Mark a cell ahead of the token and before the finish. Inspect the preview,
  then opt in when reporting a pass. A stop never adds distance. Exact and
  short throws keep the stop. Reactions and objects can change the walk.
  Landing effects still apply, including teleports. A pending report keeps
  its original target even if the player changes their private marker later.
  Rejection leaves the stop available. The feed names a used stop only
  after a move commits. Disable the switch to suspend spending, including
  for pending reports. Re-enable to restore unused approvals.
- **Light the season lighthouse** counts distinct human participants with
  an approved challenge. For ten starters the goal is six. Starting or
  resetting with the feature enabled freezes this target until the next reset.
  Late arrivals and finishers can contribute. A runner playing alone needs
  one approval. The beacon changes appearance on the board and in HQ and
  awards no extra points. Switching it on mid-run uses recorded join times
  for the starting roster if a launch snapshot is missing. Removing a
  participant deletes their contributions and can darken the beacon. Without
  a snapshot it can also change the goal. Use withdrawal to preserve history.

### Sharing game tips

Apply [migration 0032](../drizzle/0032_game_tips.sql) through the normal
schema deployment before running this version. No season setup is needed.

After a confirmed pass, the runner can write a tip of up to 240 characters
from HQ or their full game history. The tip appears in HQ only for other
active runners with that game open in the same active season. The author can
edit it during the run and remove it from their own history even after
the season ends. Tips stay out of public profiles and the feed.

Asking for help or sharing a highlight opens a draft in **general chat**.
The draft uses the game title. The player chooses what to add and whether
to send it. A tip never becomes a chat message automatically.

## 5. During the run

Pause and **Resume** preserve positions, balances, streaks, history and the
original start time. Existing absolute challenge deadlines still apply.
**Reset** clears run history and starts over. Use it only for a deliberate restart.

- **Manual adjustment** (position/balance/status):
  `/admin/seasons/<id>/players` → the form under the player. The reason is
  **required** — the adjustment lands in the audit log and the public event
  feed.
- **Audit**: `/admin/audit` — who changed what and when.
- **Leaderboard**: sorted by position; finishers on top. Player statuses are
  changed via the same adjustment form (`finished` — the player reached the
  finish).

### When an answer needs clarification

1. In **Moderation** open **Challenges**. To ask for an edit, describe the
   missing detail in 5–1,000 characters and choose **Request changes**.
   The season must be active with challenges enabled. **Reject** is final.
2. The runner receives a private notification. In HQ, **Edit my answer**
   opens the previous text and judge's note. A changed answer of at least
   five characters is required. Existing longer deadlines stay in place,
   timed tasks get at least 24 hours, and untimed tasks remain untimed.
3. Review the corrected answer in the same queue. If another judge already
   acted or the answer changed, refresh before deciding. The previous
   request appears with the correction. Approval grants the reward once.
   Neither requests nor corrections add entries to the public feed.

### Personal highlights

HQ shows active runners their next goal of one, three or five confirmed
passes, then the total. A drop preserves that count. The first pass, first
pass after a drop and largest positive advance on a pass are kept together.
Replacements do not break recovery. Distance includes the landing effect
and is omitted on a loop because endpoints cannot show laps. The earliest
pass keeps a tied record. Only the owner sees this collection.

## 6. Finish

A finisher can open **View my season journey** in HQ and return to approved
challenges, checkpoints, stamps, personal highlights and the lighthouse in
their profile. Owners can revisit an approved expedition contribution even
if the team fell short. Other viewers can see the route, passed games,
shared beacon and completed landmarks. Individual contribution marks are
private. No new rolls are offered.
Complete pending reviews before closing the season. HQ becomes unavailable
when the season ends. The profile keeps the journey through archival.
Resetting the season or deleting a participant clears the underlying history.

1. `/admin` → status `finished` (the end time is recorded).
2. After the awards — `archived` (irreversible; the data remains in history).

## Season status transitions

```
draft → active ⇄ paused
active or paused → finished → archived
draft → archived
```

Invalid transitions are blocked with an error.

## User management

`/admin/users` (admin role only): search by email/username/name, create
users, edit profiles/roles/passwords, block and delete accounts. A blocked
user loses access immediately and cannot log in. You cannot block, demote, or
delete yourself.

## Troubleshooting

- **"The season is not active"** on roll — the season is draft/paused;
  switch the status.
- **"Reroll limit reached"** — `rerolls.limitPerGame` for this game is
  exhausted; the referee can grant a new game via a manual adjustment (see
  above).
- **DB unavailable** — check that the OSPanel Postgres module is running
  (listening on `127.127.126.56:5432`), then restart the dev server.
