# Nearby and Discover

Two small prototypes on live public data.

- **Nearby** (`/nearby`): say what you need in plain words and see real businesses around a place.
- **Discover** (`/feed`): follow one or more topics across several platforms in one feed.

## Run it

Needs Python 3.10 or newer. No API keys are required.

```
pip install -r requirements.txt uvicorn
uvicorn app:app --port 8000
```

Open http://localhost:8000.

**Optional YouTube results:** create a free YouTube Data API v3 key in Google Cloud and set it as the environment variable `YOUTUBE_API_KEY` before starting. Without it, videos come from PeerTube.

**Tests** (offline, including forced outages): `pip install pytest`, then `python -m pytest`

## Try these

| Nearby | Discover |
|---|---|
| `pharmacies near me` after setting a location | `latest AI updates` |
| `dentist in Adelaide within 2 km` | `AI, robotics`, then remove one topic |
| `I have a toothache` | `cricket`, then choose one platform |

## How it is organised

| File | What it does |
|---|---|
| `app.py` | Pages and three JSON endpoints |
| `nearby.py` | Understands the sentence, finds the place, finds businesses |
| `feed.py` | One function per platform, then clean, limit and mix |
| `common.py` | One HTTP helper and one small cache |
| `static/` | Front page, then one folder per app: plain HTML, CSS and JavaScript, no build step |

## Data sources

| Source | Used for | Limits respected |
|---|---|---|
| Nominatim | Place name to coordinates | One request a second per running server, no search-as-you-type, cached for a day |
| Overpass (dresel.systems, private.coffee) | Businesses by category | Servers whose terms allow app use, cached 15 minutes, paused after a failure |
| Photon | Name search, and backup for both of the above | Light use |
| YouTube Data API (optional) | Videos | 100 searches a day by default, cached for an hour |
| PeerTube via Sepia Search, Mastodon, DEV, Hacker News | Videos, posts, images, articles | Public APIs, excerpts only, always linked to the original, cached 10 minutes |

Map data © OpenStreetMap contributors, available under the [ODbL](https://www.openstreetmap.org/copyright).

Each app also has its own repository: [nearby-marketplace](https://github.com/idevanshbhalla/nearby-marketplace) and [discover-feed](https://github.com/idevanshbhalla/discover-feed).

Fonts: Onest and Schibsted Grotesk, SIL Open Font License 1.1.
