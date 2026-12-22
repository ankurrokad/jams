import type { ResolveResult, Track } from "./types";

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
const HEADERS = {
  "User-Agent": UA,
  "Accept-Language": "en-US,en;q=0.9",
  Cookie: "CONSENT=YES+1; SOCS=CAI",
};
const CLIENT = { clientName: "WEB", clientVersion: "2.20240101.00.00", hl: "en", gl: "US" };

const VIDEO_RE = /^[\w-]{11}$/;

export type Parsed =
  | { kind: "playlist"; id: string }
  | { kind: "video"; id: string }
  | { kind: "album"; id: string };

/** Accepts youtube.com / music.youtube.com / youtu.be links, or bare ids. */
export function parseInput(raw: string): Parsed | null {
  const s = raw.trim();
  if (!s) return null;
  if (/^(PL|OLAK5uy_|UU|FL|LL)[\w-]{10,}$/.test(s)) return { kind: "playlist", id: s };
  if (/^MPREb_[\w-]+$/.test(s)) return { kind: "album", id: s };
  if (VIDEO_RE.test(s) && !s.includes(".")) return { kind: "video", id: s };
  let u: URL;
  try {
    u = new URL(/^https?:\/\//i.test(s) ? s : "https://" + s);
  } catch {
    return null;
  }
  const host = u.hostname.replace(/^www\./, "");
  if (!/(^|\.)youtube\.com$|^youtu\.be$/.test(host)) return null;

  const list = u.searchParams.get("list");
  const v = u.searchParams.get("v");
  const browse = u.pathname.match(/\/browse\/(MPREb_[\w-]+)/);
  if (browse) return { kind: "album", id: browse[1] };
  // Auto-generated mixes (RD…) can't be listed; fall back to the single video.
  if (list && !list.startsWith("RD")) return { kind: "playlist", id: list };
  if (v && VIDEO_RE.test(v)) return { kind: "video", id: v };
  if (host === "youtu.be") {
    const id = u.pathname.slice(1, 12);
    if (VIDEO_RE.test(id)) return { kind: "video", id };
  }
  const short = u.pathname.match(/\/(?:shorts|embed|live)\/([\w-]{11})/);
  if (short) return { kind: "video", id: short[1] };
  return null;
}

function clean(artist: string) {
  return artist.replace(/\s*-\s*Topic$/i, "").replace(/VEVO$/i, "").trim();
}

/** "Artist - Song (Official Video) [4K]" -> "Song" */
function cleanTitle(title: string, artist: string) {
  let t = title
    .replace(/\s*[([][^)\]]*\b(official|video|audio|lyrics?|visuali[sz]er|remaster(ed)?|4k|hd|hq|mv)\b[^)\]]*[)\]]/gi, "")
    .trim();
  const prefix = artist.toLowerCase() + " - ";
  if (artist && t.toLowerCase().startsWith(prefix)) t = t.slice(prefix.length).trim();
  return t || title;
}

function parseDuration(t?: string) {
  if (!t) return undefined;
  const parts = t.split(":").map(Number);
  if (parts.some(Number.isNaN)) return undefined;
  return parts.reduce((a, n) => a * 60 + n, 0);
}

function extractTracks(root: unknown): Track[] {
  const out: Track[] = [];
  const seen = new Set<string>();
  const push = (t: Track) => {
    t.title = cleanTitle(t.title, t.artist);
    if (VIDEO_RE.test(t.id) && !seen.has(t.id)) {
      seen.add(t.id);
      out.push(t);
    }
  };
  const walk = (o: any) => {
    if (!o || typeof o !== "object") return;
    if (Array.isArray(o)) return o.forEach(walk);
    if (o.playlistVideoRenderer) {
      const r = o.playlistVideoRenderer;
      push({
        id: r.videoId,
        title: r.title?.runs?.[0]?.text ?? r.title?.simpleText ?? "Untitled",
        artist: clean(r.shortBylineText?.runs?.[0]?.text ?? ""),
        duration: Number(r.lengthSeconds) || undefined,
      });
    } else if (o.lockupViewModel?.contentId && VIDEO_RE.test(o.lockupViewModel.contentId)) {
      const l = o.lockupViewModel;
      const meta = l.metadata?.lockupMetadataViewModel;
      const artist = meta?.metadata?.contentMetadataViewModel?.metadataRows?.[0]?.metadataParts?.[0]?.text?.content;
      let dur: number | undefined;
      const badges = JSON.stringify(l.contentImage ?? {}).match(/"text":"(\d{1,2}:\d{2}(?::\d{2})?)"/);
      if (badges) dur = parseDuration(badges[1]);
      push({ id: l.contentId, title: meta?.title?.content ?? "Untitled", artist: clean(artist ?? ""), duration: dur });
    }
    for (const k in o) walk(o[k]);
  };
  walk(root);
  return out;
}

/**
 * Next-page token for the track list. Only looks at lists that actually hold tracks:
 * the page carries a second token that loads unrelated recommendations.
 */
function findToken(root: unknown): string | null {
  const isTrack = (o: any) => o?.playlistVideoRenderer || VIDEO_RE.test(o?.lockupViewModel?.contentId ?? "");
  const walk = (o: any): string | null => {
    if (!o || typeof o !== "object") return null;
    if (Array.isArray(o) && o.some(isTrack)) {
      const more = o.find((x) => x?.continuationItemViewModel || x?.continuationItemRenderer);
      return more ? JSON.stringify(more).match(/"token":"([^"]+)"/)?.[1] ?? null : null;
    }
    for (const k in o) {
      const t = walk(o[k]);
      if (t) return t;
    }
    return null;
  };
  return walk(root);
}

async function fetchPlaylist(id: string): Promise<ResolveResult> {
  const res = await fetch(`https://www.youtube.com/playlist?list=${encodeURIComponent(id)}`, {
    headers: HEADERS,
    cache: "no-store",
  });
  if (!res.ok) throw new Error("YouTube didn't answer for that playlist.");
  const html = await res.text();
  const m = html.match(/var ytInitialData = (\{.*?\});<\/script>/s);
  if (!m) throw new Error("Couldn't read that playlist.");
  const data = JSON.parse(m[1]);
  const title: string = (data?.metadata?.playlistMetadataRenderer?.title ?? "Untitled playlist").replace(
    /^(Album|Single|EP)\s-\s/,
    ""
  );
  let tracks = extractTracks(data);
  let token = findToken(data);
  for (let page = 0; token && page < 6 && tracks.length < 500; page++) {
    const r = await fetch("https://www.youtube.com/youtubei/v1/browse?prettyPrint=false", {
      method: "POST",
      headers: { ...HEADERS, "Content-Type": "application/json" },
      body: JSON.stringify({ context: { client: CLIENT }, continuation: token }),
      cache: "no-store",
    });
    if (!r.ok) break;
    const more = await r.json();
    const next = extractTracks(more);
    const known = new Set(tracks.map((t) => t.id));
    tracks = tracks.concat(next.filter((t) => !known.has(t.id)));
    token = findToken(more);
  }
  if (!tracks.length) throw new Error("That playlist is empty or private.");
  return { source: { id, kind: "playlist", title, count: tracks.length }, tracks };
}

async function albumToPlaylist(browseId: string): Promise<string> {
  const r = await fetch("https://music.youtube.com/youtubei/v1/browse?prettyPrint=false", {
    method: "POST",
    headers: { "User-Agent": UA, "Content-Type": "application/json", Origin: "https://music.youtube.com" },
    body: JSON.stringify({
      context: { client: { clientName: "WEB_REMIX", clientVersion: "1.20240101.01.00", hl: "en" } },
      browseId,
    }),
    cache: "no-store",
  });
  const text = await r.text();
  const m = text.match(/OLAK5uy_[\w-]+/);
  if (!m) throw new Error("Couldn't find that album.");
  return m[0];
}

async function fetchVideo(id: string): Promise<ResolveResult> {
  const r = await fetch(
    `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent("https://www.youtube.com/watch?v=" + id)}`,
    { headers: HEADERS, cache: "no-store" }
  );
  if (!r.ok) throw new Error("That song can't be played (private or embedding disabled).");
  const j = await r.json();
  const artist = clean(j.author_name ?? "");
  const track: Track = { id, title: cleanTitle(j.title ?? "Untitled", artist), artist };
  return { source: { id, kind: "track", title: track.title, count: 1 }, tracks: [track] };
}

export async function resolve(raw: string): Promise<ResolveResult> {
  const p = parseInput(raw);
  if (!p) throw new Error("That doesn't look like a YouTube / YouTube Music link.");
  if (p.kind === "album") return fetchPlaylist(await albumToPlaylist(p.id));
  if (p.kind === "playlist") return fetchPlaylist(p.id);
  return fetchVideo(p.id);
}
