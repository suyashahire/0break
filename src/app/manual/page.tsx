import type { Metadata } from "next";
import { ManualWorkspace } from "@/components/canvas/manual-workspace";

export const metadata: Metadata = { title: "Manual mode" };

export default function ManualPage() {
  return <ManualWorkspace />;
}
