import { championshipRole } from './meisterschaft-session.ts';

function applyRole(target: Document, role: 'admin' | 'member' | null, url: URL) {
  for (const link of target.querySelectorAll<HTMLElement>('[data-turnier-access]')) {
    const access = link.dataset.turnierAccess;
    link.hidden = access === 'guest' ? !!role : access === 'admin' ? role !== 'admin' : !role;
    if (url.pathname.includes('/sekturnier/') && (url.searchParams.get('id') || url.searchParams.has('ansicht'))) link.hidden = true;
  }
  const links = target.querySelectorAll<HTMLAnchorElement>('[data-championship-access]');
  const signedIn = role === 'member' || role === 'admin';
  for (const link of links) {
    const access = link.dataset.championshipAccess;
    link.hidden = access === 'admin' ? role !== 'admin' : access === 'member' ? !signedIn : false;
    if (link.id === 'championship-login') {
      link.querySelector('[data-login-label]')!.textContent = signedIn ? 'konto' : 'login';
      link.setAttribute('aria-label', signedIn ? 'Vereinskonto' : 'Vereinslogin');
    }
    if (access === 'admin') {
      const id = /^\/meisterschaften\/?$/.test(url.pathname) && url.searchParams.get('id');
      link.href = '/meisterschaften/admin/' + (id ? `?id=${encodeURIComponent(id)}` : '');
    }
  }
}

async function refreshChampionshipNavigation() {
  try {
    applyRole(document, await championshipRole(), new URL(location.href));
  } catch { applyRole(document, null, new URL(location.href)); }
}
document.addEventListener('astro:before-preparation', event => {
  const originalLoader = event.loader;
  event.loader = async () => {
    const [, role] = await Promise.all([originalLoader(), championshipRole(true).catch(() => null)]);
    applyRole(event.newDocument, role, event.to);
  };
});
document.addEventListener('astro:page-load', refreshChampionshipNavigation);
window.addEventListener('pageshow', event => {
  // The browser may have restored account data from before a logout.
  if (event.persisted) location.reload();
});
