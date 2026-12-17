# GGRun module map

Use the IDs to scope improvements by the task a person wants to complete.
Each module owns a decision or a view. Several can share a page, a transaction
or a directory. The IDs are planning references within the existing Next.js
application. Keep them stable when moving files.

For example, “M03 · show the next action while a judge reviews a result”
can change the dashboard using existing request states. Changing when that
result counts as a move also involves M20 and M10.

The last column suggests a first check for each area.
Public routes such as `/board` use
the active season. Their `/seasons/[slug]/…` counterparts use the selected
season. Check both when changing a shared view.

## Players and spectators

| ID | Task and scope | Where to start | First check |
| --- | --- | --- | --- |
| M01 | **Season overview and rules**. Find a run, browse the archive and read its rules. | `/`, `/seasons`, `/seasons/[slug]`, `/rules` · [SeasonMissing](../components/ui/season-missing.tsx), [rules](../components/rules) | With no active run, can a visitor reach a past season without cycling through empty pages? |
| M02 | **Account**. Register, verify, sign in, edit personal settings and manage sessions. | `/register`, `/verify-email`, `/login`, `/settings` · [auth](../lib/modules/auth), [settings](../components/settings) | Can a newcomer finish each registration mode and tell whether they have joined the roster (M18)? |
| M03 | **Player HQ**. Present the current game, choices, pending requests, result and recent history. | `/dashboard` · [page](../app/(public)/dashboard/page.tsx), [dashboard panels](../components/dashboard) | Is the next action or reason to wait clear on a phone, including during a reaction or judge review? |
| M04 | **Map**. Explore stops, objects and players and replay a confirmed move in the public views and HQ. | `/board`, `/dashboard` · [board](../components/board), [HQ map](../components/dashboard/DashboardAdventure.tsx) | Can a player find their token, inspect a cell and skip playback without losing the destination? |
| M05 | **Players and standings**. Find a player, inspect their profile and game history, and compare ranks. | `/players`, `/players/[username]`, its `/games` page and `/leaderboard` · [profiles](../components/profile), [ranking query](../lib/modules/season/repository/players.ts) | Can a viewer distinguish all-season history from this season's rank and understand the finish order? |

## Communication

| ID | Task and scope | Where to start | First check |
| --- | --- | --- | --- |
| M06 | **Public feed**. Read and filter published events for one season. | `/feed`, `/seasons/[slug]/feed`, `/api/feed` · [feed views](../components/feed), [filters](../lib/engine/feed/filters.ts) | Can a spectator find the same kind of event from either route while staying in the selected season? |
| M07 | **Global chat**. Follow the conversation, send messages and catch up after reconnecting. | [GlobalChat](../components/chat/GlobalChat.tsx), [chat API](../app/api/chat/route.ts), [repository](../lib/modules/chat) | Does a reader keep their place when new messages arrive or the connection resumes? |
| M08 | **Personal notifications**. Deliver private updates, link to the relevant action and track unread messages. | `/notifications`, header bell, `/api/notifications` · [notification definitions](../lib/engine/notifications), [delivery](../lib/modules/notifications) | Do the bell and inbox agree after reading a request, and is its destination still useful after resolution? |

## Gameplay

| ID | Task and scope | Where to start | First check |
| --- | --- | --- | --- |
| M09 | **Game selection**. Apply season and player filters, draw or offer games, return deferred games and replace a reroll. | [Pool](../lib/engine/pool), [pickNextGame](../lib/modules/game/service/pick.ts), [roll](../lib/modules/game/service/roll.ts) | Can the player distinguish an empty pool, a pending choice and a deferred game coming back? |
| M10 | **Turn resolution**. Settle a pass or drop, roll dice, apply points and cell rules, move and finish. | [Resolution](../lib/modules/game/service/resolve.ts), [turn service](../lib/modules/game/service/turn.ts), [pure rules](../lib/engine/turn) | Can the result explain the final position after a bonus, teleport, interrupted move or reaction? |
| M11 | **Inventory and effects**. Use or target items, apply statuses, answer choices and reactions, and place objects. | [InventoryPanel](../components/dashboard/InventoryPanel.tsx), [use](../lib/modules/iee/use), [executor](../lib/modules/iee/executor), [decisions](../lib/modules/game/service/decisions.ts) | Can the holder tell what works automatically, what requires a choice and when an effect expires? |
| M12 | **Challenges**. Define templates, offer tasks at checkpoints, assign them on the first draw or an event cell, submit proof and grant rewards. | `/admin/catalog?tab=events` · [templates](../components/admin/EventTemplatesManager.tsx), [checkpoint offers](../lib/modules/game/service/milestone-offers.ts), [player tasks](../components/dashboard/ChallengesPanel.tsx), [verdict and reward](../lib/modules/game/service/events.ts) | Can a player see what evidence is required and distinguish submission from an approved reward? |

## Content

| ID | Task and scope | Where to start | First check |
| --- | --- | --- | --- |
| M13 | **Game catalog**. Maintain titles, import from providers, search, blacklist and manage batches. | `/admin/games` · [manager](../components/admin/GamesCatalogManager.tsx), [providers](../lib/modules/catalog/providers), [catalog queries](../lib/modules/catalog/repository/catalog.ts) | With a large result set, can the operator tell which titles a bulk action will affect? |
| M14 | **Item and effect constructor**. Author packs, test drafts, run scenarios in memory and publish revisions. | `/admin/catalog` · [editor](../components/admin/constructor), [library](../lib/modules/iee/library), [simulator](../lib/modules/iee/sim), [specification](./IEE_CONSTRUCTOR_SPEC.md) | Can an author trace a failing scenario to the rule and see what publication changes? |
| M15 | **Season item catalog**. Pin revisions, tune weights and limits, and resolve dependencies and rewards. | `/admin/seasons/[id]?stage=iee` · [IeeStage](../components/admin/IeeStage.tsx), [catalog](../lib/modules/iee/catalog), [registry](../lib/modules/iee/registry) | Can the host distinguish entries that drop from those attached only as grants, and preview a revision switch? |

## Running a season

| ID | Task and scope | Where to start | First check |
| --- | --- | --- | --- |
| M16 | **Season setup and lifecycle**. Create a run, configure rules, save the wizard, start, pause, finish, archive or reset. | `/admin/seasons`, `/admin/seasons/[id]` · [wizard](../components/admin/SeasonSettingsForm.tsx), [service](../lib/modules/season/service/seasons.ts) | Before confirming an action, can the host predict which progress will survive it? |
| M17 | **Board editor**. Configure the theme and route, generate the board and edit individual cells. | Board stage and `/admin/seasons/[id]/board` · [route editor](../components/admin/BoardRouteEditor.tsx), [generator](../lib/modules/catalog/pool/board-generator.ts), [cell service](../lib/modules/season/service/board.ts) | Does the preview match M04, and is it clear when saving will replace custom cells? |
| M18 | **Season roster**. Add participants, adjust progress, intervene in inventory and remove participants. | `/admin/seasons/[id]/players` · [player service](../lib/modules/season/service/players.ts), [interventions](../components/admin/IeeIntervention.tsx) | Does the host understand that removing a participant also deletes their season history, unlike changing status? |
| M19 | **Season bots**. Configure bot participants, run or pause them, inspect logs and clean up. | `/admin/seasons/[id]/bots`, `/api/bots/tick` · [console](../components/admin/BotsConsole.tsx), [bot service](../lib/modules/bots/service.ts) | Is the target season and the effect on real standings obvious before a run? |
| M20 | **Judging**. Review rerolls, completions, challenge proof, decisions and reactions. | [Moderation queue](../app/admin/moderation/page.tsx), [actions](../lib/modules/moderation), [game verdicts](../lib/modules/game/moderation), [requests](../lib/modules/catalog/repository/requests.ts) | Does each staff shortcut open the right queue and does the player see the resulting action? |

## Platform administration

| ID | Task and scope | Where to start | First check |
| --- | --- | --- | --- |
| M21 | **Staff overview, commands and audit**. Surface work, invoke the owning service and inspect who changed what. | `/admin`, `/admin/audit` · [overview](../app/admin/page.tsx), [command dispatch](../lib/modules/admin-console/execute.ts), [audit viewer](../components/admin/AuditLogViewer.tsx) | Do the overview, header and command palette lead to the same outstanding work? |
| M22 | **Users and site settings**. Manage accounts, roles, registration policy, invites and provider settings. | `/admin/users`, `/admin/users/[id]`, `/admin/settings` · [user service](../lib/modules/player/service/admin.ts), [site settings](../lib/modules/site-settings) | Can an admin separate changes to a site account from a single participant's season state? |
| M23 | **Files**. Upload and manage avatars, banners, covers, icons and private attachments. | `/admin/files`, `/api/files` · [categories and permissions](../lib/modules/files), [storage](../lib/infrastructure/storage) | Before sharing or deleting a file, can the operator tell who can access it and whether the link expires? |

## Where a change crosses modules

| Change | Boundary to preserve |
| --- | --- |
| M02 account, M18 roster, M03 HQ | A user can sign in without a place in the active season. Keep “no active season”, “not on this roster” and “run ended” distinct. |
| M13 catalog, M09 selection, M20 judging, M10 turn | A catalog title can be excluded by season or player rules. Approval gives permission to reroll. The player draws the replacement without moving. A direct or approved completion uses the same `applyResolvedTurn`. See [turn parity tests](../lib/modules/game/turn-parity.test.ts). |
| M10 turn, M03 HQ, M04 map, M06 feed | After commit, the player receives `board:result` and the season receives `board:journey`. Keep hidden landing details and private rewards out of public views. The client plays back the result. |
| M14 constructor, M15 season catalog, M11 inventory | Publishing creates a revision. The season pins a revision for future grants. Existing instances keep their revision. Each stage has its own writer, enforced by [architecture tests](../lib/architecture.test.ts). |
| M16 settings, M15 catalog, M17 board | The wizard saves settings and submitted catalog changes together. A draft can regenerate cells automatically. A running board requires explicit regeneration. Check a theme-only edit with manually edited cells. |
| M12 challenges, M20 judging, M11 inventory | The queue collects the verdict. The challenge service records approval and grants the reward in one transaction. Check duplicate submissions and rejection as well. |
| M19 bots, M14 sandbox | Bots use real season participants and gameplay services. The constructor simulates a draft in memory. Keep the two environments distinct in the UI. |

## Suggested first reviews

1. **M16 before a live pause.** The [status service](../lib/modules/season/service/seasons.ts) initializes players only on first launch. [Tests](../lib/modules/season/service/seasons.test.ts) cover progress and the original start time on resume. Follow the [season pilot](./SEASON_ENGAGEMENT_PLAN.md) to check launch warnings and verify that the form and command palette preserve progress.
2. **M02 if email verification is enabled.** For `email_link` without a valid invite, [registration](../lib/modules/auth/actions/register.ts) asks the user to check their inbox but only logs the link. Verify delivery before relying on this mode.
3. **M20 and M21 for a small navigation fix.** The overview and the `moderation` command link completions and challenges to the default reroll tab. Link directly to `?tab=completions` and `?tab=events`. Account for `?tab=decisions` alongside the [header count](../app/admin/layout.tsx).
4. **M03 for the player experience.** Start with one visible next step or waiting reason. The history counter uses up to 12 recent games while the list shows at most eight. Clarify the count and link to the full history in M05.
5. **M01 between seasons.** Four of the five destinations in `SeasonMissing` lead back to the same empty state when no season is active. Emphasize the archive and give a direct route to a past run when one is available.
6. **M06 for public consistency.** The active feed uses [FeedExplorer](../components/feed/feed-explorer.tsx) with filters over 80 recent events. The season-specific page renders [FeedList](../components/feed/feed-list.tsx) with 50 events and no filter tabs. Compare the same season through both routes before choosing a shared experience.

## Shared foundations

The [HUD and accessibility rules](./DESIGN.md), [translations](../lib/i18n),
[HTTP and realtime contracts](../lib/api), [socket delivery](../lib/realtime),
[schema](../db/schema) and [event logs](../lib/infrastructure/events) support
all six groups. Keep public events, staff audit records and personal messages
separate. Use [the development guide](./DEVELOPMENT.md) and [repository
checks](../AGENTS.md) when implementing a change.
