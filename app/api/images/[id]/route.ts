import { imageBytes } from "@/lib/media";
import { transaction } from "@/lib/database";
import { id as valid } from "@/lib/security";
export async function GET(
  _r: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!valid.safeParse(id).success) return new Response(null, { status: 404 });
  const f = await transaction((t) =>
    t.one("SELECT mime,bytes,object_key FROM media WHERE id=$1", [id]),
  );
  return f
    ? new Response(await imageBytes(f.bytes,f.object_key), {
        headers: {
          "Content-Type": f.mime,
          "X-Content-Type-Options": "nosniff",
          "Cache-Control": "public,max-age=31536000,immutable",
        },
      })
    : new Response(null, { status: 404 });
}
