import { describe, expect, it } from "vitest";
import { buildMriWorkspaceHash, parseGitHubRepoUrl, scanRepositoryFiles } from "../src/lib/mri/scan";
import { buildManualSpec, parseSelectionParam } from "../src/lib/workspace/intake";

describe("repo MRI static scanner", () => {
  it("parses valid GitHub repository URLs and rejects invalid paths", () => {
    expect(parseGitHubRepoUrl("https://github.com/vercel/next.js")).toEqual({ owner: "vercel", repo: "next.js" });
    expect(parseGitHubRepoUrl("github.com/acme/starter-app.git")).toEqual({ owner: "acme", repo: "starter-app" });
    expect(parseGitHubRepoUrl("https://gitlab.com/acme/app")).toBeNull();
    expect(parseGitHubRepoUrl("https://github.com/../secret")).toBeNull();
  });

  it("detects stack, dependencies, env vars, and code footguns without LLM calls", () => {
    const scan = scanRepositoryFiles([
      {
        path: "package.json",
        content: JSON.stringify({
          name: "shop-radar",
          dependencies: {
            next: "16.0.0",
            "@supabase/supabase-js": "^2.0.0",
            "@clerk/nextjs": "^6.0.0",
            "@upstash/redis": "^1.0.0",
            stripe: "^17.0.0",
          },
        }),
      },
      {
        path: ".env.example",
        content: "R2_ACCOUNT_ID=\nGEMINI_API_KEY=\n",
      },
      {
        path: "wrangler.jsonc",
        content: '{ "name": "shop-radar" }',
      },
      {
        path: "src/components/Feed.tsx",
        content: `
          export function Feed() {
            setInterval(() => { fetch("/api/feed"); }, 2000);
            return <img src="https://xyz.supabase.co/storage/v1/object/public/photos/a.png" alt="item" />;
          }
        `,
      },
      {
        path: "src/app/api/upload/route.ts",
        content: `
          import sharp from "sharp";
          export async function POST() { return Response.json({ ok: true }); }
        `,
      },
    ]);

    expect(scan).toMatchObject({
      projectName: "shop-radar",
      stackPreference: "nextjs",
      detectedSelection: {
        frontend_compute: "cloudflare-workers",
        database: "supabase-free",
        auth: "clerk-hobby",
        cache: "upstash-redis",
        file_storage: "cloudflare-r2",
        ai_llm: "gemini-free",
      },
      capabilities: {
        auth: true,
        payments: true,
        fileUploads: true,
        aiLlm: true,
      },
      workloadOverrides: {
        apiRequestsPerSession: 90,
        avgMediaViewsPerUpload: 20,
        avgComputeMsPerRequest: 12,
      },
    });
    expect(scan.findings.map((finding) => finding.rule)).toEqual([
      "polling_interval",
      "raw_storage_img",
      "heavy_sync_compute",
    ]);

    const hash = buildMriWorkspaceHash(scan);
    const params = new URLSearchParams(hash);
    const spec = buildManualSpec(params);
    const selection = parseSelectionParam(params);
    expect(spec.projectName).toBe("shop-radar");
    expect(spec.workload.apiRequestsPerSession).toBe(90);
    expect(spec.workload.avgComputeMsPerRequest).toBe(12);
    expect(selection).toEqual(scan.detectedSelection);
  });

  it("detects Python FastAPI and unbounded MongoDB queries", () => {
    const scan = scanRepositoryFiles([
      {
        path: "requirements.txt",
        content: "fastapi==0.115.0\nuvicorn\npymongo\ngroq\n",
      },
      {
        path: "routes/items.ts",
        content: "const docs = await db.collection('items').find({}).toArray();",
      },
    ]);
    expect(scan.stackPreference).toBe("python_fastapi");
    expect(scan.detectedSelection).toMatchObject({
      database: "mongodb-atlas-m0",
      ai_llm: "groq-free",
    });
    expect(scan.findings[0]?.rule).toBe("unbounded_query");
  });
});
