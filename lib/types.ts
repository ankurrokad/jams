export type Track = {
  id: string; // YouTube video id
  title: string;
  artist: string;
  duration?: number; // seconds (hint only; the player is the source of truth)
};

export type Source = {
  id: string; // playlist id or video id
  kind: "playlist" | "track";
  title: string;
  count: number;
};

export type ResolveResult = { source: Source; tracks: Track[] };
