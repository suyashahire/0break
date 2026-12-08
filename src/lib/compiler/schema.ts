import type { StackSelection } from "../workload";

const POSTGRES_SCHEMA = `-- Starter migration. Adapt the records table to your application.
CREATE TABLE IF NOT EXISTS records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id text,
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 200),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS records_owner_created_at_idx ON records (owner_id, created_at DESC);

-- Set updated_at in the application on updates. Keep owner_id as the external auth subject.
`;

const MONGOOSE_SCHEMA = `import { InferSchemaType, Schema, model, models, type Model } from "mongoose";

const recordSchema = new Schema({
  ownerId: { type: String, trim: true },
  title: { type: String, required: true, trim: true, minlength: 1, maxlength: 200 },
}, { timestamps: true });

recordSchema.index({ ownerId: 1, createdAt: -1 });

type RecordDocument = InferSchemaType<typeof recordSchema>;
export const RecordModel = (models.Record as Model<RecordDocument> | undefined)
  ?? model<RecordDocument>("Record", recordSchema);
`;

export function databaseSchema(database: StackSelection["database"]) {
  if (database === "mongodb-atlas-m0") {
    return {
      path: "models/schema.ts",
      content: MONGOOSE_SCHEMA,
      setup: "Add Mongoose to your application, connect with `MONGODB_URI`, and import `RecordModel` from `models/schema.ts`.",
    };
  }
  if (database === "neon-free" || database === "supabase-free") {
    return {
      path: "schema.sql",
      content: POSTGRES_SCHEMA,
      setup: "Apply `schema.sql` to your PostgreSQL database using `psql \"$DATABASE_URL\" -v ON_ERROR_STOP=1 -f schema.sql` or your provider’s SQL console.",
    };
  }
  return null;
}
