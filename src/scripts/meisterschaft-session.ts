type Role = 'admin' | 'member' | null;
type Session = { role: Role; linked: boolean; login: boolean; emailLogin: boolean };
let current: Promise<Session> | undefined;

/** Reuse one checked session during a page visit. Navigation starts a fresh check. */
export function championshipSession(refresh = false): Promise<Session> {
  if (refresh || !current) {
    current = fetch('/api/meisterschaft-session', { cache: 'no-store' }).then(async response => {
      if (!response.ok) throw new Error('Die Anmeldung konnte nicht geprüft werden.');
      const { role, linked, login, emailLogin } = await response.json();
      return { role: role === 'admin' || role === 'member' ? role : null, linked, login, emailLogin };
    });
  }
  return current;
}

export async function championshipRole(refresh = false) {
  return (await championshipSession(refresh)).role;
}
