"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRadio } from "./useRadio";
import { Lyrics, useLyrics } from "./Lyrics";
import { SITE } from "@/lib/site";

/* ───────────────────────── helpers ───────────────────────── */

const artUrl = (id: string) => `/api/art?v=${id}`;
const FALLBACK = ["#ff3d81", "#7c5cff", "#16081f"] as const;

function Art({ id, className, alt = "" }: { id: string; className?: string; alt?: string }) {
  const [fallback, setFallback] = useState(false);
  const [loaded, setLoaded] = useState(false);
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      className={className}
      alt={alt}
      draggable={false}
      src={fallback ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : artUrl(id)}
      data-loaded={loaded || undefined}
      onLoad={() => setLoaded(true)}
      onError={() => setFallback(true)}
    />
  );
}

/** Pull a vivid 3-colour palette out of the album art (central square only: skips letterbox bars). */
function usePalette(id?: string) {
  const [pal, setPal] = useState<readonly [string, string, string]>(FALLBACK);
  useEffect(() => {
    if (!id) return;
    let dead = false;
    const img = new Image();
    img.onload = () => {
      if (dead) return;
      const N = 36;
      const c = document.createElement("canvas");
      c.width = c.height = N;
      const x = c.getContext("2d", { willReadFrequently: true })!;
      const side = Math.min(img.width, img.height);
      x.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, N, N);
      const d = x.getImageData(0, 0, N, N).data;
      const buckets = Array.from({ length: 12 }, () => ({ w: 0, h: 0, s: 0, l: 0 }));
      for (let i = 0; i < d.length; i += 4) {
        const r = d[i] / 255, g = d[i + 1] / 255, b = d[i + 2] / 255;
        const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
        const l = (mx + mn) / 2;
        const dl = mx - mn;
        if (dl < 0.08 || l < 0.12 || l > 0.93) continue;
        const s = dl / (1 - Math.abs(2 * l - 1));
        let h = mx === r ? ((g - b) / dl) % 6 : mx === g ? (b - r) / dl + 2 : (r - g) / dl + 4;
        h = (h * 60 + 360) % 360;
        const w = s * (1 - Math.abs(l - 0.5) * 1.2);
        const k = buckets[Math.floor(h / 30) % 12];
        k.w += w; k.h += h * w; k.s += s * w; k.l += l * w;
      }
      const ranked = buckets.filter((b) => b.w > 0).sort((a, b) => b.w - a.w);
      if (!ranked.length) return setPal(FALLBACK);
      const hue = (b: (typeof ranked)[number]) => b.h / b.w;
      const h1 = hue(ranked[0]);
      const far = ranked.find((b) => {
        const dh = Math.abs(hue(b) - h1);
        return Math.min(dh, 360 - dh) > 40;
      });
      const h2 = far ? hue(far) : (h1 + 70) % 360;
      const sat = Math.max(0.75, Math.min(1, ranked[0].s / ranked[0].w + 0.25));
      setPal([
        `hsl(${h1.toFixed(0)} ${(sat * 100).toFixed(0)}% 58%)`,
        `hsl(${h2.toFixed(0)} ${(Math.max(0.7, sat) * 100).toFixed(0)}% 60%)`,
        `hsl(${h1.toFixed(0)} 55% 7%)`,
      ]);
    };
    img.onerror = () => !dead && setPal(FALLBACK);
    img.src = artUrl(id);
    return () => {
      dead = true;
    };
  }, [id]);
  return pal;
}

/* ───────────────────── TV static between songs ───────────────────── */

function StaticBurst({ trigger }: { trigger: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (trigger < 2) return; // the opening handles the first song
    const cv = ref.current!;
    const ctx = cv.getContext("2d")!;
    const W = (cv.width = 200), H = (cv.height = 120);
    const t0 = performance.now();
    let raf = 0;
    const frame = (now: number) => {
      const p = (now - t0) / 750;
      if (p >= 1) {
        cv.style.opacity = "0";
        return;
      }
      const img = ctx.createImageData(W, H);
      for (let i = 0; i < img.data.length; i += 4) {
        const v = Math.random() * 255;
        img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
        img.data[i + 3] = 255;
      }
      ctx.putImageData(img, 0, 0);
      // tearing bands
      for (let k = 0; k < 4; k++) {
        ctx.fillStyle = `rgba(0,0,0,${Math.random() * 0.6})`;
        ctx.fillRect(0, Math.random() * H, W, 2 + Math.random() * 8);
      }
      cv.style.opacity = String(Math.pow(1 - p, 1.6) * 0.85);
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [trigger]);
  return <canvas ref={ref} className="static" />;
}

/* ───────────────────── fake spectrum (we can't tap iframe audio) ───────────────────── */

function Spectrum({ muted, active }: { muted: boolean; active: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const flags = useRef({ muted, active });
  flags.current = { muted, active };
  useEffect(() => {
    const cv = ref.current!;
    const ctx = cv.getContext("2d")!;
    let raf = 0, amp = 0, frameN = 0, c1 = "#ff3d81", c2 = "#7c5cff";
    const BARS = 72;
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      cv.width = cv.clientWidth * dpr;
      cv.height = cv.clientHeight * dpr;
    };
    resize();
    window.addEventListener("resize", resize);
    const loop = (ms: number) => {
      const t = ms / 1000;
      if (frameN++ % 20 === 0) {
        const cs = getComputedStyle(cv);
        c1 = cs.getPropertyValue("--c1").trim() || c1;
        c2 = cs.getPropertyValue("--c2").trim() || c2;
      }
      const { muted: m, active: a } = flags.current;
      const target = !a ? 0.05 : m ? 0.16 : 1;
      amp += (target - amp) * 0.05;
      const W = cv.width, H = cv.height;
      ctx.clearRect(0, 0, W, H);
      const beat = Math.pow((Math.sin(t * Math.PI * 2 * 1.9) + 1) / 2, 3); // ~114 bpm kick
      const g = ctx.createLinearGradient(0, H, 0, 0);
      g.addColorStop(0, c1);
      g.addColorStop(1, c2);
      ctx.fillStyle = g;
      const bw = W / BARS;
      for (let i = 0; i < BARS; i++) {
        const x = i / BARS;
        const lowW = Math.exp(-x * 3.2); // bass-heavy
        const n =
          0.5 +
          0.5 * Math.sin(t * (2.1 + (i % 7) * 0.37) + i * 0.9) * Math.sin(t * 0.7 + i * 0.23 + 1.7);
        const h = Math.max(0.03, (0.12 + n * 0.5 * (0.5 + lowW) + beat * 0.35 * lowW) * amp + 0.02);
        const bh = h * H;
        const r = Math.max(1, bw * 0.28);
        ctx.beginPath();
        ctx.roundRect(i * bw + bw * 0.18, H - bh, bw * 0.64, bh, r);
        ctx.fill();
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
    };
  }, []);
  return <canvas ref={ref} className="spectrum" />;
}

/* ───────────────────── opening: needle drop ───────────────────── */

/**
 * A needle lands in the dark. Its sound ripples outward and settles into the grooves of a record.
 * When the player is ready the record spins up, the logo winds down into the spindle hole, and the
 * hole opens into the app. `onDrop` fires at the spin-up so the music arrives with the reveal.
 */
function Opening({ ready, colors, onDrop }: { ready: boolean; colors: readonly string[]; onDrop: () => void }) {
  const [phase, setPhase] = useState<"in" | "drop" | "done">("in");
  const [held, setHeld] = useState(false);
  const [late, setLate] = useState(false);
  const cvRef = useRef<HTMLCanvasElement>(null);
  const live = useRef({ colors, dropAt: 0 });
  live.current.colors = colors;

  // Hold on the logo until the player is warm, but never trap anyone here.
  useEffect(() => {
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const a = setTimeout(() => setHeld(true), calm ? 700 : 2600);
    const b = setTimeout(() => setLate(true), 8000);
    return () => {
      clearTimeout(a);
      clearTimeout(b);
    };
  }, []);
  useEffect(() => {
    if (phase === "in" && held && (ready || late)) {
      live.current.dropAt = performance.now();
      setPhase("drop");
    }
  }, [phase, held, ready, late]);
  useEffect(() => {
    if (ready && phase !== "in") onDrop();
  }, [ready, phase, onDrop]);
  useEffect(() => {
    if (phase !== "drop") return;
    const t = setTimeout(() => setPhase("done"), 2100);
    return () => clearTimeout(t);
  }, [phase]);

  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const cv = cvRef.current!;
    const ctx = cv.getContext("2d")!;
    const dpr = Math.min(devicePixelRatio || 1, 1.5);
    let W = 0, H = 0;
    const size = () => {
      W = innerWidth;
      H = innerHeight;
      cv.width = W * dpr;
      cv.height = H * dpr;
    };
    size();
    addEventListener("resize", size);
    const t0 = performance.now();
    let last = t0, angle = 0, raf = 0;
    const clamp = (v: number) => Math.max(0, Math.min(1, v));

    const frame = (now: number) => {
      const t = (now - t0) / 1000;
      const { colors: [c1, c2], dropAt } = live.current;
      const d = dropAt ? (now - dropAt) / 1000 : 0;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const cx = W / 2, cy = H / 2;
      const R = Math.hypot(cx, cy) * 1.05;
      const front = (1 - Math.pow(1 - clamp((t - 0.1) / 2.2), 2.4)) * R; // how far the sound has travelled
      const hole = Math.pow(clamp((d - 0.62) / 1.2), 2.6) * R * 1.15;
      angle += dt * (0.5 + Math.min(1, d) * 9);

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, W, H);

      // grooves: each ring rings like a string as the front passes, then settles into a circle
      const gap = Math.max(9, R / 62);
      for (let r = gap * 1.5, i = 0; r < R; r += gap, i++) {
        const past = front - r;
        if (past < 0) break;
        const ring = Math.exp(-past / (R * 0.2)) + Math.min(1, d * 1.6) * 0.35;
        const amp = ring * gap * 1.5;
        const rr = r + hole;
        if (rr > R + gap * 3) break;
        const lobes = 6 + (i % 5) * 3;
        ctx.beginPath();
        for (let k = 0; k <= 150; k++) {
          const a = (k / 150) * Math.PI * 2;
          const wob = Math.sin(a * lobes + t * 9 + i) * Math.sin(a * 3 - t * 4 + i * 0.6) * amp;
          const x = cx + Math.cos(a) * (rr + wob), y = cy + Math.sin(a) * (rr + wob);
          k ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
        }
        ctx.strokeStyle = i % 9 === 4 ? "#fff" : i % 2 ? c1 : c2;
        ctx.globalAlpha = clamp(0.24 + ring * 0.8) * clamp(past / gap);
        ctx.lineWidth = 0.8 + ring * 1.6;
        ctx.stroke();
      }

      // light glancing off the turning record
      ctx.globalCompositeOperation = "lighter";
      const g = ctx.createConicGradient(angle, cx, cy);
      for (const [at, c] of [[0.1, c1], [0.6, c2]] as const) {
        g.addColorStop(at - 0.09, "#000");
        g.addColorStop(at, c);
        g.addColorStop(at + 0.09, "#000");
      }
      ctx.fillStyle = g;
      ctx.globalAlpha = 0.3 * clamp((t - 0.5) / 1.4);
      ctx.beginPath();
      ctx.arc(cx, cy, front, 0, Math.PI * 2);
      ctx.fill();

      // the needle's first spark
      const spark = Math.exp(-Math.pow((t - 0.16) / 0.13, 2));
      if (spark > 0.01) {
        const s = ctx.createRadialGradient(cx, cy, 0, cx, cy, 90);
        s.addColorStop(0, "#fff");
        s.addColorStop(0.15, c1);
        s.addColorStop(1, "transparent");
        ctx.globalAlpha = spark;
        ctx.fillStyle = s;
        ctx.fillRect(cx - 90, cy - 90, 180, 180);
      }

      // the spindle hole opens onto the app
      if (hole > 0.5) {
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = "destination-out";
        ctx.beginPath();
        ctx.arc(cx, cy, hole, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalCompositeOperation = "source-over";
        ctx.strokeStyle = "#fff";
        ctx.lineWidth = 2 + gap * 0.25;
        ctx.stroke();
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      removeEventListener("resize", size);
    };
  }, []);

  if (phase === "done") return null;
  return (
    <div className={`opening ${phase}`} aria-hidden>
      <canvas ref={cvRef} />
      <div className="op-logo">
        {"jams".split("").map((c, i) => (
          <b key={i} style={{ ["--i" as any]: i }}>{c}</b>
        ))}
      </div>
    </div>
  );
}

/* ───────────────────── volume ───────────────────── */

function Volume({ volume, silent, onMute, onVolume }: { volume: number; silent: boolean; onMute: () => void; onVolume: (v: number) => void }) {
  const shown = silent ? 0 : volume;
  return (
    <div className={`vol ${silent ? "silent" : ""}`}>
      <button data-mute onClick={onMute} aria-label={silent ? "Unmute" : "Mute"} title={silent ? "Unmute (M)" : "Mute (M)"}>
        <svg viewBox="0 0 24 24" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round">
          <path d="M3.5 9.5v5h3.6L12 19V5L7.1 9.5H3.5z" fill="currentColor" stroke="none" />
          {silent ? <path d="M16 9.5l5 5m0-5l-5 5" /> : <path d="M15.4 9.2a4 4 0 0 1 0 5.6" />}
          {!silent && volume > 50 && <path d="M18.1 6.6a7.7 7.7 0 0 1 0 10.8" />}
        </svg>
      </button>
      <input
        type="range"
        min={0}
        max={100}
        value={shown}
        onChange={(e) => onVolume(Number(e.target.value))}
        aria-label="Volume"
        style={{ ["--v" as any]: `${shown}%` }}
      />
    </div>
  );
}

/* ───────────────────── header links ───────────────────── */

function Links() {
  const [copied, setCopied] = useState<boolean | null>(null);
  useEffect(() => {
    if (copied === null) return;
    const t = setTimeout(() => setCopied(null), 2200);
    return () => clearTimeout(t);
  }, [copied]);

  const share = async () => {
    try {
      await navigator.clipboard.writeText(SITE.shareUrl);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <nav className="links" aria-label="Links">
      <span className="copied" role="status">
        {copied === null ? "" : copied ? "Link copied" : SITE.shareUrl}
      </span>
      <button className="icon-btn" onClick={share} aria-label="Copy link to share" title="Copy link to share">
        <svg viewBox="0 0 24 24" aria-hidden fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          {copied ? (
            <path d="M4.5 12.5l5 5 10-11" />
          ) : (
            <path d="M10 13.5a4.5 4.5 0 0 0 6.6.4l2.7-2.7a4.5 4.5 0 0 0-6.4-6.4l-1.5 1.5M14 10.5a4.5 4.5 0 0 0-6.6-.4l-2.7 2.7a4.5 4.5 0 0 0 6.4 6.4l1.5-1.5" />
          )}
        </svg>
      </button>
      <a className="icon-btn" href={SITE.repoUrl} target="_blank" rel="noreferrer" aria-label="Source code on GitHub" title="GitHub">
        <svg viewBox="0 0 16 16" aria-hidden fill="currentColor">
          <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82a7.4 7.4 0 0 1 4 0c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8z" />
        </svg>
      </a>
      <a className="icon-btn" href={SITE.authorUrl} target="_blank" rel="noreferrer" aria-label="Made by Ankur: ankur.work" title="ankur.work">
        <svg viewBox="0 0 24 24" aria-hidden fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <circle cx="12" cy="8" r="4" />
          <path d="M4.5 20.5a7.5 7.5 0 0 1 15 0" />
        </svg>
      </a>
    </nav>
  );
}

/* ───────────────────── main ───────────────────── */

const SHOWN = 60;

export default function Radio() {
  const r = useRadio();
  const { current, started, progress, tuneIn } = r;
  const onDeck = current ?? r.upcoming[0];
  const [c1, c2, c3] = usePalette(onDeck?.id);
  const lyrics = useLyrics(onDeck, progress.d, current ? r.upcoming[0] : undefined);
  const silent = r.muted || r.blocked;
  const [link, setLink] = useState("");
  const [open, setOpen] = useState(false);
  const [tilt, setTilt] = useState({ x: 0, y: 0 });
  const [prevArt, setPrevArt] = useState<string | undefined>();
  const lastArt = useRef<string | undefined>(undefined);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLOListElement>(null);
  const openerRef = useRef<HTMLButtonElement>(null);

  // keep the previous cover around for a crossfade on the backdrop
  useEffect(() => {
    if (current?.id !== lastArt.current) {
      setPrevArt(lastArt.current);
      lastArt.current = current?.id;
      const t = setTimeout(() => setPrevArt(undefined), 1800);
      return () => clearTimeout(t);
    }
  }, [current?.id]);

  useEffect(() => {
    document.title = current ? `${current.title} · ${SITE.name}` : SITE.title;
  }, [current]);

  const close = useCallback(() => {
    setOpen(false);
    openerRef.current?.focus();
  }, []);
  useEffect(() => {
    if (!open) return;
    inputRef.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, close]);

  // have the next cover ready before its song starts
  const nextId = r.upcoming[0]?.id;
  useEffect(() => {
    if (nextId) new Image().src = artUrl(nextId);
  }, [nextId]);

  const pct = progress.d ? Math.min(1, progress.t / progress.d) : 0;
  const arm = 82 - pct * 21; // tonearm sweeps outer → inner groove as the song plays
  const artist = (onDeck?.artist || "jams").toUpperCase();
  const title = current?.title ?? "";

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (await r.addLink(link)) {
      setLink("");
      listRef.current?.scrollTo({ top: 0 }); // the new song is up next, so show it
    }
  };

  return (
    <main
      className={`app ${started ? "is-live" : "is-idle"} ${silent ? "is-muted" : ""} ${lyrics.length ? "has-lyrics" : ""}`}
      style={{ ["--c1" as any]: c1, ["--c2" as any]: c2, ["--c3" as any]: c3 }}
    >
      {/* the YouTube engine lives out of sight; no pointer events, no controls */}
      <div className="yt-host" aria-hidden>
        <div id="jams-yt" />
      </div>

      <div className="backdrop" aria-hidden>
        {prevArt && <Art id={prevArt} className="bd-img bd-out" />}
        {onDeck && <Art key={onDeck.id} id={onDeck.id} className="bd-img bd-in" />}
        <div className="blob b1" />
        <div className="blob b2" />
        <div className="blob b3" />
        <div className="shade" />
        <div className="grain" />
        <div className="scan" />
      </div>

      <div className="marquees" aria-hidden>
        <div className="mq mq-a">
          <div>{Array.from({ length: 10 }, (_, i) => <span key={i}>{artist}</span>)}</div>
        </div>
        <div className="mq mq-b">
          <div>{Array.from({ length: 10 }, (_, i) => <span key={i}>{(title || "jams").toUpperCase()}</span>)}</div>
        </div>
      </div>

      <header className="top">
        <span className="logo-word">jams</span>
        <Links />
      </header>

      <section className="stage">
        <div
          className="deck"
          onPointerMove={(e) => {
            const b = e.currentTarget.getBoundingClientRect();
            setTilt({ x: ((e.clientX - b.left) / b.width - 0.5) * 2, y: ((e.clientY - b.top) / b.height - 0.5) * 2 });
          }}
          onPointerLeave={() => setTilt({ x: 0, y: 0 })}
          style={{ ["--rx" as any]: `${-tilt.y * 9}deg`, ["--ry" as any]: `${tilt.x * 11}deg` }}
        >
          <div className="deck-3d">
            <div className="glow" />
            <div className="vinyl">
              <div className="vinyl-spin">
                <div className="grooves" />
                <div className="sheen" />
                <div className="label">{current && <Art key={current.id} id={current.id} className="label-img" />}</div>
                <div className="spindle" />
              </div>
            </div>
            <div className="sleeve">
              {prevArt && <Art key={"p" + prevArt} id={prevArt} className="cover-prev" />}
              {current && <Art key={current.id} id={current.id} className="cover" alt={`${title} cover art`} />}
              <div className="gloss" />
              <div className="corner tl" /><div className="corner br" />
            </div>
            <div className="tonearm" style={{ transform: `translateZ(60px) rotate(${started ? -arm : -102}deg)` }}>
              <i className="arm-bar" />
              <i className="arm-head" />
            </div>
            <div className="pivot" />
          </div>
        </div>

        <div className="info">
          {lyrics.length > 0 && <Lyrics key={"ly" + current?.id} lines={lyrics} getTime={r.getTime} />}
          <h1 key={current?.id} className="title">{title}</h1>
          <p key={(current?.id ?? "") + "a"} className="artist">{current?.artist}</p>
          <div className="progress" aria-hidden>
            <i style={{ transform: `scaleX(${pct})` }} />
          </div>
        </div>
      </section>

      <footer className="dock">
        <Volume volume={r.volume} silent={silent} onMute={r.toggleMute} onVolume={r.setVolume} />
        <p className="hint" role="status">{r.blocked ? "Click anywhere for sound" : ""}</p>
        <button ref={openerRef} className="icon-btn queue-btn" onClick={() => setOpen(true)} aria-expanded={open} aria-controls="queue" aria-label="Queue" title="Queue">
          <svg viewBox="0 0 24 24" aria-hidden fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="M4 6.5h16M4 12h16M4 17.5h9" />
          </svg>
        </button>
      </footer>

      <Spectrum muted={silent} active={started} />
      <StaticBurst trigger={r.plays} />

      {/* ── queue: hidden until asked for ── */}
      <div className={`scrim ${open ? "open" : ""}`} onClick={close} />
      <aside id="queue" className={`panel ${open ? "open" : ""}`} role="dialog" aria-label="Queue" inert={!open}>
        <div className="panel-top">
          <h2>Queue</h2>
          <button className="x" onClick={close} aria-label="Close queue">
            <svg viewBox="0 0 24 24" aria-hidden stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M5 5l14 14M19 5L5 19" /></svg>
          </button>
        </div>
        <form onSubmit={submit}>
          <div className="field">
            <input
              ref={inputRef}
              value={link}
              onChange={(e) => {
                setLink(e.target.value);
                r.clearNotice();
              }}
              aria-label="YouTube Music link"
              placeholder="Paste a YouTube Music link"
              spellCheck={false}
              autoComplete="off"
            />
            <button disabled={r.adding || !link.trim()}>{r.adding ? "Adding…" : "Add"}</button>
          </div>
          <p className={`notice ${r.notice?.kind ?? ""}`} role="status">{r.notice?.text ?? ""}</p>
        </form>
        <ol ref={listRef}>
          {r.upcoming.slice(0, SHOWN).map((t, i) => (
            <li key={t.id + i}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`https://i.ytimg.com/vi/${t.id}/mqdefault.jpg`} alt="" loading="lazy" />
              <div>
                <b>{t.title}</b>
                <small>{t.artist}</small>
              </div>
            </li>
          ))}
          {r.upcoming.length > SHOWN && <li className="more">and {r.upcoming.length - SHOWN} more</li>}
        </ol>
      </aside>

      <Opening ready={r.ready} colors={[c1, c2]} onDrop={tuneIn} />
    </main>
  );
}
