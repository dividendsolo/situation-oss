DROP TABLE "x_usage" CASCADE;
ALTER TABLE "x_wire_state" ADD COLUMN "usage_posts" bigint;
ALTER TABLE "x_wire_state" ADD COLUMN "usage_cap" bigint;
ALTER TABLE "x_wire_state" ADD COLUMN "usage_reset_day" integer;
ALTER TABLE "x_wire_state" ADD COLUMN "usage_checked_at" timestamp with time zone;