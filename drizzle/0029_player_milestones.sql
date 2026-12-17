CREATE TABLE "player_milestones" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"season_player_id" uuid NOT NULL,
	"move_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"reached_at" timestamp with time zone DEFAULT now() NOT NULL,
	"resolved_at" timestamp with time zone,
	"selected_key" text,
	CONSTRAINT "player_milestones_player_position_uq" UNIQUE("season_player_id","position")
);
--> statement-breakpoint
ALTER TABLE "player_milestones" ADD CONSTRAINT "player_milestones_season_player_id_season_players_id_fk" FOREIGN KEY ("season_player_id") REFERENCES "public"."season_players"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "player_milestones" ADD CONSTRAINT "player_milestones_move_id_moves_id_fk" FOREIGN KEY ("move_id") REFERENCES "public"."moves"("id") ON DELETE cascade ON UPDATE no action;