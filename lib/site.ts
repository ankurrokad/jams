const vercelHost = process.env.VERCEL_PROJECT_PRODUCTION_URL;

export const SITE = {
  name: "jams",
  title: "jams · a shuffled YouTube Music radio",
  description:
    "A shuffled radio with time-synced lyrics. It starts by itself; paste any YouTube or YouTube Music song, album or playlist link to queue it.",
  // Set NEXT_PUBLIC_SITE_URL to the public address. Vercel deployments work without it.
  url: process.env.NEXT_PUBLIC_SITE_URL || (vercelHost ? `https://${vercelHost}` : "http://localhost:3000"),
  themeColor: "#07060b",
};
