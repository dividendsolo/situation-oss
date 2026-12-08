CREATE TABLE "youtube_live" (
	"channel_id" text PRIMARY KEY NOT NULL,
	"state" text NOT NULL,
	"video_id" text,
	"title" text,
	"starts_at" timestamp with time zone,
	"checked_at" timestamp with time zone NOT NULL
);
