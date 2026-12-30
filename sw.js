const CACHE = 'rk-v263';

const STATIC = [
  './',
  './index.html',
  './explore.html',
  './onboarding.html',
  './learn.html',
  './play.html',
  './review.html',
  './profile.html',
  './learning-core.html',
  './map.html',
  './boss.html',
  './quick60.html',
  './memory.html',
  './basics.html',
  './exercises.html',
  './lessons.html',
  './lesson-neural.html',
  './glossary.html',
  './builder.html',
  './flashcards.html',
  './slot-machine.html',
  './hangul.html',
  './hanja-book.html',
  './caiet.html',
  './stories.html',
  './reading.html',
  './conversation.html',
  './kaito.html',
  './composition.html',
  './topik-test.html',
  './mistakes.html',
  './today.html',
  './word-context.html',
  './sentence-formation.html',
  './writing.html',
  './listening.html',
  './journal.html',
  './theme-anime.css',
  './rk-buttons.css',
  './rk-motion.css',
  './theme-cyber-seoul.css',
  './builder.css',
  './exercises.css',
  './flashcards.css',
  './glossary.css',
  './hangul.css',
  './hanja-book.css',
  './hanja-studio.css',
  './caiet.css',
  './lessons.css',
  './stories.css',
  './writing.css',
  './pronunciation.css',
  './listening.css',
  './journal.css',
  './flag.svg',
  './manifest.json',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
  './favicon.ico',
  './js/builder.js',
  './js/exercises.js',
  './js/flashcards.js',
  './js/glossary.js',
  './js/hangul.js',
  './js/caiet.js',
  './js/stroke-order.js',
  './js/hanja-book.js',
  './js/hanja-studio.js',
  './js/stories.js',
  './js/writing.js',
  './js/pronunciation.js',
  './js/listening.js',
  './js/journal.js',
  './js/core/utils.js',
  './js/core/intonation.js',
  './js/core/romanize.js',
  './js/core/audio.js',
  './sound-test.html',
  './js/core/backup.js',
  './js/core/conjugation.js',
  './js/core/verb-conjugator.js',
  './js/core/ro-conjugator.js',
  './js/core/sentence-generator.js',
  './js/core/dark-mode.js',
  './js/core/seoul-bg.js',
  './js/core/visual-theme.js',
  './js/core/gamification.js',
  './js/core/grammar-color.js',
  './js/core/lang-picker.js',
  './js/core/bottom-nav.js',
  './js/core/notifications.js',
  './js/core/register-sw.js',
  './js/core/page-help.js',
  './js/core/page-tabs.js',
  './js/core/storage.js',
  './js/core/srs.js',
  './js/core/level-progress.js',
  './js/core/level-picker.js',
  './js/core/streak.js',
  './data/exercises.json',
  './data/lessons.json',
  './data/stories.json',
  './data/vocab-korean.json',
  './data/reading-texts.json',
  './data/word-clusters.json',
  './data/context-words.json',
  './data/extra-generated-sentences.json',
  './data/hanja.json',
  './data/hanja-studio.json',
  './data/extra-hanja.js',
  './data/verified-breakdowns.js',
  './data/builder-vocab.json',
  './data/composition-prompts.json',
  './data/listening.json',
  './data/numbers.json',
  './data/journal-prompts.json',
  './data/honorifics.json',
  './data/basic-sentences.json',
  './data/kaito-lessons.json'
];

/* ── Install: cache each file individually so one slow/missing file
   can't abort the whole installation (addAll is atomic and would
   leave the user with zero cache on a flaky mobile connection). ──
   Also record whether a previous SW version was already active, so
   activate can tell a real update apart from a brand-new install. */
let hadPreviousVersion = false;
self.addEventListener('install', event => {
  hadPreviousVersion = !!self.registration.active;
  event.waitUntil(
    caches.open(CACHE).then(cache =>
      Promise.allSettled(
        STATIC.map(url =>
          // cache:'reload' bypasses the browser HTTP cache (GitHub Pages sends
          // max-age=600), so an update never re-caches the previous JS.
          cache.add(new Request(url, { cache: 'reload' })).catch(() => {}) // non-fatal per-file
        )
      )
    ).then(() => self.skipWaiting())
  );
});

/* ── Activate: clean up old caches, but keep the study-meta cache
   so push-notification data survives SW updates. Only reload open
   tabs when this is an actual update over a previous version — a
   brand-new install has nothing to reload for, and reloading anyway
   silently doubled every first-visit network request. ── */
self.addEventListener('activate', event => {
  const KEEP = new Set([CACHE, 'rk-study-meta']);
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys.filter(k => !KEEP.has(k)).map(k => caches.delete(k))
      ))
      .then(() => self.clients.claim())
      .then(() => {
        if (!hadPreviousVersion) return;
        return self.clients.matchAll({ type: 'window' }).then(clients =>
          clients.forEach(c => c.postMessage({ type: 'SW_UPDATED' }))
        );
      })
  );
});

/* ── Study metadata (Cache API — localStorage is SW-inaccessible) ── */
async function getStudyMeta() {
  const cache = await caches.open('rk-study-meta');
  const resp  = await cache.match('/rk-study-meta');
  return resp ? resp.json() : null;
}
async function saveStudyMeta(data) {
  const cache = await caches.open('rk-study-meta');
  await cache.put('/rk-study-meta', new Response(JSON.stringify(data), {
    headers: { 'Content-Type': 'application/json' }
  }));
}

/* ── Relay study data from client ── */
self.addEventListener('message', event => {
  if (event.data && event.data.type === 'RK_STUDY_UPDATE') {
    saveStudyMeta({
      date:   event.data.date,
      streak: event.data.streak || 0,
      lang:   event.data.lang   || 'ro'
    });
  }
});

/* ── Daily reminder via Periodic Background Sync ── */
async function checkAndRemind() {
  const meta  = await getStudyMeta();
  const today = new Date().toISOString().slice(0, 10);
  if (!meta || meta.date === today) return;

  const lang   = meta.lang || 'ro';
  const streak = meta.streak || 0;
  const body   = streak > 0
    ? (lang === 'ro'
        ? `Streakul tău de ${streak} ${streak === 1 ? 'zi' : 'zile'} e în pericol! 🔥`
        : `Your ${streak}-day streak is at risk! 🔥`)
    : (lang === 'ro' ? 'Nu ai studiat azi. Continuă! 💪' : "You haven't studied today. Keep going! 💪");

  await self.registration.showNotification('Raluca Korean', {
    body,
    icon:     './icons/icon.svg',
    badge:    './icons/icon.svg',
    tag:      'rk-daily',
    renotify: false,
    data:     { url: './exercises.html' }
  });
}

self.addEventListener('periodicsync', event => {
  if (event.tag === 'rk-daily-reminder') event.waitUntil(checkAndRemind());
});

/* ── Open exercises when notification is tapped ── */
self.addEventListener('notificationclick', event => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || './exercises.html';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(clients => {
      for (const c of clients) {
        if (c.url.includes('exercises') && 'focus' in c) return c.focus();
      }
      return self.clients.openWindow(url);
    })
  );
});

/* ── Fetch strategy ─────────────────────────────────────────────────
   Cross-origin (fonts, CDN): let browser handle it — no SW interception.
   data/ JSON files: network-first — always fetch fresh data; fall back
     to cache only when offline so new stories/exercises appear instantly.
   Everything else: stale-while-revalidate — serve cached copy
     instantly, update cache in background from network.
   ────────────────────────────────────────────────────────────────── */
self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') return;

  // Skip cross-origin requests (Google Fonts, etc.)
  if (!request.url.startsWith(self.location.origin)) return;

  const path = new URL(request.url).pathname;

  // Network-first for data JSON — always get fresh data, cache as fallback
  if (path.includes('/data/')) {
    event.respondWith(
      fetch(request).then(resp => {
        if (resp.ok) caches.open(CACHE).then(c => c.put(request, resp.clone()));
        return resp;
      }).catch(() => caches.match(request, { ignoreSearch: true }))
    );
    return;
  }

  // Stale-while-revalidate for HTML, CSS, JS. ignoreSearch matters a lot
  // here — most real navigation in this app carries a query string
  // (exercises.html?type=…&level=…, lesson-neural.html?lesson=…, …tab=…)
  // while STATIC only ever caches the bare page, so without it every
  // parameterized URL would miss the cache and 503 offline.
  event.respondWith(
    caches.open(CACHE).then(cache =>
      cache.match(request, { ignoreSearch: true }).then(cached => {
        const networkFetch = fetch(request).then(resp => {
          if (resp.ok) cache.put(request, resp.clone());
          return resp;
        }).catch(() => undefined);

        // Return cached copy immediately; update cache in background
        if (cached) { networkFetch.catch(() => {}); return cached; }
        // Nothing cached yet — wait for network, 503 if that also fails
        return networkFetch.then(r =>
          r || new Response('Offline', { status: 503, statusText: 'Offline' })
        );
      })
    )
  );
});
