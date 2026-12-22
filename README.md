# jams

A shuffled radio built with Next.js. It starts by itself and shows time-synced lyrics floating in front of the record. Open the queue to paste any YouTube or YouTube Music playlist, album or song link.

## Run it

```bash
npm install
npm run dev
```

Then open http://localhost:3000. No API keys are needed.

## Deploy

The site lives at https://jams.ankur.work. Link previews, the canonical tag and the sitemap point there; set `NEXT_PUBLIC_SITE_URL` before building to use another address.

## How it works

- **Audio** plays through the official YouTube iframe player.
- **Links** are resolved by `app/api/resolve`, which reads YouTube's public pages. A change on YouTube's side can break it.
- **Lyrics** come from [LRCLIB](https://lrclib.net). They are timed per line; word timing within a line is estimated.
- **Default queue** is the albums in `lib/default-stations.json`, shuffled together.
- Browsers may refuse to autoplay sound. When that happens the music starts muted and the first click or key press turns the sound on.
- The queue and volume are saved per browser, not shared between listeners.
