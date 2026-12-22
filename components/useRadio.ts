"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ResolveResult, Track } from "@/lib/types";
import DEFAULT_STATIONS from "@/lib/default-stations.json";

const STORE_KEY = "jams.stations.v1";
const VOLUME_KEY = "jams.volume.v1";

const DEFAULTS = DEFAULT_STATIONS as ResolveResult[];
// Saved queues can hold a default, including the retired "Let's Start Here.": only visitor additions are kept.
const BUILT_IN = new Set([...DEFAULTS.map((s) => s.source.id), "OLAK5uy_k1AolFP1kwiJrM7P2s59dArngg6bdaXi0"]);
const addedOnly = (stations: ResolveResult[]) => stations.filter((s) => !BUILT_IN.has(s.source.id));

declare global {
  interface Window {
    YT?: any;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let ytPromise: Promise<any> | null = null;
function loadYT(): Promise<any> {
  if (ytPromise) return ytPromise;
  ytPromise = new Promise((resolve) => {
    if (window.YT?.Player) return resolve(window.YT);
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prev?.();
      resolve(window.YT);
    };
    const s = document.createElement("script");
    s.src = "https://www.youtube.com/iframe_api";
    document.head.appendChild(s);
  });
  return ytPromise;
}

function shuffle<T>(a: T[]): T[] {
  const r = a.slice();
  for (let i = r.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [r[i], r[j]] = [r[j], r[i]];
  }
  return r;
}

export type Radio = ReturnType<typeof useRadio>;

export function useRadio() {
  const playerRef = useRef<any>(null);
  const stationsRef = useRef<ResolveResult[]>([]);
  const poolRef = useRef<Map<string, Track>>(new Map());
  const queueRef = useRef<string[]>([]);
  const curRef = useRef<Track | null>(null);
  const mutedRef = useRef(false);
  const volumeRef = useRef(80);
  const blockedRef = useRef(false); // browser refused sound until the visitor interacts
  const soundOkRef = useRef(false);
  const startedRef = useRef(false);
  const readyRef = useRef(false);
  const lastLoadRef = useRef(0);
  const firstRef = useRef(true);
  const failsRef = useRef(0);
  const retriedRef = useRef<string | null>(null); // song already reloaded once after a hiccup
  const heardRef = useRef(0); // last position actually reached
  const playNextRef = useRef<() => void>(() => {});

  const [ready, setReady] = useState(false);
  const [started, setStarted] = useState(false);
  const [muted, setMuted] = useState(false);
  const [volume, setVolumeState] = useState(80);
  const [blocked, setBlocked] = useState(false);
  const [current, setCurrent] = useState<Track | null>(null);
  const [upcoming, setUpcoming] = useState<Track[]>([]);
  const [progress, setProgress] = useState({ t: 0, d: 0 });
  const [plays, setPlays] = useState(0); // increments on each track change
  const [adding, setAdding] = useState(false);
  const [notice, setNotice] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  /* ---------- pool / queue ---------- */
  const rebuildPool = useCallback(() => {
    const m = new Map<string, Track>();
    stationsRef.current.forEach((s) => s.tracks.forEach((t) => m.set(t.id, t)));
    poolRef.current = m;
    queueRef.current = queueRef.current.filter((id) => m.has(id));
  }, []);

  const ensureQueue = useCallback(() => {
    const q = queueRef.current;
    const cur = curRef.current?.id;
    const need = 5;
    let guard = 0;
    while (q.length < need && guard++ < 6) {
      const taken = new Set(q);
      if (cur) taken.add(cur);
      let fresh = [...poolRef.current.keys()].filter((id) => !taken.has(id));
      if (!fresh.length) fresh = [...poolRef.current.keys()].filter((id) => id !== q[q.length - 1]);
      if (!fresh.length) break;
      fresh = shuffle(fresh);
      // never open a new lap with the track that just played
      if (fresh.length > 1 && fresh[0] === (q[q.length - 1] ?? cur)) fresh.push(fresh.shift()!);
      q.push(...fresh);
    }
  }, []);

  const sync = useCallback(() => {
    ensureQueue();
    setUpcoming(
      queueRef.current
        .map((id) => poolRef.current.get(id))
        .filter(Boolean) as Track[]
    );
  }, [ensureQueue]);

  const persist = useCallback(() => {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(addedOnly(stationsRef.current)));
    } catch {}
  }, []);

  /* ---------- playback ---------- */
  const applyMute = useCallback(() => {
    const p = playerRef.current;
    if (!p?.mute) return;
    p.setVolume?.(volumeRef.current);
    if (mutedRef.current || blockedRef.current) p.mute();
    else p.unMute();
  }, []);

  /** Autoplay with sound was refused: keep the music rolling silently until the first gesture. */
  const fallBackToSilent = useCallback(() => {
    if (blockedRef.current || soundOkRef.current) return;
    blockedRef.current = true;
    setBlocked(true);
    lastLoadRef.current = Date.now();
    playerRef.current?.mute?.();
    playerRef.current?.playVideo?.();
  }, []);

  const unblock = useCallback(() => {
    if (!blockedRef.current) return;
    blockedRef.current = false;
    soundOkRef.current = true;
    setBlocked(false);
    applyMute();
    playerRef.current?.playVideo?.();
  }, [applyMute]);

  const playNext = useCallback(() => {
    const p = playerRef.current;
    if (!p || !readyRef.current) return;
    ensureQueue();
    let t: Track | undefined;
    while (queueRef.current.length && !t) t = poolRef.current.get(queueRef.current.shift()!);
    if (!t) return;
    curRef.current = t;
    setCurrent(t);
    setProgress({ t: 0, d: t.duration ?? 0 });
    setPlays((n) => n + 1);

    // First tune-in joins the song already in progress, like a real radio.
    let start = 0;
    if (firstRef.current && t.duration && t.duration > 150) start = Math.floor(Math.random() * t.duration * 0.3);
    firstRef.current = false;

    lastLoadRef.current = Date.now();
    retriedRef.current = null;
    heardRef.current = start;
    p.loadVideoById({ videoId: t.id, startSeconds: start });
    applyMute();
    sync();
  }, [applyMute, ensureQueue, sync]);
  playNextRef.current = playNext;

  /* ---------- boot ---------- */
  useEffect(() => {
    let dead = false;
    (async () => {
      let saved: ResolveResult[] = [];
      try {
        saved = JSON.parse(localStorage.getItem(STORE_KEY) || "[]");
      } catch {}
      try {
        const v = Number(localStorage.getItem(VOLUME_KEY) ?? 80);
        if (v > 0 && v <= 100) {
          volumeRef.current = v;
          setVolumeState(v);
        }
      } catch {}
      stationsRef.current = [...DEFAULTS, ...(Array.isArray(saved) ? addedOnly(saved) : [])];
      rebuildPool();
      sync();

      const YT = await loadYT();
      if (dead) return;
      playerRef.current = new YT.Player("jams-yt", {
        width: 200,
        height: 200,
        playerVars: {
          controls: 0,
          disablekb: 1,
          fs: 0,
          modestbranding: 1,
          playsinline: 1,
          rel: 0,
          iv_load_policy: 3,
          origin: window.location.origin,
        },
        events: {
          onReady: () => {
            readyRef.current = true;
            setReady(true);
          },
          onStateChange: (e: any) => {
            if (e.data === 0) playNextRef.current(); // ENDED -> next on the dial
            if (e.data === 1) {
              failsRef.current = 0;
              if (!blockedRef.current && !mutedRef.current) soundOkRef.current = true;
              applyMute();
            }
          },
          onAutoplayBlocked: () => fallBackToSilent(),
          // unavailable / embedding blocked -> move on, backing off if many fail in a row
          onError: (e: any) => {
            // Code 5 is a player hiccup, not a dead video: pick the same song up where it was.
            const song = curRef.current?.id;
            if (e.data === 5 && song && retriedRef.current !== song) {
              retriedRef.current = song;
              lastLoadRef.current = Date.now();
              playerRef.current.loadVideoById({ videoId: song, startSeconds: heardRef.current });
              applyMute();
              return;
            }
            const wait = Math.min(300 * 2 ** failsRef.current++, 15000);
            const failed = curRef.current?.id;
            setTimeout(() => curRef.current?.id === failed && playNextRef.current(), wait);
          },
        },
      });
    })();
    return () => {
      dead = true;
    };
  }, [rebuildPool, sync, applyMute, fallBackToSilent]);

  // progress + watchdog
  useEffect(() => {
    let seenT = -1;
    let movedAt = Date.now();
    const id = setInterval(() => {
      const p = playerRef.current;
      if (!p?.getPlayerState || !startedRef.current) return;
      const st = p.getPlayerState();
      // Not every browser reports a refused autoplay, so also notice when nothing ever starts.
      if (!soundOkRef.current && !blockedRef.current && st !== 1 && st !== 3 && Date.now() - lastLoadRef.current > 3500)
        return fallBackToSilent();
      if (st === 1 || st === 2 || st === 3) {
        const d = p.getDuration?.() || curRef.current?.duration || 0;
        const t = p.getCurrentTime?.() || 0;
        setProgress({ t, d });
        if (st === 1) heardRef.current = t;
        if (t !== seenT || st !== 3) {
          seenT = t;
          movedAt = Date.now();
        } else if (Date.now() - movedAt > 12000) {
          // stream stalled: a radio doesn't leave dead air
          movedAt = Date.now();
          return playNextRef.current();
        }
        // Radios don't pause: if anything pauses us (e.g. a stray gesture), resume.
        if (st === 2) p.playVideo?.();
      } else if ((st === -1 || st === 5) && Date.now() - lastLoadRef.current > 10000) {
        playNextRef.current();
      }
    }, 250);
    return () => clearInterval(id);
  }, [fallBackToSilent]);

  /* ---------- public actions ---------- */
  // The player only refreshes its clock a few times a second; glide between readings.
  const clockRef = useRef({ t: 0, at: 0 });
  const getTime = useCallback(() => {
    const p = playerRef.current;
    const c = clockRef.current;
    const t = p?.getCurrentTime?.() ?? 0;
    const now = performance.now();
    if (t !== c.t) {
      c.t = t;
      c.at = now;
    }
    return p?.getPlayerState?.() === 1 ? t + Math.min(0.5, (now - c.at) / 1000) : t;
  }, []);

  const tuneIn = useCallback(() => {
    if (!readyRef.current || startedRef.current) return;
    startedRef.current = true;
    setStarted(true);
    playNext();
  }, [playNext]);

  const toggleMute = useCallback(() => {
    if (blockedRef.current) {
      // silent only because the browser insisted: this press means "sound on"
      mutedRef.current = false;
      setMuted(false);
      return unblock();
    }
    mutedRef.current = !mutedRef.current;
    if (!mutedRef.current && volumeRef.current === 0) {
      volumeRef.current = 50;
      setVolumeState(50);
    }
    setMuted(mutedRef.current);
    applyMute();
  }, [applyMute, unblock]);

  const setVolume = useCallback(
    (v: number) => {
      volumeRef.current = v;
      setVolumeState(v);
      mutedRef.current = v === 0;
      setMuted(v === 0);
      if (blockedRef.current) unblock();
      else applyMute();
      try {
        localStorage.setItem(VOLUME_KEY, String(v));
      } catch {}
    },
    [applyMute, unblock]
  );

  // First gesture anywhere turns the sound on, if the browser had refused it.
  useEffect(() => {
    if (!blocked) return;
    const onGesture = (e: Event) => {
      if ((e.target as HTMLElement)?.closest?.("[data-mute]")) return; // the button handles itself
      if (e instanceof KeyboardEvent && ["m", "escape"].includes(e.key.toLowerCase())) return;
      unblock();
    };
    window.addEventListener("pointerup", onGesture);
    window.addEventListener("keydown", onGesture);
    return () => {
      window.removeEventListener("pointerup", onGesture);
      window.removeEventListener("keydown", onGesture);
    };
  }, [blocked, unblock]);

  const addLink = useCallback(
    async (input: string) => {
      const q = input.trim();
      if (!q) return false;
      setAdding(true);
      setNotice(null);
      try {
        const r = await fetch("/api/resolve?q=" + encodeURIComponent(q));
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || "Couldn't tune that in.");
        const res = j as ResolveResult;
        const dupe = stationsRef.current.find((s) => s.source.id === res.source.id);
        if (dupe) {
          setNotice({ kind: "err", text: `“${res.source.title}” is already in the queue.` });
          return false;
        }
        stationsRef.current = [...stationsRef.current, res];
        rebuildPool();
        // Request line: first new track jumps to "up next", the rest scatter through the queue.
        const fresh = shuffle(res.tracks.map((t) => t.id));
        const q2 = (queueRef.current = queueRef.current.filter((id) => !fresh.includes(id)));
        q2.unshift(fresh[0]);
        fresh.slice(1).forEach((id) => q2.splice(1 + Math.floor(Math.random() * q2.length), 0, id));
        persist();
        sync();
        setNotice({
          kind: "ok",
          text: `Added “${res.source.title}” · ${res.tracks.length} ${res.tracks.length === 1 ? "track" : "tracks"}.`,
        });
        return true;
      } catch (e: any) {
        setNotice({ kind: "err", text: e?.message ?? "Couldn't tune that in." });
        return false;
      } finally {
        setAdding(false);
      }
    },
    [persist, rebuildPool, sync]
  );

  // keyboard: M toggles mute — and nothing else is bound, on purpose
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el?.tagName === "INPUT" && (el as HTMLInputElement).type !== "range") return;
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key.toLowerCase() === "m") toggleMute();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggleMute]);

  return {
    ready,
    started,
    muted,
    current,
    upcoming,
    volume,
    blocked,
    progress,
    plays,
    adding,
    notice,
    getTime,
    tuneIn,
    toggleMute,
    setVolume,
    addLink,
    clearNotice: () => setNotice(null),
  };
}
