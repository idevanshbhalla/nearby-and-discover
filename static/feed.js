import { api, el, link } from "./shared.js";

const $ = id => document.getElementById(id);
let data = null;      // the last answer from the server
let only = "All";     // chosen platform
let running = null;   // the request in progress, cancelled when a newer one starts

async function load() {
  const topics = $("topics").value.trim();
  running?.abort();
  if (!topics) { data = null; draw(); return say("Enter at least one topic to start."); }
  running = new AbortController();
  say("Collecting posts…");
  $("feed").setAttribute("aria-busy", "true");
  try {
    data = await api("/api/feed", { topics, days: $("days").value }, running.signal);
    only = "All";
    history.replaceState(null, "", `?${new URLSearchParams({ topics })}`);
    draw();
  } catch (error) {
    if (error.name === "AbortError") return;
    data = null; draw(); say(error.message, true);
  }
  $("feed").removeAttribute("aria-busy");
}

function say(text, isProblem = false) {
  $("status").replaceChildren(el("p", { className: isProblem ? "note" : "soft" }, text));
}

function draw() {
  $("tags").replaceChildren(); $("sources").replaceChildren(); $("feed").replaceChildren();
  if (!data) return;

  // Topic chips: click one to remove it, which refreshes the feed.
  $("tags").append(...data.topics.map(topic => el("button", {
    type: "button", title: `Remove ${topic}`, "aria-label": `Remove ${topic}`,
    onclick: () => { $("topics").value = data.topics.filter(t => t !== topic).join(", "); load(); },
  }, `#${topic} ×`)));

  const live = data.sources.filter(s => s.count);
  const chip = (name, count) => el("button", {
    type: "button", "aria-pressed": String(only === name), onclick: () => { only = name; draw(); },
  }, `${name} ${count}`);
  $("sources").append(chip("All", data.posts.length), ...live.map(s => chip(s.platform, s.count)));

  const lines = [el("p", { className: "soft" }, `${data.posts.length} posts. Updated ${new Date(data.fetched).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}.`)];
  const trouble = data.sources.filter(s => s.state === "failed" || s.state === "partial");
  if (trouble.length) lines.push(el("p", { className: "note" }, trouble.map(s => `${s.platform}: ${s.message}`).join(". ") + "."));
  const off = data.sources.filter(s => s.state === "off");
  if (off.length) lines.push(el("p", { className: "soft" }, off.map(s => `${s.platform} is off: ${s.message}`).join(". ") + "."));
  $("status").replaceChildren(...lines);

  let posts = data.posts.filter(p => only === "All" || p.platform === only);
  if ($("order").value === "new") posts = posts.toSorted((a, b) => new Date(b.published) - new Date(a.published));
  $("feed").append(...posts.map(postCard));
  if (!posts.length) $("feed").append(el("p", { className: "empty" }, "No recent posts for this topic. Try a broader word or a longer time range."));
}

function ago(iso) {
  const minutes = Math.max(1, Math.round((Date.now() - new Date(iso)) / 60000));
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 1440) return `${Math.round(minutes / 60)} h ago`;
  const days = Math.round(minutes / 1440);
  return days === 1 ? "1 day ago" : `${days} days ago`;
}

function postCard(p) {
  return el("article", { className: "card post" },
    media(p),
    el("div", { className: "body" },
      el("div", { className: "who" },
        p.avatar ? picture(p.avatar) : null,
        el("div", {}, el("b", {}, p.creator), el("time", { className: "soft", dateTime: p.published, title: new Date(p.published).toLocaleString() }, `${p.kind} · ${ago(p.published)}`)),
        el("span", { className: "badge" }, p.platform)),
      p.title ? el("h2", {}, p.title) : null,
      p.text ? el("p", { className: p.title ? "soft" : "" }, p.text) : null,
      el("div", { className: "links" }, link("View original", p.url))));
}

// A broken image removes itself instead of showing an empty box.
function picture(src, wrapper) {
  const img = el("img", { src, alt: "", loading: "lazy" });
  img.onerror = () => (wrapper || img).remove();
  return img;
}

function media(p) {
  if (!p.image) return null;
  if (!p.embed) { const box = el("div", { className: "media" }); box.append(picture(p.image, box)); return box; }
  // The platform's own player loads only when asked for: faster, and no tracking until then.
  const box = el("button", { type: "button", className: "media", "aria-label": `Play ${p.title}` },
    el("img", { src: p.image, alt: "", loading: "lazy" }), el("span", { className: "play" }, "▶"));
  box.onclick = () => box.replaceWith(el("div", { className: "media" },
    el("iframe", { src: p.embed + (p.embed.includes("?") ? "&" : "?") + "autoplay=1", allow: "autoplay; fullscreen; picture-in-picture", title: p.title, referrerPolicy: "strict-origin-when-cross-origin" })));
  return box;
}

$("form").onsubmit = event => { event.preventDefault(); load(); };
$("refresh").onclick = load;
$("days").onchange = load;
$("order").onchange = draw;
$("topics").value = new URLSearchParams(location.search).get("topics") ?? "latest AI updates";
load();
