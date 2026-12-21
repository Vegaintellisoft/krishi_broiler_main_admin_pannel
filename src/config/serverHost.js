const PRIMARY = 'http://103.110.237.91:4010';
const BACKUP = 'http://137.97.7.91:4010';
const PUBLIC_HOSTS = ['103.110.237.91', '137.97.7.91'];
const PROBE_MS = 4000;

let activeRoot = null;

export const isPublicServerHost = (host) => PUBLIC_HOSTS.includes(host);

export const getActiveServerRoot = () => {
    if (activeRoot) return activeRoot;
    const host = window.location.hostname;
    if (host === 'localhost' || host === '127.0.0.1') {
        const envUrl = import.meta.env.VITE_SERVER_URL || 'http://localhost:4010/api';
        return envUrl.replace(/\/api\/?$/, '').replace(/\/+$/, '');
    }
    return window.location.origin;
};

export const setActiveServerRoot = (root) => {
    activeRoot = String(root || '').replace(/\/api\/?$/, '').replace(/\/+$/, '');
};

export const getApiBase = () => `${getActiveServerRoot()}/api`;

export const otherServerRoot = () => {
    const current = getActiveServerRoot();
    if (current.includes('137.97.7.91')) return PRIMARY;
    if (current.includes('103.110.237.91')) return BACKUP;
    return null;
};

export const isServerDownError = (error) => {
    if (!error) return false;
    if (!error.response) return true;
    return [502, 503, 504].includes(error.response.status);
};

export const probeServer = async (root) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), PROBE_MS);
    const sameOrigin = root === window.location.origin;
    try {
        const res = await fetch(`${root}/status`, {
            method: 'GET',
            mode: sameOrigin ? 'cors' : 'no-cors',
            cache: 'no-store',
            signal: controller.signal,
        });
        if (!sameOrigin) return true;
        return res.status !== 502 && res.status !== 503 && res.status !== 504;
    } catch {
        return false;
    } finally {
        clearTimeout(timer);
    }
};

const stripHop = () => {
    const clean = new URL(window.location.href);
    if (!clean.searchParams.has('_srvhop')) return;
    clean.searchParams.delete('_srvhop');
    window.history.replaceState({}, '', `${clean.pathname}${clean.search}${clean.hash}`);
};

export const moveBrowserTo = (root) => {
    const dest = new URL(window.location.href);
    const next = new URL(root);
    dest.protocol = next.protocol;
    dest.host = next.host;
    dest.searchParams.set('_srvhop', '1');
    window.location.replace(dest.toString());
};

export async function ensureLiveAdminServer() {
    const host = window.location.hostname;
    if (!isPublicServerHost(host)) return true;

    const hopped = new URL(window.location.href).searchParams.get('_srvhop') === '1';
    const currentOk = await probeServer(window.location.origin);
    if (currentOk) {
        stripHop();
        return true;
    }
    if (hopped) return true;

    const next = otherServerRoot();
    if (!next) return true;
    const nextOk = await probeServer(next);
    if (!nextOk) return true;

    moveBrowserTo(next);
    return false;
}

export function registerFailoverWorker() {
    if (!('serviceWorker' in navigator)) return;
    if (!isPublicServerHost(window.location.hostname)) return;
    navigator.serviceWorker.register('/failover-sw.js').catch(() => {});
}
