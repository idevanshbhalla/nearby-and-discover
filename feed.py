"""Prototype 2: one feed on a topic, from several platforms.

  text -> topics() -> search terms
  each platform has one function that returns posts in the same shape
  build() runs them together, drops old and repeated posts, and mixes the rest

If a platform fails, the others still show and the page says which one failed.
"""
import asyncio
import html
import os
import re
from datetime import datetime, timedelta, timezone

from common import Cache, SourceError, fetch_json

MAX_TOPICS = 4
FILLER = set("latest recent new news newest update updates trending today this week month about on the in of posts videos".split())
cache = Cache(seconds=10 * 60)
youtube_cache = Cache(seconds=60 * 60)  # YouTube's free search allowance is small, so keep answers longer


def topics(text):
    """'latest AI updates, #robotics' -> ['ai', 'robotics']"""
    found = []
    for part in re.split(r"[,\n]|\s(?=#)", text.lower()):
        words = re.findall(r"[\w+.'-]+", part)
        useful = [w for w in words if w not in FILLER] or words
        term = " ".join(useful).strip(".-'")
        if term and term not in found:
            found.append(term)
    return found[:MAX_TOPICS]


def as_tag(term):
    return re.sub(r"[\W_]", "", term)


def mentions(term, text):
    return all(re.search(rf"(?<!\w){re.escape(word)}(?!\w)", text, re.I) for word in term.split())


def plain(text, limit=280):
    """Strip HTML and shorten. We show an excerpt and link to the original."""
    text = re.sub(r"<(br|/p)[^>]*>", " ", text or "")
    text = " ".join(html.unescape(re.sub(r"<[^>]+>", "", text)).split())
    return text if len(text) <= limit else text[:limit].rsplit(" ", 1)[0] + "…"


def post(platform, kind, url, creator, published, title="", text="", image=None, embed=None, avatar=None, topic=""):
    return {"platform": platform, "kind": kind, "url": url, "creator": creator, "published": published,
            "title": title, "text": text, "image": image, "embed": embed, "avatar": avatar, "topic": topic}


# ---------- one function per platform ----------

async def youtube(terms, since):
    data = await fetch_json("https://www.googleapis.com/youtube/v3/search", name="YouTube", params={
        "key": os.environ["YOUTUBE_API_KEY"], "part": "snippet", "type": "video", "maxResults": 25,
        "q": "|".join(terms),  # "|" means OR, so several topics cost one search
        "order": "relevance", "publishedAfter": since.strftime("%Y-%m-%dT%H:%M:%SZ"), "safeSearch": "strict"})
    posts = []
    for row in data["items"]:
        s, video = row["snippet"], row["id"]["videoId"]
        posts.append(post("YouTube", "video", f"https://www.youtube.com/watch?v={video}", s["channelTitle"],
                          s["publishedAt"], html.unescape(s["title"]), plain(s["description"]),
                          s["thumbnails"]["high"]["url"], f"https://www.youtube-nocookie.com/embed/{video}"))
    return posts


async def peertube(term, since):
    data = await fetch_json("https://sepiasearch.org/api/v1/search/videos", name="PeerTube", params={
        "search": term, "sort": "-publishedAt", "startDate": since.isoformat(), "count": 50, "nsfw": "false", "languageOneOf": "en"})
    # Its search is fuzzy ("AI" also finds "airline"), so keep only titles or tags with the whole words.
    rows = [v for v in data["data"] if mentions(term, " ".join([v["name"], *(v.get("tags") or [])]))
            and v["language"]["id"] in ("en", None)]
    return [post("PeerTube", "video", v["url"], v["channel"]["displayName"] or v["account"]["displayName"],
                 v["publishedAt"], v["name"], plain(v.get("description")), v.get("thumbnailUrl"),
                 v.get("embedUrl"), topic=term)
            for v in rows]


async def mastodon(term, since):
    # Without an account Mastodon allows hashtag timelines, not full-text search.
    rows = await fetch_json(f"https://mastodon.social/api/v1/timelines/tag/{as_tag(term)}",
                            name="Mastodon", params={"limit": 40})
    posts = []
    for r in rows:
        if r["sensitive"] or r["language"] not in ("en", None):
            continue
        image = next((m["preview_url"] for m in r["media_attachments"] if m["type"] == "image"), None)
        posts.append(post("Mastodon", "image" if image else "post", r["url"] or r["uri"],
                          r["account"]["display_name"] or r["account"]["acct"], r["created_at"],
                          text=plain(r["content"]), image=image, avatar=r["account"]["avatar_static"], topic=term))
    return posts


async def dev(term, since):
    rows = await fetch_json("https://dev.to/api/articles/latest", name="DEV",
                            params={"tag": as_tag(term), "per_page": 20})
    return [post("DEV", "article", r["url"], r["user"]["name"], r["published_at"], r["title"],
                 plain(r["description"]), r["cover_image"], avatar=r["user"]["profile_image_90"], topic=term)
            for r in rows]


async def hackernews(term, since):
    data = await fetch_json("https://hn.algolia.com/api/v1/search_by_date", name="Hacker News", params={
        "query": term, "tags": "story", "hitsPerPage": 20, "restrictSearchableAttributes": "title", "typoTolerance": "false",
        "numericFilters": f"created_at_i>{int(since.timestamp())}"})
    return [post("Hacker News", "post", f"https://news.ycombinator.com/item?id={r['objectID']}", r["author"],
                 r["created_at"], r["title"], plain(r.get("story_text")), topic=term)
            for r in data["hits"]]


PER_TERM = {"PeerTube": peertube, "Mastodon": mastodon, "DEV": dev, "Hacker News": hackernews}


# ---------- putting it together ----------

async def _cached(store, key, call):
    """Return (posts, is_old). Falls back to an expired answer if the live call fails."""
    if (saved := store.get(key)) is not None:
        return saved, False
    try:
        posts = await call()
    except SourceError:
        if stale := store.get_stale(key):
            return stale[0], True
        raise
    except (KeyError, TypeError, AttributeError):
        raise SourceError("sent data in an unexpected format") from None
    store.set(key, posts)
    return posts, False


async def _collect(platform, terms, since, days):
    """All posts from one platform, plus a status line the page can show."""
    if platform == "YouTube":
        if not os.environ.get("YOUTUBE_API_KEY"):
            return [], {"platform": platform, "state": "off", "message": "needs a free API key"}
        calls = [_cached(youtube_cache, (tuple(sorted(terms)), days), lambda: youtube(terms, since))]
    else:
        source = PER_TERM[platform]
        calls = [_cached(cache, (platform, t, days), lambda t=t: source(t, since)) for t in terms]

    posts, errors, old = [], [], False
    for result in await asyncio.gather(*calls, return_exceptions=True):
        if isinstance(result, SourceError):
            errors.append(str(result))
        elif isinstance(result, BaseException):
            raise result
        else:
            posts += result[0]
            old = old or result[1]
    if errors and not posts:
        return [], {"platform": platform, "state": "failed", "message": errors[0]}
    message = "showing saved results" if old else ("some topics failed" if errors else "")
    return posts, {"platform": platform, "state": "partial" if message else "ok", "message": message}


def when(item):
    return datetime.fromisoformat(item["published"].replace("Z", "+00:00"))


def tidy(posts, since, now):
    """Newest first, inside the time window, no repeats, at most 3 posts per creator."""
    kept, seen, per_creator = [], set(), {}
    for p in sorted(posts, key=when, reverse=True):
        same = re.sub(r"\W", "", (p["title"] or p["text"]).lower())[:80] or p["url"]
        if not since <= when(p) <= now or p["url"] in seen or same in seen:
            continue
        if per_creator.get(p["creator"], 0) >= 3:
            continue
        per_creator[p["creator"]] = per_creator.get(p["creator"], 0) + 1
        seen |= {p["url"], same}
        kept.append(p)
    return kept


def mix(groups):
    """Take one post from each platform in turn, so a busy one cannot bury the rest."""
    groups, mixed = [list(g) for g in groups if g], []
    while groups:
        mixed += [g.pop(0) for g in groups]
        groups = [g for g in groups if g]
    return mixed


async def build(terms, days):
    now = datetime.now(timezone.utc)
    since = now - timedelta(days=days)
    names = ["YouTube", *PER_TERM]
    results = await asyncio.gather(*(_collect(n, terms, since, days) for n in names))
    groups, sources = [], []
    for posts, status in results:
        group = tidy(posts, since, now + timedelta(minutes=5))[:25]
        groups.append(group)
        sources.append({**status, "count": len(group)})
    return {"topics": terms, "days": days, "posts": mix(groups), "sources": sources, "fetched": now.isoformat()}
