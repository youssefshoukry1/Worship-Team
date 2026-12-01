/* eslint-disable @typescript-eslint/no-require-imports -- Node browser test entry point. */
const { after, before, test } = require('node:test');
const assert = require('node:assert/strict');
const { readdirSync, readFileSync } = require('node:fs');
const { join } = require('node:path');
const { setup, start, stop } = require('./helpers/swipe-browser.cjs');

before(() => start(['chromium']));
after(stop);

test('Profile loads only the opened record list and keeps its cached pages on return', async t => {
  const directory = join(__dirname, '../out/_next/static/chunks');
  const chunks = {};
  for (const file of readdirSync(directory).filter(name => name.endsWith('.js'))) {
    const source = readFileSync(join(directory, file), 'utf8');
    if (source.includes('Delete this Bible note?')) chunks.records = file;
    if (source.includes('Crop profile photo')) chunks.crop = file;
  }
  assert.ok(chunks.records && chunks.crop);
  const requestedJs = new Set();
  const reads = [];
  const { page, context, errors } = await setup(t, 'chromium', {
    href: '/normal_UserProfile/',
    deferIdle: true,
    beforeNavigate: async page => {
      page.on('request', request => requestedJs.add(new URL(request.url()).pathname.split('/').at(-1)));
      await page.route('**/users/profile-bible/**', route => {
        const request = new URL(route.request().url());
        const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
        if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
        const kind = request.pathname.split('/').at(-1);
        const cursor = request.searchParams.get('cursor');
        reads.push({ kind, cursor });
        assert.equal(request.searchParams.get('limit'), '10');
        const start = cursor ? 11 : 1;
        const items = Array.from({ length: cursor ? 2 : 10 }, (_, index) => {
          const number = start + index;
          return { _id: `${kind}-${number}`, bookName: 'John', chapter: number, verseNumbers: [1],
            verses: [{ verseId: `verse-${number}`, verseNumber: 1, text: `Verse ${number}.` }],
            note: `Note record ${number}`, color: 'yellow' };
        });
        return route.fulfill({ headers, json: { items, version: 1, total: 12, nextCursor: cursor ? null : 'page-two' } });
      });
    },
  });
  const profile = page.locator('[data-tab-panel="/normal_UserProfile"]');
  await profile.getByRole('heading', { name: 'iOS Tester' }).waitFor();
  assert.deepEqual(reads, []);
  assert.equal(requestedJs.has(chunks.records), false);
  assert.equal(requestedJs.has(chunks.crop), false);
  let releaseChunk;
  let releaseRecords;
  const chunkGate = new Promise(resolve => { releaseChunk = resolve; });
  const recordsGate = new Promise(resolve => { releaseRecords = resolve; });
  await page.route(url => url.pathname.endsWith('/' + chunks.records), async route => {
    await chunkGate;
    await route.fallback();
  });
  await page.route(url => url.pathname.endsWith('/profile-bible/notes') && !url.searchParams.has('cursor'), async route => {
    await recordsGate;
    await route.fallback();
  });
  try {
    await profile.getByRole('button', { name: /^Notes/ }).click();
    const placeholders = profile.locator('[data-profile-records-skeleton]');
    await profile.locator('[data-profile-settings-skeleton="notes"]').waitFor();
    await placeholders.waitFor();
    assert.equal(await profile.getByText(/^Loading Bible records/).count(), 0);
    releaseChunk();
    await profile.locator('[data-profile-settings-skeleton="notes"]').waitFor({ state: 'detached' });
    await placeholders.waitFor();
  } finally {
    releaseChunk();
    releaseRecords();
  }
  await profile.getByText('Note record 1', { exact: true }).waitFor();
  await profile.locator('[data-profile-records-skeleton]').waitFor({ state: 'detached' });
  assert.deepEqual(reads, [{ kind: 'notes', cursor: null }]);
  assert.equal(requestedJs.has(chunks.records), true);
  assert.equal(requestedJs.has(chunks.crop), false);
  await profile.getByRole('button', { name: 'Load 10 more' }).click();
  await profile.getByText('Note record 12', { exact: true }).waitFor();
  assert.deepEqual(reads.at(-1), { kind: 'notes', cursor: 'page-two' });
  await profile.getByTitle('Back', { exact: true }).click();
  await profile.getByRole('heading', { name: 'iOS Tester' }).waitFor();
  await context.setOffline(true);
  await profile.getByRole('button', { name: /^Notes/ }).click();
  await profile.getByText('All records shown', { exact: true }).waitFor();
  await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
  await profile.getByText('Note record 12', { exact: true }).waitFor();
  assert.equal(reads.length, 2);
  await context.setOffline(false);
  await profile.getByTitle('Back', { exact: true }).click();
  await profile.getByRole('button', { name: /^Highlights/ }).click();
  await profile.getByText('Verse 1.', { exact: false }).first().waitFor();
  assert.deepEqual(reads.at(-1), { kind: 'highlights', cursor: null });
  assert.deepEqual(errors, []);
});

test('Profile editors save identity and leave the menu in place', async t => {
  const writes = [];
  const { page, errors } = await setup(t, 'chromium', {
    href: '/normal_UserProfile/',
    beforeNavigate: async page => {
      const reply = (route, json) => route.fulfill({
        headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*',
          'access-control-allow-methods': 'GET, PATCH, POST, OPTIONS' },
        status: route.request().method() === 'OPTIONS' ? 204 : 200,
        json,
      });
      await page.route('**/users/check-username?*', route => reply(route, { available: true }));
      await page.route(/\/users\/(update-name|set-username)$/, route => {
        const request = route.request();
        const fields = request.method() === 'OPTIONS' ? {} : request.postDataJSON();
        if (request.method() !== 'OPTIONS') writes.push(fields);
        return reply(route, fields);
      });
    },
  });
  const profile = page.locator('[data-tab-panel="/normal_UserProfile"]');
  await profile.getByRole('heading', { name: 'iOS Tester' }).waitFor();
  await profile.getByTitle('Edit name', { exact: false }).click();
  const name = page.getByRole('dialog', { name: /edit name/i });
  await name.getByRole('textbox').fill('Renamed Tester');
  await name.getByRole('button', { name: 'Save', exact: true }).click();
  await name.waitFor({ state: 'hidden' });
  await profile.getByRole('heading', { name: 'Renamed Tester' }).waitFor();
  await profile.getByTitle('Edit username', { exact: false }).click();
  const username = page.getByRole('dialog', { name: /edit username/i });
  await username.getByRole('textbox').fill('new_tester');
  await username.getByText('Username is available', { exact: true }).waitFor();
  await username.getByRole('button', { name: 'Save', exact: true }).click();
  await username.waitFor({ state: 'hidden' });
  await profile.getByText('@new_tester', { exact: true }).waitFor();
  assert.deepEqual(writes, [{ name: 'Renamed Tester' }, { username: 'new_tester' }]);
  assert.deepEqual(errors, []);
});

test('an unavailable visitor profile shows its error without opening private settings', async t => {
  const visitor = 'aaaaaaaaaaaaaaaaaaaaaaaa';
  const privateReads = [];
  const { page, errors } = await setup(t, 'chromium', {
    href: `/normal_UserProfile/?user=${visitor}`,
    deferIdle: true,
    beforeNavigate: async page => {
      page.on('request', request => {
        if (new URL(request.url()).pathname.includes('/users/profile-bible/')) privateReads.push(request.url());
      });
      await page.route(`**/testimonies/profile/${visitor}`, route => route.fulfill({
        headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' },
        status: route.request().method() === 'OPTIONS' ? 204 : 403,
        json: { message: 'This profile is unavailable.' },
      }));
    },
  });
  await page.getByText('This profile is unavailable.', { exact: true }).waitFor();
  assert.equal(await page.getByTitle('Edit username', { exact: false }).count(), 0);
  assert.deepEqual(privateReads, []);
  assert.deepEqual(errors, []);
});
