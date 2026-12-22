"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { LyricLine } from "@/lib/lyrics";
import type { Track } from "@/lib/types";

const NONE: LyricLine[] = [];
const LEAD = 0.15; // land a touch early: late words feel broken, early ones feel tight

const cache = new Map<string, Promise<LyricLine[]>>();

/** Fetch once per song, retrying quietly: the lyrics service can be slow or flaky. */
function loadLyrics(track: Track, duration: number): Promise<LyricLine[]> {
  const hit = cache.get(track.id);
  if (hit) return hit;
  const q = new URLSearchParams({ title: track.title, artist: track.artist, duration: String(duration) });
  const job = (async () => {
    for (let i = 0; i < 4; i++) {
      try {
        const r = await fetch("/api/lyrics?" + q);
        if (r.ok) return ((await r.json()).lines ?? []) as LyricLine[];
      } catch {}
      await new Promise((r) => setTimeout(r, 1500 * (i + 1)));
    }
    cache.delete(track.id); // let a later play try again
    return [];
  })();
  cache.set(track.id, job);
  return job;
}

/** Timed lyrics for the current song, or [] when there are none. Warms up the next song's too. */
export function useLyrics(track: Track | undefined, playerDuration: number, next?: Track) {
  const [state, setState] = useState<{ id: string; lines: LyricLine[] }>({ id: "", lines: [] });
  const duration = Math.round(track?.duration || playerDuration);
  useEffect(() => {
    if (!track || !duration) return;
    let dead = false;
    loadLyrics(track, duration).then((lines) => !dead && setState({ id: track.id, lines }));
    return () => {
      dead = true;
    };
  }, [track, duration]);
  useEffect(() => {
    if (next?.duration) loadLyrics(next, next.duration);
  }, [next]);
  return state.id === track?.id ? state.lines : NONE;
}

/** Break a phrase into 1–4 rows of roughly equal length. */
function toRows(words: string[]): string[][] {
  const chars = words.join(" ").length;
  const n = Math.min(words.length, 4, Math.max(1, Math.round(chars / 11)));
  const rows: string[][] = [];
  let left = words.slice();
  for (let r = n; r > 0; r--) {
    const target = left.join(" ").length / r;
    const row = [left.shift()!];
    while (left.length > r - 1 && row.join(" ").length + left[0].length / 2 < target) row.push(left.shift()!);
    if (r === 1) row.push(...left.splice(0));
    rows.push(row);
  }
  return rows;
}

const FILL = [1, 0.8, 0.94, 0.72, 0.88]; // uneven row widths, so the block looks set by hand

export function Lyrics({ lines, getTime }: { lines: LyricLine[]; getTime: () => number }) {
  const [at, setAt] = useState({ line: -1, words: 0 });
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const t = getTime() + LEAD;
      let i = -1;
      for (let k = 0; k < lines.length && lines[k].t <= t; k++) i = k;
      if (i >= 0 && t >= lines[i].end) i = -1;
      let words = 0;
      if (i >= 0) {
        // Only lines are timed, so spread the words across the line by their length.
        const L = lines[i];
        const ws = L.text.split(/\s+/);
        const total = ws.reduce((n, w) => n + w.length + 2, 0);
        const span = Math.min((L.end - L.t) * 0.72, ws.length * 0.36);
        let acc = 0;
        for (const w of ws) {
          if (L.t + (acc / total) * span > t) break;
          words++;
          acc += w.length + 2;
        }
      }
      setAt((p) => (p.line === i && p.words === words ? p : { line: i, words }));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [lines, getTime]);

  // Size every row to fill the box, then shrink the block if it's too tall.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || at.line < 0) return;
    const fit = () => {
      const W = el.clientWidth, H = el.clientHeight;
      const rows = [...el.querySelectorAll<HTMLElement>(".ly-row")];
      const sizes = rows.map((row, i) => {
        row.style.fontSize = "100px";
        const fill = rows.length === 1 ? 1 : FILL[(at.line + i) % FILL.length];
        return Math.min((W * fill * 100) / row.offsetWidth, H * 0.5);
      });
      const tall = sizes.reduce((a, s) => a + s * 0.98, 0);
      const k = Math.min(1, H / tall);
      rows.forEach((row, i) => (row.style.fontSize = `${sizes[i] * k}px`));
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    document.fonts?.ready.then(fit);
    return () => ro.disconnect();
  }, [at.line]);

  const line = lines[at.line];
  let n = 0;
  return (
    <div className="lyrics" ref={box}>
      {line && (
        <div className="ly-block" key={at.line} data-tilt={at.line % 3}>
          {toRows(line.text.split(/\s+/)).map((row, r) => (
            <div className="ly-line" key={r}>
              <span className="ly-row">
                {row.map((w, i) => (
                  <span key={i} className={`ly-word ${n++ < at.words ? "on" : ""}`}>{w}{i < row.length - 1 ? "\u00a0" : ""}</span>
                ))}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
