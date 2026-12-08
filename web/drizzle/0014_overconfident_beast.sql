CREATE TABLE "daily_issues" (
	"day" text PRIMARY KEY NOT NULL,
	"sent_at" timestamp with time zone NOT NULL,
	"sections" jsonb NOT NULL
);
