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

// Lil Yachty — "Let's Start Here." (official album playlist on YouTube Music)
export const DEFAULT_PLAYLIST = "OLAK5uy_k1AolFP1kwiJrM7P2s59dArngg6bdaXi0";
