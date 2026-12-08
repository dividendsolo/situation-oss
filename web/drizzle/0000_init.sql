CREATE TABLE "aircraft" (
	"hex" text PRIMARY KEY NOT NULL,
	"flight" text,
	"registration" text,
	"type" text,
	"lat" double precision,
	"lng" double precision,
	"alt" double precision,
	"gs" double precision,
	"track" double precision,
	"seen_at" timestamp with time zone NOT NULL
);

CREATE TABLE "headlines" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "headlines_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"url" text NOT NULL,
	"title" text NOT NULL,
	"source" text NOT NULL,
	"posted_at" timestamp with time zone NOT NULL,
	"edited_at" timestamp with time zone,
	"fetched_at" timestamp with time zone NOT NULL,
	"media_type" text,
	"media_url" text,
	"media_preview_url" text,
	"quote_author" text,
	"quote_text" text,
	CONSTRAINT "headlines_url_unique" UNIQUE("url")
);

CREATE TABLE "oil_stats" (
	"series_id" text PRIMARY KEY NOT NULL,
	"label" text NOT NULL,
	"unit" text NOT NULL,
	"frequency" text,
	"value" numeric(14, 4),
	"previous_value" numeric(14, 4),
	"age_text" text,
	"highlight_start" text,
	"highlight_end" text,
	"fetched_at" timestamp with time zone NOT NULL
);

CREATE TABLE "traffic_counts" (
	"situation_key" text NOT NULL,
	"minute" timestamp with time zone NOT NULL,
	"count" integer NOT NULL,
	CONSTRAINT "traffic_counts_situation_key_minute_pk" PRIMARY KEY("situation_key","minute")
);

CREATE INDEX "aircraft_seen_at_idx" ON "aircraft" USING btree ("seen_at");
CREATE INDEX "headlines_posted_at_idx" ON "headlines" USING btree ("posted_at");