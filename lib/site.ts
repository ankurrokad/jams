const PUBLIC_URL = "https://jams.ankur.work";

export const SITE = {
  name: "jams",
  title: "jams · a shuffled YouTube Music radio",
  description:
    "A shuffled radio with time-synced lyrics. It starts by itself; paste any YouTube or YouTube Music song, album or playlist link to queue it.",
  url: process.env.NEXT_PUBLIC_SITE_URL || PUBLIC_URL,
  shareUrl: PUBLIC_URL,
  repoUrl: "https://github.com/ankurrokad/jams",
  authorUrl: "https://ankur.work",
  themeColor: "#07060b",
};
