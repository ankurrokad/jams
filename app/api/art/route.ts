// Same-origin proxy for album art so the browser can read pixels (colour extraction).
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get("v") ?? "";
  if (!/^[\w-]{11}$/.test(id)) return new Response("bad id", { status: 400 });
  for (const name of ["maxresdefault", "hqdefault"]) {
    const r = await fetch(`https://i.ytimg.com/vi/${id}/${name}.jpg`).catch(() => null);
    // maxres falls back to a tiny 120px placeholder when missing
    const buf = r?.ok ? await r.arrayBuffer() : null;
    if (buf && buf.byteLength > 5000) {
      return new Response(buf, {
        headers: { "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=86400, immutable" },
      });
    }
  }
  return new Response("not found", { status: 404 });
}
