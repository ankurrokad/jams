# jams

A shuffled radio built with Next.js. It starts by itself and shows time-synced lyrics floating in front of the record. Open the queue to paste any YouTube or YouTube Music playlist, album or song link.

## Run it

```bash
npm install
npm run dev
```

Then open http://localhost:3000. No API keys are needed.

## Deploy

Set `NEXT_PUBLIC_SITE_URL` to the public address (for example `https://example.com`) before building. Link previews, the canonical tag and the sitemap use it. On Vercel it defaults to the production domain.

## How it works

- **Audio** plays through the official YouTube iframe player.
- **Links** are resolved by `app/api/resolve`, which reads YouTube's public pages. A change on YouTube's side can break it.
- **Lyrics** come from [LRCLIB](https://lrclib.net). They are timed per line; word timing within a line is estimated.
- **Default queue** is Lil Yachty's *Let's Start Here.* in `lib/default-station.json`.
- Browsers may refuse to autoplay sound. When that happens the music starts muted and the first click or key press turns the sound on.
- The queue and volume are saved per browser, not shared between listeners.
