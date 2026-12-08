CREATE TABLE "tickers" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "tickers_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"person_id" text NOT NULL,
	"symbol" text NOT NULL,
	"added_at" timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE "tickers" ADD CONSTRAINT "tickers_person_id_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."people"("id") ON DELETE cascade ON UPDATE no action;
CREATE UNIQUE INDEX "tickers_person_symbol_idx" ON "tickers" USING btree ("person_id","symbol");
CREATE INDEX "tickers_symbol_idx" ON "tickers" USING btree ("symbol");