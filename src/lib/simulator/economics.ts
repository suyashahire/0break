import type { SimulationAssumptions, StackSelection, WorkloadSpec } from "../workload";
import { simulate, type SimulationMode } from "./simulate";

export type PaymentProcessor = "stripe" | "mor";

export interface UnitEconomicsInput {
  monthlyPriceUsd: number;
  paidConversionPct: number;
  processor: PaymentProcessor;
}

export interface UnitEconomicsPoint {
  mau: number;
  payingUsers: number;
  grossRevenueUsd: number;
  paymentFeesUsd: number;
  netRevenueUsd: number;
  infraCostUsd: number;
  netProfitUsd: number;
}

export interface UnitEconomicsCurve {
  points: UnitEconomicsPoint[];
  firstLossMau: number | null;
}

export const DEFAULT_UNIT_ECONOMICS: UnitEconomicsInput = {
  monthlyPriceUsd: 15,
  paidConversionPct: 2.5,
  processor: "stripe",
};

function clampFinite(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function roundUsd(value: number): number {
  return Math.round(value * 100) / 100;
}

export function computePaymentFeePerPayingUser(
  monthlyPriceUsd: number,
  processor: PaymentProcessor,
): number {
  const price = clampFinite(monthlyPriceUsd, 0, 100_000);
  if (price <= 0) return 0;
  return processor === "mor"
    ? price * 0.05 + 0.5
    : price * 0.029 + 0.3;
}

export function evaluateUnitEconomicsPoint(
  mau: number,
  infraCostUsd: number,
  input: UnitEconomicsInput,
): UnitEconomicsPoint {
  const safeMau = Math.max(0, Math.round(Number.isFinite(mau) ? mau : 0));
  const price = clampFinite(input.monthlyPriceUsd, 0, 100_000);
  const conversionPct = clampFinite(input.paidConversionPct, 0, 100);
  const payingUsers = Math.floor(safeMau * (conversionPct / 100));
  const grossRevenueUsd = roundUsd(payingUsers * price);
  const feePerUser = computePaymentFeePerPayingUser(price, input.processor);
  const paymentFeesUsd = roundUsd(payingUsers * feePerUser);
  const netRevenueUsd = roundUsd(grossRevenueUsd - paymentFeesUsd);
  const safeInfraCost = roundUsd(Math.max(0, Number.isFinite(infraCostUsd) ? infraCostUsd : 0));
  const netProfitUsd = roundUsd(netRevenueUsd - safeInfraCost);

  return {
    mau: safeMau,
    payingUsers,
    grossRevenueUsd,
    paymentFeesUsd,
    netRevenueUsd,
    infraCostUsd: safeInfraCost,
    netProfitUsd,
  };
}

export function evaluateUnitEconomicsCurve(
  selection: StackSelection,
  spec: WorkloadSpec,
  mode: SimulationMode,
  assumptions: Partial<SimulationAssumptions> | undefined,
  input: UnitEconomicsInput,
  mauPoints: readonly number[],
): UnitEconomicsCurve {
  const points: UnitEconomicsPoint[] = [];
  let firstLossMau: number | null = null;

  for (const mau of mauPoints) {
    const sim = simulate(selection, spec, mau, mode, assumptions);
    const infraCost = sim.paidUpgradeMonthlyUsd ?? 0;
    const point = evaluateUnitEconomicsPoint(mau, infraCost, input);
    points.push(point);

    if (
      firstLossMau === null &&
      point.infraCostUsd > 0 &&
      point.netProfitUsd < 0
    ) {
      firstLossMau = point.mau;
    }
  }

  return {
    points,
    firstLossMau,
  };
}
