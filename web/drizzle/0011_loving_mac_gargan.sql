CREATE TABLE "x_daily_posts" (
	"day" text PRIMARY KEY NOT NULL,
	"headline_id" bigint NOT NULL,
	"post_id" text,
	"claimed_at" timestamp with time zone NOT NULL
);
