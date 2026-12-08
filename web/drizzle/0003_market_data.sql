CREATE TABLE "debt_readings" (
	"key" text PRIMARY KEY NOT NULL,
	"base" double precision NOT NULL,
	"at" timestamp with time zone NOT NULL,
	"per_second" double precision NOT NULL,
	"source" text NOT NULL,
	"released" text NOT NULL,
	"fetched_at" timestamp with time zone NOT NULL
);

CREATE TABLE "quotes" (
	"source" text NOT NULL,
	"symbol" text NOT NULL,
	"price" double precision NOT NULL,
	"change_pct" double precision,
	"last_time" timestamp with time zone,
	"fetched_at" timestamp with time zone NOT NULL,
	CONSTRAINT "quotes_source_symbol_pk" PRIMARY KEY("source","symbol")
);
