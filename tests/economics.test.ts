import { describe, expect, it } from "vitest";
import { PRESETS } from "../src/lib/presets";
import {
  computePaymentFeePerPayingUser,
  evaluateUnitEconomicsCurve,
  evaluateUnitEconomicsPoint,
} from "../src/lib/simulator/economics";
import type { StackSelection } from "../src/lib/workload";

const spec = PRESETS["b2b-micro-saas"].spec;

describe("startup unit economics overlay", () => {
  it("computes Stripe vs Merchant of Record fees accurately", () => {
    const stripeFee = computePaymentFeePerPayingUser(20, "stripe");
    const morFee = computePaymentFeePerPayingUser(20, "mor");

    expect(stripeFee).toBeCloseTo(20 * 0.029 + 0.3, 4);
    expect(morFee).toBeCloseTo(20 * 0.05 + 0.5, 4);
    expect(morFee).toBeGreaterThan(stripeFee);
  });

  it("calculates net revenue, infra cost, and net profit per MAU sample", () => {
    const point = evaluateUnitEconomicsPoint(1_000, 25, {
      monthlyPriceUsd: 20,
      paidConversionPct: 5,
      processor: "stripe",
    });

    expect(point.payingUsers).toBe(50);
    expect(point.grossRevenueUsd).toBe(1000);
    expect(point.paymentFeesUsd).toBeCloseTo(50 * (20 * 0.029 + 0.3), 2);
    expect(point.netRevenueUsd).toBeCloseTo(1000 - point.paymentFeesUsd, 2);
    expect(point.netProfitUsd).toBeCloseTo(point.netRevenueUsd - 25, 2);
  });

  it("identifies firstLossMau when low-margin paid revenue falls below paid infra upgrades", () => {
    const selection: StackSelection = {
      frontend_compute: "vercel-hobby",
      database: "supabase-free",
      auth: "clerk-hobby",
    };

    const curve = evaluateUnitEconomicsCurve(
      selection,
      spec,
      "steady",
      undefined,
      {
        monthlyPriceUsd: 5,
        paidConversionPct: 0.2,
        processor: "mor",
      },
      [1_000, 10_000, 50_000, 100_000],
    );

    expect(curve.firstLossMau).not.toBeNull();
    expect(curve.points.some((point) => point.netProfitUsd < 0)).toBe(true);
  });

  it("stays cash-flow positive with healthy SaaS pricing and conversion", () => {
    const selection: StackSelection = {
      frontend_compute: "cloudflare-workers",
      database: "neon-free",
      auth: "better-auth",
    };

    const curve = evaluateUnitEconomicsCurve(
      selection,
      spec,
      "steady",
      undefined,
      {
        monthlyPriceUsd: 29,
        paidConversionPct: 4,
        processor: "stripe",
      },
      [1_000, 5_000, 20_000, 50_000],
    );

    expect(curve.firstLossMau).toBeNull();
    expect(curve.points[curve.points.length - 1].netProfitUsd).toBeGreaterThan(0);
  });
});
