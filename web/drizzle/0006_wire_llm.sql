CREATE TABLE "wire_llm_usage" (
	"day" text PRIMARY KEY NOT NULL,
	"calls" integer DEFAULT 0 NOT NULL
);

ALTER TABLE "headlines" ADD COLUMN "llm_state" text;
ALTER TABLE "headlines" ADD COLUMN "llm_sounds" text;
ALTER TABLE "headlines" ADD COLUMN "llm_launch_kind" text;
ALTER TABLE "headlines" ADD COLUMN "llm_reason" text;