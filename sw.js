// Keeps the files of the game on the device, so it opens without a network (client/install.ts). The page itself always comes from the
// server when there is one: an update is never missed. A file has its version in its address, so what is kept is always right.
const KEPT = "files", PAGE = "./", SLOW = 4000; // ms: then the kept page has to do

const versioned = (url) => url.origin === location.origin && (/\/assets\/.*-[\w-]{8}\.\w+$/.test(url.pathname) || (url.pathname.includes("/assets/") && url.searchParams.has("v")));
/** The same file in every version. */
const nameOf = (address) => new URL(address).pathname.replace(/-[\w-]{8}(\.\w+)$/, "$1");

async function fresh(request) {
  const files = await caches.open(KEPT), kept = await files.match(PAGE);
  const now = fetch(request).then((answer) => { if (answer.ok) void files.put(PAGE, answer.clone()); return answer; });
  if (!kept) return now;
  return Promise.race([now.catch(() => kept), new Promise((done) => setTimeout(done, SLOW, kept))]).then((a) => (a.bodyUsed ? files.match(PAGE) : a));
}

async function once(request) {
  const files = await caches.open(KEPT), kept = await files.match(request.url);
  if (kept) return kept;
  const answer = await fetch(request);
  if (answer.status === 200) void files.put(request.url, answer.clone()).catch(() => {}); // the disk may be full
  return answer;
}

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  if (e.request.mode === "navigate") e.respondWith(fresh(e.request));
  else if (versioned(url)) e.respondWith(once(e.request));
  else if (url.pathname.includes("/assets/")) e.respondWith(fetch(e.request).catch(async () => (await (await caches.open(KEPT)).match(e.request.url, { ignoreSearch: true })) ?? Response.error()));
});
/** The page says what belongs to the game as it is now. all: bring the rest too; what is from another version goes. */
self.addEventListener("message", (e) => {
  const { files: list, all } = e.data;
  e.waitUntil((async () => {
    const files = await caches.open(KEPT), now = new Set(list.map((f) => new URL(f, registration.scope).href)), names = new Map([...now].map((f) => [nameOf(f), f]));
    for (const { url } of await files.keys()) if (names.has(nameOf(url)) && !now.has(url)) await files.delete(url);
    if (!(await files.match(PAGE))) await files.add(PAGE).catch(() => {}); // the first visit was before this script
    if (all) for (const f of now) if (!(await files.match(f))) await files.add(f).catch(() => {});
    e.source?.postMessage({ kept: all });
  })());
});
