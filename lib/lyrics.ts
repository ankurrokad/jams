export type LyricLine = { t: number; end: number; text: string };

/** LRC ("[01:23.45] words") -> timed lines, with blank stamps closing the line before them. */
export function parseLrc(lrc: string): LyricLine[] {
  const rows: { t: number; text: string }[] = [];
  for (const raw of lrc.split(/\r?\n/)) {
    const stamps = [...raw.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)];
    if (!stamps.length) continue;
    const text = raw.replace(/\[[^\]]*\]|<[^>]*>/g, "").replace(/[♪♫]/g, "").trim();
    for (const s of stamps) rows.push({ t: Number(s[1]) * 60 + Number(s[2]), text });
  }
  rows.sort((a, b) => a.t - b.t);
  return rows
    .map((r, i) => {
      const next = rows[i + 1]?.t ?? r.t + 8;
      // don't leave a phrase hanging through a long instrumental break
      const sung = r.text.split(/\s+/).length * 0.6 + 3;
      return { t: r.t, end: Math.min(next, r.t + sung), text: r.text };
    })
    .filter((r) => r.text && r.end > r.t);
}
