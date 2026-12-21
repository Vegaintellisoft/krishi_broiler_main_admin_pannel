const PRIMARY = '103.110.237.91';
const BACKUP = '137.97.7.91';

self.addEventListener('install', () => {
    self.skipWaiting();
});

self.addEventListener('activate', (event) => {
    event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', (event) => {
    if (event.request.mode !== 'navigate') return;

    const url = new URL(event.request.url);
    if (url.hostname !== PRIMARY && url.hostname !== BACKUP) return;
    if (url.searchParams.get('_srvhop') === '1') return;

    event.respondWith((async () => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 4000);
        try {
            const response = await fetch(url.toString(), {
                credentials: 'same-origin',
                cache: 'no-store',
                signal: controller.signal,
            });
            if (response.status === 502 || response.status === 503 || response.status === 504) {
                throw new Error('server down');
            }
            return response;
        } catch (error) {
            const next = new URL(url.href);
            next.hostname = url.hostname === PRIMARY ? BACKUP : PRIMARY;
            next.searchParams.set('_srvhop', '1');
            return Response.redirect(next.toString(), 302);
        } finally {
            clearTimeout(timer);
        }
    })());
});
