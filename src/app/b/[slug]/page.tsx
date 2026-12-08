import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Workspace } from "@/components/canvas/workspace";
import { PRESET_IDS, PRESETS } from "@/lib/presets";
import { SAVED_BLUEPRINT_SLUG } from "@/lib/workspace/generate";

export function generateStaticParams() {
  return PRESET_IDS.map((slug) => ({ slug }));
}

async function BlueprintWorkspace({ params }: Pick<PageProps<"/b/[slug]">, "params">) {
  const { slug } = await params;
  const id = PRESET_IDS.find((item) => item === slug);
  if (id) {
    const { spec, selection, assumptions } = PRESETS[id];
    return <Workspace key={id} initialSpec={spec} presetSelection={selection} initialAssumptions={assumptions}
      initialMode={id === "image-marketplace" ? "egress" : "steady"} />;
  }
  if (!SAVED_BLUEPRINT_SLUG.test(slug)) notFound();
  await connection();
  const { findSavedBlueprint } = await import("@/lib/db/blueprints");
  const blueprint = await findSavedBlueprint(slug).catch(() => undefined);
  if (blueprint === undefined) {
    return <main className="content-width route-loading">
      <p>The saved blueprint is temporarily unavailable.</p>
      <Link className="text-link" href="/manual">Continue in Manual Mode</Link>
    </main>;
  }
  if (!blueprint) notFound();
  return <Workspace key={slug} initialSpec={blueprint.spec} savedBlueprint={{ slug, selection: blueprint.selection }} />;
}

export default function BlueprintPage(props: PageProps<"/b/[slug]">) {
  return <Suspense fallback={<main className="content-width route-loading">Loading blueprint…</main>}>
    <BlueprintWorkspace params={props.params} />
  </Suspense>;
}
