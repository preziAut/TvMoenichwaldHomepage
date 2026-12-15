import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { chromium } from 'playwright-core';
import { sektFixture } from './helpers/sekt-fixture.mjs';
import { adminPasswordHash } from '../championships/server/admin-password.ts';
import { championshipSessions } from '../championships/server/sessions.ts';
import { onRequestGet as session } from '../functions/api/meisterschaft-session.ts';
import { onRequest as login } from '../functions/api/meisterschaft-login/[[path]].ts';
import { onRequest as singles } from '../functions/api/meisterschaften/[[path]].ts';
import { onRequest as doubles } from '../functions/api/sekturniere/[[path]].ts';
import { onRequest as games } from '../functions/api/meine-spiele.ts';
import { onRequest as accounts } from '../functions/api/meisterschaft-konten.ts';

const origin = 'https://club.test';
const { sqlite, db, member, ok } = await sektFixture();
const browser = await chromium.launch({ executablePath: process.env.CHAMPIONSHIP_BROWSER_PATH });
try {
  const env = { DB: db, CHAMPIONSHIP_ORIGIN: origin, CHAMPIONSHIP_AUTH_SECRET: randomBytes(32).toString('hex') };
  const password = randomBytes(24).toString('hex').slice(0, 32);
  const salt = randomBytes(16).toString('hex');
  sqlite.prepare('INSERT INTO championship_admin_passwords(user_id,salt,password_hash) VALUES (?,?,?)')
    .run('sekt-admin', salt, Buffer.from(await adminPasswordHash(password, salt)).toString('hex'));
  sqlite.exec(`INSERT INTO championship_member_emails VALUES ('sekt-admin','admin@example.test');
    INSERT INTO championships(id,title,starts_on,season,status,visibility,published,phase_two) VALUES
      ('club','Interner Bewerb','2026-11-18',2026,'groups_active','club',1,'placement'),
      ('closed','Einzelabschluss','2026-11-17',2026,'finished','public',1,'knockout'),
      ('hidden','Nur Entwurf','2026-11-20',2026,'draft','public',0,'placement')`);
  const { id } = await ok('', { title: 'Sektturnier 2027', startsOn: '2026-11-26', defaultGames: 4 });
  const base = '/' + id;
  for (let i = 0; i < 4; i++) await ok(base + '/teilnehmer', { version: i, firstName: 'Test', lastName: String(i), pot: i < 2 ? 1 : 2 });
  await ok(base + '/runde-vorbereiten', { version: 4 });
  const players = (await ok(base)).entries.map(({ id, pot }) => ({ id, pot, helper: false }));
  await ok(base + '/runde-auslosen', { version: 5, games: 4, players });
  sqlite.prepare("INSERT INTO championship_player_links(user_id,player_id,approved_by) VALUES ('sekt-member',?,'sekt-admin')").run(players[0].id);

  const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
  page.setDefaultTimeout(7500);
  const errors = [];
  let unavailable = false;
  page.on('pageerror', error => errors.push(error.message));
  await page.route(origin + '/**', async route => {
    const req = route.request();
    const { pathname } = new URL(req.url());
    if (!pathname.startsWith('/api/')) {
      try { return await route.fulfill({ path: 'dist' + pathname + (pathname.endsWith('/') ? 'index.html' : '') }); }
      catch { return route.fulfill({ status: 404 }); }
    }
    const handler = { 'meisterschaft-session': session, 'meisterschaft-login': login, meisterschaften: singles,
      sekturniere: doubles, 'meine-spiele': games, 'meisterschaft-konten': accounts }[pathname.split('/')[2]];
    if (!handler) return route.fulfill({ status: 404 });
    if (handler === doubles && unavailable) return route.fulfill({ status: 503 });
    const response = await handler({ env, request: new Request(req.url(), {
      method: req.method(), headers: await req.allHeaders(), body: req.postData() || undefined,
    }) });
    return route.fulfill({ status: response.status, headers: Object.fromEntries(response.headers), body: await response.text() });
  });
  const list = page.locator('[data-list] li');
  const loginPage = origin + '/meisterschaften/anmelden/';
  const hub = origin + '/turniere/';
  const checkWidth = async () => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await page.goto(hub);
  await list.nth(1).waitFor();
  assert.equal(await list.count(), 2);
  assert.match(await list.first().innerText(), /Sektturnier 2027/);
  assert.match(await list.first().innerText(), /4 Personen/);
  await checkWidth();
  for (const [label, expected] of [['Beendet', 'Einzelabschluss'], ['Laufend', 'Sektturnier 2027']]) {
    await page.getByRole('button', { name: label, exact: true }).click();
    assert.equal(await list.count(), 1);
    assert.ok((await list.innerText()).includes(expected));
  }
  assert.match(await page.getByRole('link', { name: 'Teilnahme anfragen' }).getAttribute('href'), /^mailto:.*\?subject=/);
  await list.first().getByRole('link').click();
  await page.locator('#sekt-detail').waitFor();
  assert.equal(await page.locator('#sekt-admin').isVisible(), false);
  await page.locator('#championship-login').click();
  await page.locator('#mail-unavailable').waitFor();
  assert.equal(await page.locator('#email-form').isVisible(), false);
  assert.equal(await page.locator('#logout').isVisible(), false);
  const form = page.getByRole('form', { name: 'Admin-Anmeldung' });
  await form.getByLabel('E-Mail-Adresse').fill('admin@example.test');
  const input = form.getByLabel('Passwort', { exact: true });
  const toggle = form.getByRole('button', { name: 'Passwort anzeigen' });
  await toggle.click();
  assert.equal(await input.getAttribute('type'), 'text');
  await toggle.click();
  assert.equal(await input.getAttribute('type'), 'password');
  await input.fill('ungültig');
  await form.getByRole('button', { name: 'Mit Passwort anmelden' }).click();
  await form.getByText('E-Mail-Adresse oder Passwort ist ungültig.').waitFor();
  await input.fill(password);
  await form.getByRole('button', { name: 'Mit Passwort anmelden' }).click();
  await page.locator('#admin-workspace').waitFor();
  await checkWidth();
  await page.goto(hub);
  await list.nth(2).waitFor();
  assert.equal(await list.count(), 3, 'admin sees published internal events but no drafts on the hub');
  await page.locator('[data-turnier-access=admin]').waitFor();
  await list.filter({ hasText: 'Sektturnier' }).getByRole('link').click();
  await page.locator('#sekt-admin').waitFor();
  assert.equal(new URL(await page.locator('#championship-admin').evaluate(a => a.href)).search, '');
  await page.locator('#championship-login').click();
  await page.getByText('Als Admin angemeldet').waitFor();
  assert.equal(await form.isVisible(), false);
  await page.locator('#logout').click();
  await page.waitForURL(hub);
  await list.nth(1).waitFor();
  assert.equal(await list.count(), 2);
  assert.equal(await page.locator('[data-turnier-access=admin]').isVisible(), false);
  // Verify a one-time email link without contacting the mail provider.
  env.CHAMPIONSHIP_SMTP_USER = 'test@example.test';
  env.CHAMPIONSHIP_SMTP_PASSWORD = randomBytes(16).toString('hex');
  const token = randomBytes(32).toString('hex');
  let confirmations = 0;
  await page.route(origin + '/api/meisterschaft-login/bestaetigen', route => {
    assert.deepEqual(route.request().postDataJSON(), { token });
    confirmations++;
    return route.fulfill({ json: { ok: true }, headers: { 'Set-Cookie': member + '; Path=/; Secure; HttpOnly; SameSite=Lax' } });
  });
  await page.goto(loginPage + '#' + token);
  await page.locator('#verify').waitFor();
  assert.equal(new URL(page.url()).hash, '');
  assert.equal(confirmations, 0);
  await page.locator('#verify').click();
  await page.getByText('Gewerteter Einsatz').waitFor();
  assert.equal(confirmations, 1);
  await page.locator('#championship-login').click();
  await page.locator('#logout').click();
  await page.waitForURL(hub);
  unavailable = true;
  await page.reload();
  await page.getByText('Sekturniere konnten nicht geladen werden.').waitFor();
  assert.equal(await list.count(), 1);
  unavailable = false;
  await page.getByRole('button', { name: 'Erneut versuchen' }).click();
  await list.nth(1).waitFor();

  const [name, value] = (await championshipSessions(db).issue('sekt-member')).split(';')[0].split('=');
  await page.context().addCookies([{ name, value, url: origin, secure: true, httpOnly: true }]);
  await page.reload();
  await page.locator('[data-mine]:visible').waitFor();
  assert.equal(await page.locator('[data-mine]:visible').count(), 1);
  await page.getByRole('link', { name: 'Meine Spiele', exact: true }).click();
  await page.getByText('Gewerteter Einsatz').waitFor();
  assert.equal(await page.locator('#doubles-list form').count(), 0);
  await checkWidth();
  await page.getByRole('link', { name: 'Partie und Rangliste' }).click();
  await page.locator('#sekt-matches article').waitFor();
  assert.equal(await page.locator('#sekt-round-select').inputValue(), (await ok(base)).rounds[0].id);
  await page.goto(loginPage);
  await page.getByText('Als Mitglied angemeldet').waitFor();
  await page.getByText('Dein Spielerprofil ist verknüpft.', { exact: false }).waitFor();
  assert.equal(await page.locator('#championship-admin').isVisible(), false);
  await page.goto(origin + '/veranstaltungen/');
  await checkWidth();
  await page.getByRole('searchbox').fill('Einzelmeisterschaft');
  await page.getByLabel('Jahr auswählen').selectOption('2021');
  await page.locator('[href="/termine/ecwd_event-739/"]').click();
  await page.getByText('Dieser Termin ist vorbei.', { exact: false }).waitFor();
  await checkWidth();
  await page.getByRole('link', { name: 'Zur Turnierübersicht' }).click();
  await page.locator('[data-mine]:visible').waitFor();
  assert.deepEqual(errors, []);
  console.log('Turnierübersicht mit echter lokaler API, Filtern, Teilausfall, Anmeldung, Logout, Rollen und eigenen Doppelpartien bei 375 px geprüft.');
} finally {
  sqlite.close();
  await browser.close();
}
