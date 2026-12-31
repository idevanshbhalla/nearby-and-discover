// Build an element. Text is always set as text, never as HTML, so outside content cannot inject code.
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === null || value === undefined) continue;
    if (key in node) node[key] = value; else node.setAttribute(key, value);
  }
  node.append(...children.filter(child => child !== null && child !== undefined && child !== ""));
  return node;
}

// External link, only for real web addresses.
export function link(text, url) {
  if (url && !/^[a-z]+:/i.test(url)) url = "https://" + url;
  if (!/^https?:\/\//i.test(url || "")) return null;
  return el("a", { href: url, target: "_blank", rel: "noopener" }, text);
}

// Call our own API. Every failure becomes an Error with a message fit to show.
export async function api(path, params, signal) {
  let response;
  try {
    response = await fetch(`${path}?${new URLSearchParams(params)}`, { signal });
  } catch (error) {
    if (error.name === "AbortError") throw error;
    throw new Error("We could not reach the server. Check your connection and try again.");
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(typeof data.message === "string" ? data.message : "Something went wrong. Please try again.");
  return data;
}

const ICONS = {
  "YouTube": '<rect x="3" y="5" width="18" height="14" rx="4"/><path d="m10.5 9 4.5 3-4.5 3z"/>',
  "PeerTube": '<path d="M5 4v8l6-4zM5 12v8l6-4zM12 8v8l7-4z"/>',
  "Mastodon": '<path d="M4 5h16v11h-8l-5 4v-4H4zM8 9h8M8 12h5"/>',
  "DEV": '<path d="M6 3h9l4 4v14H6zM9 11h7M9 14h7M9 17h4"/>',
  "Hacker News": '<path d="M12 5 4 14h5v5h6v-5h5z"/>',
  play: '<path d="M6 4v16l14-8z"/>',
  open: '<path d="M7 17 17 7M9 7h8v8"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m16 16 5 5"/>',
  refresh: '<path d="M20 11a8 8 0 1 0-2 6M20 5v6h-6"/>',
};

// Line icons. The shapes are our own constants, so innerHTML is safe here and only here.
export function icon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("class", "icon");
  svg.setAttribute("aria-hidden", "true");
  svg.innerHTML = ICONS[name];
  return svg;
}
export const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
