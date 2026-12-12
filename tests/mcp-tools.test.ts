import { describe, expect, it } from "vitest";
import { MCP_TOOLS, callMcpTool } from "../src/lib/mcp/tools";

describe("local MCP tool dispatcher", () => {
  it("exports all three deterministic architecture tools", () => {
    const names = MCP_TOOLS.map((tool) => tool.name);
    expect(names).toEqual(["audit_stack_change", "scan_local_repo", "speedrun_optimize"]);
  });

  it("audits a candidate stack with bottleneck shape, wiring rules, and growth ladder", () => {
    const result = callMcpTool("audit_stack_change", {
      selection: {
        frontend_compute: "vercel-hobby",
        database: "supabase-free",
      },
      useMode: "commercial",
      mau: 1_000,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const data = result.data as {
      bottleneckShape: { id: string };
      firstNodeToBreak: { providerId: string } | null;
      wiringRules: unknown[];
      growthLadder: unknown[];
    };
    expect(data.bottleneckShape.id).toBeTruthy();
    expect(data.firstNodeToBreak?.providerId).toBe("vercel-hobby");
    expect(data.wiringRules.length).toBeGreaterThan(0);
    expect(data.growthLadder.length).toBe(3);
  });

  it("scans local repository files for provider detection and code footguns", () => {
    const result = callMcpTool("scan_local_repo", {
      projectName: "demo-app",
      files: [
        {
          path: "package.json",
          content: JSON.stringify({
            name: "demo-app",
            dependencies: {
              "@supabase/supabase-js": "^2.0.0",
              "@upstash/redis": "^1.0.0",
            },
          }),
        },
        {
          path: "src/app/page.tsx",
          content: `export function Feed() {
  setInterval(() => fetch("/api/poll"), 2000);
  return <img src="https://xyz.supabase.co/storage/v1/object/public/avatars/a.png" alt="avatar" />;
}`,
        },
      ],
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const data = result.data as {
      detectedProviders: string[];
      findings: Array<{ rule: string }>;
      workspaceUrlHash: string;
    };
    expect(data.detectedProviders).toContain("supabase-free");
    expect(data.detectedProviders).toContain("upstash-redis");
    expect(data.findings.some((finding) => finding.rule === "polling_interval")).toBe(true);
    expect(data.workspaceUrlHash).toContain("pitch=demo-app");
  });

  it("computes deterministic speedrun winners across categories", () => {
    const result = callMcpTool("speedrun_optimize", {
      useMode: "commercial",
      capabilities: { auth: true, fileUploads: true },
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const data = result.data as {
      maxRunway: { selection: Record<string, string>; breakingMau: number | null };
      noCard: { selection: Record<string, string>; breakingMau: number | null };
      lowLockIn: { selection: Record<string, string>; breakingMau: number | null };
    };
    expect(Object.keys(data.maxRunway.selection).length).toBeGreaterThan(0);
    expect(Object.keys(data.noCard.selection).length).toBeGreaterThan(0);
    expect(Object.keys(data.lowLockIn.selection).length).toBeGreaterThan(0);
  });

  it("returns an explicit error for unknown tool names", () => {
    const result = callMcpTool("nonexistent_tool", {});
    expect(result.ok).toBe(false);
  });
});
