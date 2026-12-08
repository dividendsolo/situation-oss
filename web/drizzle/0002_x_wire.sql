CREATE TABLE "x_handles" (
	"handle" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"looked_up_at" timestamp with time zone NOT NULL
);

CREATE TABLE "x_usage" (
	"month" text PRIMARY KEY NOT NULL,
	"post_reads" integer DEFAULT 0 NOT NULL,
	"user_lookups" integer DEFAULT 0 NOT NULL
);

CREATE TABLE "x_wire_state" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"hold_until" timestamp with time zone,
	"down_reason" text,
	"down_until" timestamp with time zone,
	"down_since" timestamp with time zone,
	"down_marked_at" timestamp with time zone
);
