import { describe, expect, it } from "vitest";
import { solve } from "../src/lib/solver/solve";
import { buildManualSpec, parseSelectionParam } from "../src/lib/workspace/intake";

describe("manual workspace intake", () => {
  it("passes the local intake constraints and workload profile to the solver", () => {
    const spec = buildManualSpec(new URLSearchParams({
      pitch: "Maker market", budget: "zero", use: "commercial", noCard: "on",
      stack: "nextjs", access: "read_heavy", payload: "images", mau: "1200", payments: "on",
    }));

    expect(spec).toMatchObject({
      projectName: "Maker market", slugSuggestion: "maker-market", noCreditCard: true,
      workload: { initialMau: 1_200, readsPerSession: 12, avgMediaUploadMbPerUser: 1 },
      capabilities: { fileUploads: true, payments: true },
    });
    const result = solve(spec);
    expect(result.selection.frontend_compute).toBe("cloudflare-workers");
    expect(result.selection.file_storage).toBeDefined();
    expect(result.selection.file_storage).not.toBe("cloudflare-r2");
    expect(result.notices).toEqual([expect.objectContaining({ code: "payments_transaction_fees" })]);
  });

  it("supplies deterministic defaults and protects the engine from invalid intake data", () => {
    const spec = buildManualSpec(new URLSearchParams("budget=invalid&mau=NaN&access=invalid"));
    expect(spec).toMatchObject({
      projectName: "Untitled project",
      budgetMode: "zero",
      workload: { initialMau: 1_000, readsPerSession: 4 },
    });
    expect(buildManualSpec(new URLSearchParams("mau=1")).workload.initialMau).toBe(100);
    expect(buildManualSpec(new URLSearchParams("mau=100001")).workload.initialMau).toBe(100_000);
    expect(parseSelectionParam(new URLSearchParams("providers=database:vercel-hobby,auth:clerk-hobby"))).toEqual({
      auth: "clerk-hobby",
    });
  });
});
