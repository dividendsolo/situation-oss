CREATE TABLE "mcp_keys" (
	"id" text PRIMARY KEY NOT NULL,
	"person_id" text NOT NULL,
	"key_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_used_at" timestamp with time zone,
	CONSTRAINT "mcp_keys_key_hash_unique" UNIQUE("key_hash")
);

ALTER TABLE "mcp_keys" ADD CONSTRAINT "mcp_keys_person_id_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."people"("id") ON DELETE cascade ON UPDATE no action;
CREATE INDEX "mcp_keys_person_id_idx" ON "mcp_keys" USING btree ("person_id");