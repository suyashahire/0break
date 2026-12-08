import { submitBlueprint } from "@/lib/db/blueprints";

export async function POST(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  try {
    return await submitBlueprint(slug)
      ? Response.json({ galleryStatus: "pending" })
      : Response.json({ message: "Blueprint not found." }, { status: 404 });
  } catch {
    return Response.json({ message: "Gallery submissions are temporarily unavailable." }, { status: 503 });
  }
}
