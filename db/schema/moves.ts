import {
  index,
  integer,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";

import { cellTypeEnum } from "./enums";
import { gameRolls } from "./games";
import { seasonPlayers } from "./players";
import { users } from "./users";

// Board movement & balance ledger

export const moves = pgTable(
  "moves",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    seasonPlayerId: uuid("season_player_id")
      .notNull()
      .references(() => seasonPlayers.id, { onDelete: "cascade" }),
    gameRollId: uuid("game_roll_id").references(() => gameRolls.id),
    fromPosition: integer("from_position").notNull(),
    toPosition: integer("to_position").notNull(),
    diceResults: integer("dice_results").array().notNull(),
    cellLandedType: cellTypeEnum("cell_landed_type"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  // Filtered by participant on the dashboard, the profile and by the IEE
  // move-count gates — the table grows with every resolved roll.
  (t) => [index("moves_season_player_idx").on(t.seasonPlayerId)],
);

/** A confirmed crossing survives a retreat. A resolved row with no selection was skipped. */
export const playerMilestones = pgTable(
  "player_milestones",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    seasonPlayerId: uuid("season_player_id").notNull()
      .references(() => seasonPlayers.id, { onDelete: "cascade" }),
    moveId: uuid("move_id").notNull().references(() => moves.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    reachedAt: timestamp("reached_at", { withTimezone: true }).notNull().defaultNow(),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    selectedKey: text("selected_key"),
  },
  (t) => [unique("player_milestones_player_position_uq").on(t.seasonPlayerId, t.position)],
);

export const ledgerEntries = pgTable("ledger_entries", {
  id: uuid("id").primaryKey().defaultRandom(),
  seasonPlayerId: uuid("season_player_id")
    .notNull()
    .references(() => seasonPlayers.id, { onDelete: "cascade" }),
  delta: integer("delta").notNull(),
  // 'game_pass_bonus', 'penalty_cell', 'bonus_cell', 'admin_adjustment', ...
  reason: text("reason").notNull(),
  relatedMoveId: uuid("related_move_id").references(() => moves.id),
  createdBy: uuid("created_by").references(() => users.id, {
    onDelete: "set null",
  }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export type Move = typeof moves.$inferSelect;
export type LedgerEntry = typeof ledgerEntries.$inferSelect;
