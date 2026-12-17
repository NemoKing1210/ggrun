CREATE TABLE "game_tips" (
	"game_roll_id" uuid PRIMARY KEY NOT NULL,
	"body" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "game_tips" ADD CONSTRAINT "game_tips_game_roll_id_game_rolls_id_fk" FOREIGN KEY ("game_roll_id") REFERENCES "public"."game_rolls"("id") ON DELETE cascade ON UPDATE no action;