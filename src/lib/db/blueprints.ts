import { MongoClient, MongoServerError, type Collection } from "mongodb";
import { SAVED_BLUEPRINT_SLUG } from "../workspace/generate";
import type { StackSelection, WorkloadSpec } from "../workload";

const RETENTION_MS = 30 * 24 * 60 * 60 * 1_000;

interface BlueprintDocument {
  slug: string;
  title: string;
  pitch: string;
  spec: WorkloadSpec;
  selectedNodeIds: string[];
  selection: StackSelection;
  isPreset: false;
  galleryStatus: "unlisted" | "pending" | "approved";
  createdAt: Date;
  expiresAt: Date | null;
}

let sharedClient: Promise<MongoClient> | undefined;
let indexesCreated = false;

export function blueprintStorageConfigured() {
  return Boolean(process.env.MONGODB_URI?.trim());
}

async function withBlueprints<T>(action: (collection: Collection<BlueprintDocument>) => Promise<T>): Promise<T> {
  const uri = process.env.MONGODB_URI?.trim();
  if (!uri) throw new Error("Blueprint storage is unconfigured.");

  function connect(connectionString: string) {
    const client = new MongoClient(connectionString, { serverSelectionTimeoutMS: 5_000, maxPoolSize: 4 });
    return client.connect();
  }

  // Workers scope network sockets to the request. A regular Node server can reuse its pool.
  const requestScoped = globalThis.navigator?.userAgent === "Cloudflare-Workers";
  const client = await (requestScoped ? connect(uri) : sharedClient ??= connect(uri).catch((error) => {
    sharedClient = undefined;
    throw error;
  }));
  try {
    const collection = client.db(process.env.MONGODB_DATABASE?.trim() || "0break").collection<BlueprintDocument>("blueprints");
    return await action(collection);
  } finally {
    if (requestScoped) await client.close().catch(() => {});
  }
}

function unexpired(now: Date) {
  return { $or: [{ expiresAt: { $gt: now } }, { expiresAt: null }] };
}

export async function saveBlueprint(pitch: string, spec: WorkloadSpec, selection: StackSelection) {
  return withBlueprints(async (collection) => {
    if (!indexesCreated) {
      await collection.createIndexes([
        { key: { slug: 1 }, unique: true },
        { key: { galleryStatus: 1, createdAt: -1 } },
        { key: { expiresAt: 1 }, expireAfterSeconds: 0 },
      ]);
      indexesCreated = true;
    }

    const createdAt = new Date();
    const prefix = spec.slugSuggestion.slice(0, 40).replace(/-$/, "");
    for (let attempt = 0; attempt < 3; attempt++) {
      const slug = `${prefix}-${crypto.randomUUID().replaceAll("-", "")}`;
      try {
        await collection.insertOne({
          slug, title: spec.projectName, pitch, spec, selection,
          selectedNodeIds: Object.values(selection),
          isPreset: false, galleryStatus: "unlisted", createdAt,
          expiresAt: new Date(createdAt.getTime() + RETENTION_MS),
        });
        return slug;
      } catch (error) {
        if (!(error instanceof MongoServerError) || error.code !== 11000) throw error;
      }
    }
    throw new Error("Could not allocate a unique blueprint slug.");
  });
}

export async function findSavedBlueprint(slug: string) {
  if (!SAVED_BLUEPRINT_SLUG.test(slug) || !blueprintStorageConfigured()) return null;
  return withBlueprints((collection) => collection.findOne({ slug, ...unexpired(new Date()) }, {
    projection: { _id: 0, spec: 1, selection: 1, createdAt: 1 },
  }));
}

export async function listCuratedBlueprints(limit = 24) {
  if (!blueprintStorageConfigured()) return [];
  const safeLimit = Math.max(1, Math.min(50, limit));
  return withBlueprints((collection) => collection
    .find({ galleryStatus: "approved", ...unexpired(new Date()) }, {
      projection: { _id: 0, slug: 1, title: 1, spec: 1, selection: 1, createdAt: 1 },
    })
    .sort({ createdAt: -1 })
    .limit(safeLimit)
    .toArray());
}

export async function saveManualBlueprint(spec: WorkloadSpec, selection: StackSelection) {
  return saveBlueprint(spec.projectName, spec, selection);
}

export async function submitBlueprint(slug: string) {
  if (!SAVED_BLUEPRINT_SLUG.test(slug) || !blueprintStorageConfigured()) return false;
  return withBlueprints(async (collection) => {
    const result = await collection.updateOne(
      { slug, galleryStatus: { $in: ["unlisted", "pending"] }, ...unexpired(new Date()) },
      { $set: { galleryStatus: "pending" } },
    );
    return result.matchedCount > 0;
  });
}
