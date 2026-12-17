CREATE TABLE "tactical_stops" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"player_event_id" uuid NOT NULL,
	"target" integer NOT NULL,
	"completion_request_id" uuid,
	"move_id" uuid,
	CONSTRAINT "tactical_stops_completion_request_id_unique" UNIQUE("completion_request_id"),
	CONSTRAINT "tactical_stops_move_id_unique" UNIQUE("move_id"),
	CONSTRAINT "tactical_stops_origin" CHECK ("tactical_stops"."completion_request_id" is not null or "tactical_stops"."move_id" is not null)
);
--> statement-breakpoint
ALTER TABLE "tactical_stops" ADD CONSTRAINT "tactical_stops_player_event_id_player_events_id_fk" FOREIGN KEY ("player_event_id") REFERENCES "public"."player_events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tactical_stops" ADD CONSTRAINT "tactical_stops_completion_request_id_completion_requests_id_fk" FOREIGN KEY ("completion_request_id") REFERENCES "public"."completion_requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tactical_stops" ADD CONSTRAINT "tactical_stops_move_id_moves_id_fk" FOREIGN KEY ("move_id") REFERENCES "public"."moves"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "tactical_stops_spent_uq" ON "tactical_stops" USING btree ("player_event_id") WHERE "tactical_stops"."move_id" is not null;