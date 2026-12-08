CREATE TABLE "share_hits" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "share_hits_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"headline_id" bigint NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE "share_hits" ADD CONSTRAINT "share_hits_headline_id_headlines_id_fk" FOREIGN KEY ("headline_id") REFERENCES "public"."headlines"("id") ON DELETE cascade ON UPDATE no action;
CREATE INDEX "share_hits_headline_id_idx" ON "share_hits" USING btree ("headline_id");