import { renderAutopsySvg } from "@/lib/compiler/autopsy-svg";
import { findSavedBlueprint } from "@/lib/db/blueprints";
import { PRESET_IDS, PRESETS } from "@/lib/presets";
import { simulate } from "@/lib/simulator/simulate";
import { SAVED_BLUEPRINT_SLUG } from "@/lib/workspace/generate";

export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const presetId = PRESET_IDS.find((item) => item === slug);
  if (presetId) {
    const preset = PRESETS[presetId];
    const mode = presetId === "image-marketplace" ? "egress" : "steady";
    const simulation = simulate(preset.selection, preset.spec, preset.spec.workload.initialMau, mode, preset.assumptions);
    const svg = renderAutopsySvg(preset.spec.projectName, simulation);
    return new Response(svg, {
      headers: {
        "Content-Type": "image/svg+xml; charset=utf-8",
        "Cache-Control": "public, max-age=3600, s-maxage=86400",
      },
    });
  }

  if (SAVED_BLUEPRINT_SLUG.test(slug)) {
    const blueprint = await findSavedBlueprint(slug).catch(() => null);
    if (blueprint) {
      const simulation = simulate(blueprint.selection, blueprint.spec, blueprint.spec.workload.initialMau, "steady");
      const svg = renderAutopsySvg(blueprint.spec.projectName, simulation);
      return new Response(svg, {
        headers: {
          "Content-Type": "image/svg+xml; charset=utf-8",
          "Cache-Control": "public, max-age=300, s-maxage=3600",
        },
      });
    }
  }

  return new Response(renderAutopsySvg("0break Architecture Simulator", null), {
    headers: {
      "Content-Type": "image/svg+xml; charset=utf-8",
      "Cache-Control": "public, max-age=300",
    },
  });
}
