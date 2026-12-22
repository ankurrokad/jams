import { NextResponse } from "next/server";
import { parseLrc } from "@/lib/lyrics";

// Time-synced lyrics from LRCLIB (free, community-run, no key).
type Hit = { trackName: string; artistName: string; duration: number; syncedLyrics: string | null };

const norm = (s: string) => s.normalize("NFKD").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

async function once(url: string): Promise<Hit[]> {
  const r = await fetch(url, {
    headers: { "User-Agent": "jams/0.1" },
    signal: AbortSignal.timeout(9000),
    next: { revalidate: 86400 },
  });
  if (!r.ok) throw new Error("lyrics " + r.status);
  return r.json();
}

/** LRCLIB connections sometimes hang, so if one is slow, race it against a fresh one. */
async function search(params: Record<string, string>): Promise<Hit[]> {
  const url = "https://lrclib.net/api/search?" + new URLSearchParams(params);
  const later = async (ms: number) => {
    await new Promise((r) => setTimeout(r, ms));
    return once(url + "&try=" + ms); // distinct URL: identical in-flight requests get merged
  };
  return Promise.any([once(url), later(2500), later(5000)]);
}

export async function GET(req: Request) {
  const p = new URL(req.url).searchParams;
  let title = (p.get("title") ?? "").slice(0, 200);
  let artist = (p.get("artist") ?? "").slice(0, 200);
  const duration = Number(p.get("duration"));
  if (!title || !duration) return NextResponse.json({ lines: [] }, { status: 400 });
  // uploads are often titled "Artist - Song"
  const split = title.match(/^(.+?)\s[-–—]\s(.+)$/);
  if (split) [, artist, title] = split;

  const pick = (hits: Hit[]) =>
    hits
      .filter((h) => {
        const a = norm(h.trackName), b = norm(title);
        // a different length means a different cut, and the words would drift out of time
        return h.syncedLyrics && Math.abs(h.duration - duration) <= 3 && a && b && (a.includes(b) || b.includes(a));
      })
      .sort((a, b) => Math.abs(a.duration - duration) - Math.abs(b.duration - duration))[0];
  try {
    const hit =
      pick(await search({ track_name: title, artist_name: artist })) ?? pick(await search({ q: `${title} ${artist}` }));
    return NextResponse.json(
      { lines: hit ? parseLrc(hit.syncedLyrics!) : [] },
      { headers: { "Cache-Control": "public, max-age=86400" } }
    );
  } catch {
    return NextResponse.json({ lines: [] }, { status: 502 });
  }
}
