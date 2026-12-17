ALTER TABLE "completion_requests" ADD COLUMN "bypass" text;--> statement-breakpoint
ALTER TABLE "reroll_requests" ADD COLUMN "technical" boolean DEFAULT false NOT NULL;