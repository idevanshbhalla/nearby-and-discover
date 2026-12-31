import { api, calm, el, icon, link } from "./shared.js";

const $ = id => document.getElementById(id);
const PLATFORMS = ["YouTube", "PeerTube", "Mastodon", "DEV", "Hacker News"];
let data = null;      // the last answer from the server
let only = "All";     // chosen platform
let running = null;   // the request in progress, cancelled when a newer one starts

$("form").prepend(icon("search"));
$("refresh").prepend(icon("refresh"));

async function load() {
  const topics = $("topics").value.trim();
  running?.abort();
  if (!topics) { data = null; busy(false); draw(); return say("Enter at least one topic to start."); }
  const mine = running = new AbortController();
  say("Collecting posts…");
  busy(true);
  try {
    data = await api("/api/feed", { topics, days: $("days").value }, mine.signal);
    only = "All";
    history.replaceState(null, "", `?${new URLSearchParams({ topics })}`);
    busy(false);
    draw(true);
  } catch (error) {
    if (error.name === "AbortError") return;  // a newer request replaced this one
    data = null; busy(false); draw(); say(error.message, true);
  }
}

// While waiting, the streams flow and the feed shows placeholders.
function busy(on) {
  $("streams").classList.toggle("loading", on);
  $("feed").setAttribute("aria-busy", String(on));
  if (on) {
    only = "All";
    drawStreams();
    $("all").textContent = "Collecting…";
    for (const path of $("flow").children) path.dataset.state = "ok";
    $("feed").replaceChildren(el("div", { className: "ghost" }), el("div", { className: "ghost" }));
  }
}

function say(text, isProblem = false) {
  $("status").replaceChildren(el("p", { className: isProblem ? "note" : "soft" }, text));
}

// Changing what is shown, without a new request: cross-fade where the browser supports it.
function change(update) {
  if (document.startViewTransition && !calm()) document.startViewTransition(update); else update();
}

function draw(fresh = false) {
  drawStreams();
  $("tags").replaceChildren(); $("feed").replaceChildren();
  if (!data) return;

  // Topic chips: click one to remove it, which refreshes the feed.
  $("tags").append(...data.topics.map(topic => el("button", {
    type: "button", title: `Remove ${topic}`, ariaLabel: `Remove ${topic}`,
    onclick: () => { $("topics").value = data.topics.filter(t => t !== topic).join(", "); load(); },
  }, `#${topic}`, icon("close"))));

  const lines = [el("p", { className: "soft" }, `${data.posts.length} posts. Updated ${new Date(data.fetched).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}.`)];
  const trouble = data.sources.filter(s => s.state === "failed" || s.state === "partial");
  if (trouble.length) lines.push(el("p", { className: "note" }, trouble.map(s => `${s.platform}: ${s.message}`).join(". ") + "."));
  const off = data.sources.filter(s => s.state === "off");
  if (off.length) lines.push(el("p", { className: "soft" }, off.map(s => `${s.platform} is off: ${s.message}`).join(". ") + "."));
  $("status").replaceChildren(...lines);

  let posts = data.posts.filter(p => only === "All" || p.platform === only);
  if ($("order").value === "new") posts = [...posts].sort((a, b) => new Date(b.published) - new Date(a.published));
  $("feed").append(...posts.map(postCard));
  if (fresh) [...$("feed").children].slice(0, 4).forEach((card, i) => { card.classList.add("fresh"); card.style.setProperty("--wait", `${i * 80}ms`); });
  if (!posts.length) $("feed").append(el("p", { className: "empty" }, "No recent posts for this topic. Try a broader word or a longer time range."));
}

// Each platform is a stream into the feed. A thicker line means more posts; a dotted one means none.
function drawStreams() {
  const pick = name => () => { only = only === name ? "All" : name; change(() => draw()); };
  const states = PLATFORMS.map(name => data?.sources.find(s => s.platform === name) || { platform: name, state: "ok", count: null });
  $("streams").classList.toggle("one", only !== "All");
  $("sources").replaceChildren(...states.map(({ platform, state, count }) => {
    const button = el("button", { type: "button", disabled: !count, onclick: pick(platform) },
      el("span", { className: "dot" }, icon(platform)), platform,
      el("small", {}, state === "off" ? "off" : state === "failed" ? "failed" : count === null ? "" : `${count}`));
    button.dataset.p = platform; button.dataset.state = state;
    button.setAttribute("aria-pressed", String(only === platform));
    return button;
  }));
  states.forEach(({ platform, state, count }, i) => {
    const path = $("flow").children[i];
    path.dataset.state = state === "off" || state === "failed" ? state : count === 0 ? "empty" : "ok";
    path.style.setProperty("--w", `${count ? 2 + count / 4 : 2}px`);
    path.classList.toggle("on", only === platform);
  });
  $("all").textContent = data ? `All ${data.posts.length} posts` : "One feed";
  $("all").setAttribute("aria-pressed", String(only === "All"));
}
PLATFORMS.forEach((name, i) => {
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  const x = 10 + i * 20;
  path.setAttribute("d", `M${x} 0C${x} 60 50 40 50 100`);
  path.dataset.p = name;
  $("flow").append(path);
});

function ago(iso) {
  const minutes = Math.max(1, Math.round((Date.now() - new Date(iso)) / 60000));
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 1440) return `${Math.round(minutes / 60)} h ago`;
  const days = Math.round(minutes / 1440);
  return days === 1 ? "1 day ago" : `${days} days ago`;
}

function postCard(p) {
  const badge = el("span", { className: "badge" }, icon(p.platform), p.platform);
  const go = link("View original", p.url);
  go?.classList.add("go");
  go?.append(icon("open"));
  const card = el("article", { className: p.image || p.title ? "post" : "post words" },
    media(p),
    el("div", { className: "body" },
      el("div", { className: "who" },
        face(p),
        el("div", {}, el("b", {}, p.creator), el("time", { className: "soft", dateTime: p.published, title: new Date(p.published).toLocaleString() }, `${p.kind} · ${ago(p.published)}`)),
        badge),
      p.title ? el("h2", {}, p.title) : null,
      p.text ? el("p", { className: p.title ? "soft" : "main" }, p.text) : null,
      go));
  card.dataset.p = p.platform;
  return card;
}

// The creator's picture, or their initial if there is none or it does not load.
function face(p) {
  const initial = el("span", { className: "face", ariaHidden: "true" }, (p.creator.match(/[\p{L}\p{N}]/u)?.[0] || "?").toUpperCase());
  if (!p.avatar) return initial;
  const img = el("img", { src: p.avatar, alt: "", loading: "lazy" });
  img.onerror = () => img.replaceWith(initial);
  return img;
}

// Images fade in over a tint of the platform's colour. A broken one removes its box.
function picture(src, onBroken) {
  const img = el("img", { className: "wait", alt: "", loading: "lazy" });
  img.onload = () => img.classList.remove("wait");
  img.onerror = onBroken;
  img.src = src;
  return img;
}

function media(p) {
  if (!p.image) return null;
  if (!p.embed) { const box = el("div", { className: "media" }); box.append(picture(p.image, () => box.remove())); return box; }
  // The platform's own player loads only when asked for: faster, and no tracking until then.
  const box = el("button", { type: "button", className: "media", ariaLabel: `Play ${p.title}` });
  const img = picture(p.image, () => img.remove());
  box.append(img, el("span", { className: "play" }, icon("play")));
  box.onclick = () => box.replaceWith(el("div", { className: "media" },
    el("iframe", { src: p.embed + (p.embed.includes("?") ? "&" : "?") + "autoplay=1", allow: "autoplay; fullscreen; picture-in-picture", title: p.title, referrerPolicy: "strict-origin-when-cross-origin" })));
  return box;
}

$("form").onsubmit = event => { event.preventDefault(); load(); };
$("refresh").onclick = load;
$("days").onchange = load;
$("order").onchange = () => change(() => draw());
$("all").onclick = () => { if (data) { only = "All"; change(() => draw()); } };
$("topics").value = new URLSearchParams(location.search).get("topics") ?? "latest AI updates";
load();
