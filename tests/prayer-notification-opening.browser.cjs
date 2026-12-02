// Run after `npm run build`: node --test tests/prayer-notification-opening.browser.cjs
// Set PLAYWRIGHT_CHANNEL=chrome to use an installed Chrome instead of Playwright Chromium.
const { test, before, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../out');
const version = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../public/version.json'))).version;
const { zipSync, strToU8 } = require('fflate');
const contentTypes = { '.js': 'application/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
let browser, server, base;

before(async () => {
  server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const pathname = url.pathname;
    if (pathname === '/__seed') { res.setHeader('Content-Type', 'text/html'); return res.end('<html></html>'); }
    let file = path.join(root, decodeURIComponent(pathname));
    if (!file.startsWith(root + path.sep)) { res.writeHead(403); return res.end(); }
    // Match the navigation worker that serves the production static export.
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, url.searchParams.has('_rsc') ? 'index.txt' : 'index.html');
    if (!fs.existsSync(file)) { res.writeHead(404); return res.end(); }
    res.setHeader('Content-Type', file.endsWith('.txt') ? 'text/x-component' : contentTypes[path.extname(file)] || 'application/octet-stream');
    fs.createReadStream(file).pipe(res);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch(process.env.PLAYWRIGHT_CHANNEL ? { channel: process.env.PLAYWRIGHT_CHANNEL } : {});
});

after(async () => {
  if (browser) await browser.close();
  if (server) await new Promise(resolve => server.close(resolve));
});

// Scenario fixtures describe prayer content; every mock response uses the current wire format.
const payloadFixtures = new Map();
beforeEach(() => payloadFixtures.clear());
function fulfillPrayerFixture(route, options) {
  const url = new URL(route.request().url()), json = options.json;
  if (json && Array.isArray(json.inbox)) for (const bundle of json.inbox) payloadFixtures.set(bundle.shareId, bundle);
  if (json && Array.isArray(json.updates)) for (const bundle of json.updates) payloadFixtures.set('reply:' + bundle.shareId, bundle);
  if (url.pathname.includes('/inbox/payload/')) {
    const id = decodeURIComponent(url.pathname.split('/').pop());
    const bundle = json?.shareId === id ? json : payloadFixtures.get((url.searchParams.get('kind') === 'reply' ? 'reply:' : '') + id);
    return route.fulfill({ ...options, status: bundle ? 200 : 404, json: bundle || {} });
  }
  if (json && json.protocol !== 2 && /\/pray-time\/(inbox|sent-updates)$/.test(url.pathname)) {
    const deletions = url.searchParams.get('kind') === 'deletions';
    let items = deletions ? (json.deletedShareIds || []).map(shareId => ({ shareId })) : (url.pathname.endsWith('sent-updates') ? json.updates || [] : json.inbox || []).map(({ shareId, isAnonymous }) => ({ shareId, isAnonymous }));
    if (url.searchParams.has('target')) items = items.filter(item => item.shareId === url.searchParams.get('target'));
    const offset = Number(url.searchParams.get('cursor') || 0);
    return route.fulfill({ ...options, json: { protocol: 2, items: items.slice(offset, offset + 10), nextCursor: offset + 10 < items.length ? String(offset + 10) : null, ...(deletions ? { deletionCursor: json.deletionCursor } : {}) } });
  }
  return route.fulfill(options);
}

const received = id => ({ _id: `received-${id}`, words: `Prayer ${id}`, date: new Date().toISOString(), sharedFrom: { username: 'friend', shareId: id, status: 'pending' } });
const sent = { _id: 'sent-789', words: 'Sent prayer', date: new Date().toISOString(), sharedWith: { username: 'friend', shareId: '789', status: 'sent' } };

const mockPrayerApi = (route, base) => route.request().url().startsWith(base) ? route.continue()
  : fulfillPrayerFixture(route, { json: { user: { username: 'tester', prayTime: [] }, inbox: [], updates: [], friends: [] } });
const personalPrayers = count => Array.from({ length: count }, (_, i) => ({ _id: 'personal-' + i, words: 'Personal prayer ' + i, date: '2026-10-01T00:00:00.000Z' }));

async function reachPrayer(page, id) {
  for (let batch = 0; batch < 220; batch++) {
    if (await page.locator(`[data-prayer-id="${id}"]`).count()) return;
    const before = await page.locator('[data-prayer-list]').getAttribute('data-loaded-prayers');
    await page.mouse.wheel(0, 100000);
    await page.waitForFunction(({ before, id }) => document.querySelector(`[data-prayer-id="${id}"]`) || document.querySelector('[data-prayer-list]')?.dataset.loadedPrayers !== before, { before, id });
  }
  throw new Error('Prayer was not reachable: ' + id);
}

test('local prayer cache skips reload reads and restores cards across journal and app tabs', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  try {
    const page = await context.newPage();
    await context.route('**/*', route => mockPrayerApi(route, base));
    await seed(page, [...personalPrayers(10), received('cache-test')]);
    await page.addInitScript(() => {
      window.__prayerReads = 0;
      const get = IDBObjectStore.prototype.get;
      IDBObjectStore.prototype.get = function (key) {
        if (this.transaction.db.name === 'my_prays' && key === 'index') window.__prayerReads++;
        return get.call(this, key);
      };
    });
    await page.goto(base + '/pray/');
    await page.locator('[data-prayer-id="personal-0"]').waitFor();
    await page.evaluate(() => { window.__retainedPrayer = document.querySelector('[data-prayer-id="personal-0"]'); });
    await page.getByRole('button', { name: /Prayer Circle/ }).click();
    await page.locator('[data-prayer-id="received-cache-test"]').waitFor();
    await page.evaluate(() => { window.__retainedShared = document.querySelector('[data-prayer-id="received-cache-test"]'); });
    await page.getByRole('button', { name: /My Journal/ }).click();
    await page.locator('[data-prayer-id="personal-0"]').waitFor();
    assert.equal(await page.evaluate(() => window.__retainedShared.isConnected), false);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.getByRole('link', { name: 'Friends', exact: true }).click();
    await page.waitForURL(/\/friends\/?$/);
    await page.getByRole('link', { name: 'Pray', exact: true }).click();
    await page.waitForURL(/\/pray\/?$/);
    await page.locator('[data-prayer-id="personal-0"]').waitFor();
    const reads = await page.evaluate(() => window.__prayerReads);
    await page.evaluate(() => { for (let i = 0; i < 20; i++) window.dispatchEvent(new Event('taspe7:prayer-sync')); });
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert.equal(await page.evaluate(() => window.__prayerReads), reads, 'sync events must use memory, not reload storage');
    await page.evaluate(async () => {
      const db = await new Promise(resolve => { const request = indexedDB.open('my_prays', 2); request.onsuccess = () => resolve(request.result); });
      const index = await new Promise(resolve => { const request = db.transaction('keyvaluepairs').objectStore('keyvaluepairs').get('index'); request.onsuccess = () => resolve(request.result); });
      index.guestPrays.push({ _id: 'external-cache', words: 'Prayer from another tab', date: new Date().toISOString(), prayType: 'general' });
      await new Promise(resolve => { const tx = db.transaction('keyvaluepairs', 'readwrite'); tx.objectStore('keyvaluepairs').put(index, 'index'); tx.oncomplete = resolve; });
      db.close();
      const channel = new BroadcastChannel('taspe7-local-prayers');
      channel.postMessage('changed'); channel.close();
    });
    await page.locator('[data-prayer-id="external-cache"]').waitFor();
    await page.locator('[data-prayer-id="personal-0"]').waitFor();
  } finally { await context.close(); }
});

test('cached journal remounts with real cards in its first DOM update', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  try {
    const page = await context.newPage();
    await context.route('**/*', route => mockPrayerApi(route, base));
    await seed(page, personalPrayers(40), { controlledNavigation: true });
    await page.goto(base + '/pray/');
    const firstCard = page.locator('[data-prayer-id="personal-0"]');
    await firstCard.waitFor();
    for (const route of ['/friends', '/normal_UserProfile']) {
      await page.locator('nav a[href^="' + route + '"]').evaluate(link => link.click());
      await firstCard.waitFor({ state: 'detached' });
      const firstUpdate = page.evaluate(() => new Promise(resolve => {
        const observer = new MutationObserver(() => {
          const list = document.querySelector('[data-journal-panel] [data-loaded-prayers]');
          if (!list) return;
          observer.disconnect();
          resolve(list.querySelector('[data-prayer-id]')?.dataset.prayerId ?? null);
        });
        observer.observe(document.body, { childList: true, subtree: true });
        document.querySelector('nav a[href^="/pray"]').click();
      }));
      assert.equal(await firstUpdate, 'personal-0');
      await firstCard.waitFor();
    }
  } finally { await context.close(); }
});

test('Drive restore keeps friend history read and replied across repeat restore, inbox replay and reload', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  let restores = 0; const outboundMutations = [];
  const historical = { ...received('history'), _id: 'legacy-history', date: '2026-10-01T10:00:00.000Z',
    sharedFrom: { username: 'friend', shareId: 'history', status: 'confirmed', responseWords: 'Already replied', respondedAt: '2026-10-02T10:00:00.000Z', seenActivityBy: { tester: 'prayer:history' } } };
  const legacy = { ...received('legacy'), date: '2026-10-01T09:00:00.000Z' };
  const archivedUnread = { ...received('archived-unread'), date: '2026-10-01T08:00:00.000Z', sharedFrom: { username: 'friend', shareId: 'archived-unread', status: 'pending', seenActivityBy: {} } };
  const bytes = Buffer.from(zipSync({ 'prays.json': strToU8(JSON.stringify({ version: 1, type: 'my-prays-backup', prays: [historical, legacy, archivedUnread] })) }));
  try {
    const page = await context.newPage(); const errors = []; page.on('pageerror', error => errors.push(error.message));
    page.on('dialog', dialog => dialog.accept());
    await context.route('**/*', route => {
      const request = route.request(), url = new URL(request.url());
      if (request.url().startsWith(base)) return route.continue();
      if (request.method() === 'POST' && /\/(share|confirm-share)$/.test(url.pathname)) outboundMutations.push(url.pathname);
      if (url.pathname.endsWith('/backup/drive-accounts')) return fulfillPrayerFixture(route, { json: { accounts: [{ email: 'drive@test', isDefault: true }] } });
      if (url.pathname.endsWith('/backup/drive-token')) return fulfillPrayerFixture(route, { json: { access_token: 'mock-drive-token' } });
      if (url.hostname === 'www.googleapis.com') {
        if (url.searchParams.get('alt') === 'media') { restores++; return fulfillPrayerFixture(route, { contentType: 'application/zip', body: bytes }); }
        return fulfillPrayerFixture(route, { json: { files: [{ id: url.searchParams.get('q').includes('application/vnd.google-apps.folder') ? 'folder' : 'backup' }] } });
      }
      if (url.pathname.endsWith('/pray-time/inbox') && restores) return fulfillPrayerFixture(route, { json: { inbox: [{ shareId: 'history', words: 'Prayer history', senderUsername: 'friend', date: historical.date }], deletedShareIds: [] } });
      return mockPrayerApi(route, base);
    });
    await seed(page, [received('history'), received('truly-new')]);
    await page.goto(base + '/pray/');
    const restore = async () => {
      await page.getByRole('button', { name: 'Settings', exact: true }).click();
      const dialog = page.getByRole('dialog', { name: 'My Prays Backup' });
      await dialog.getByRole('button', { name: 'Restore', exact: true }).click();
      await dialog.getByText('Restored 0 recording(s) across 3 prayer(s).', { exact: true }).waitFor();
      await page.keyboard.press('Escape');
    };
    await restore();
    await page.getByRole('button', { name: /^Prayer Circle/ }).click();
    const history = page.locator('[data-prayer-id="received-history"]');
    await page.waitForFunction(() => document.querySelector('[data-prayer-id="received-history"]')?.dataset.prayerUnread === 'false');
    await page.waitForFunction(() => document.querySelector('[data-prayer-id="received-legacy"]')?.dataset.prayerUnread === 'false');
    assert.equal(await page.locator('[data-prayer-id="received-truly-new"]').getAttribute('data-prayer-unread'), 'true');
    await history.getByText('@friend', { exact: true }).click();
    await history.getByText('Already replied', { exact: true }).waitFor();
    assert.equal(await history.getByRole('textbox').count(), 0); assert.equal(await page.locator('[data-prayer-id="legacy-history"]').count(), 0);
    await restore();
    await page.evaluate(() => window.dispatchEvent(new Event('taspe7:prayer-push')));
    await page.reload();
    await page.getByRole('button', { name: /^Prayer Circle/ }).click();
    await history.waitFor();
    assert.equal(await history.getAttribute('data-prayer-unread'), 'false');
    assert.equal(await page.locator('[data-prayer-id="received-legacy"]').getAttribute('data-prayer-unread'), 'false');
    assert.equal(await page.locator('[data-prayer-id="received-truly-new"]').getAttribute('data-prayer-unread'), 'true');
    assert.equal(await page.locator('[data-prayer-id="received-archived-unread"]').getAttribute('data-prayer-unread'), 'false');
    assert.equal(await page.locator('[data-prayer-id]').count(), 4);
    assert.deepEqual(outboundMutations, [], 'restoring history never sends or replies to friends');
    assert.equal(restores, 2); assert.deepEqual(errors, []);
  } finally { await context.close(); }
});

test('optimistic sends show a clock before acknowledgement and resume the same action after reload on a throttled CPU', async t => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  let release; const pending = new Promise(resolve => { release = resolve; });
  const bodies = [];
  try {
    const page = await context.newPage(); const errors = []; page.on('pageerror', error => errors.push(error.message));
    await context.route('**/*', async route => {
      const url = route.request().url();
      if (url.endsWith('/pray-time/share')) {
        bodies.push(route.request().postDataJSON()); await pending;
        return fulfillPrayerFixture(route, { json: { success: true, shareId: 'new-share', date: new Date().toISOString() } }).catch(() => {});
      }
      if (url.endsWith('/friends-directory/snapshot')) return fulfillPrayerFixture(route, { json: { items: [{ _id: '000000000000000000000001', username: 'friend' }], next: null, cursor: '1' } });
      if (url.includes('/friends-directory/sync?')) return fulfillPrayerFixture(route, { json: { changes: [], cursor: '1', hasMore: false } });
      return mockPrayerApi(route, base);
    });
    await seed(page, []);
    const cpu = await context.newCDPSession(page); await cpu.send('Emulation.setCPUThrottlingRate', { rate: 6 });
    await page.goto(base + '/pray/');
    await page.getByRole('button', { name: 'Share with friend...', exact: true }).click();
    await page.getByRole('button', { name: 'Select', exact: true }).click();
    await page.getByRole('textbox').first().fill('Immediate prayer');
    const started = performance.now();
    await page.getByRole('button', { name: 'Send', exact: true }).click();
    const card = page.locator('[data-prayer-id]').filter({ hasText: 'Sending' });
    await card.getByRole('status').waitFor();
    await card.screenshot({ path: path.join(require('node:os').tmpdir(), 'wasla-prayer-pending.png') });
    t.diagnostic(`Pending card at 6x CPU throttling: ${Math.round(performance.now() - started)} ms; server response still held`);
    assert.equal(await page.getByRole('textbox').first().inputValue(), '');
    assert.equal(await card.locator('time').count(), 1);
    assert.equal(await card.getByRole('button', { name: 'Delete Note', exact: true }).count(), 0);
    await page.waitForRequest(request => request.url().endsWith('/pray-time/share'), { timeout: 5000 }).catch(() => assert.ok(bodies.length));
    const id = await card.getAttribute('data-prayer-id');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: /^Prayer Circle/ }).click();
    const restored = page.locator(`[data-prayer-id="${id}"]`);
    await restored.getByText('Sending', { exact: true }).waitFor();
    await restored.getByText('You:', { exact: true }).click();
    await restored.getByText('Immediate prayer', { exact: true }).waitFor();
    release();
    await restored.getByRole('status').waitFor({ state: 'detached' });
    await restored.getByRole('button', { name: 'Delete Note', exact: true }).waitFor();
    assert.ok(bodies.length >= 2); assert.equal(new Set(bodies.map(body => body.requestId)).size, 1);
    assert.equal(await page.locator('[data-prayer-id]').count(), 1); assert.deepEqual(errors, []);
  } finally { release(); await context.close(); }
});

test('resumed audio sends encode saved clips without losing their section or making a second card', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  let posted;
  try {
    const page = await context.newPage();
    await context.route('**/*', async route => {
      if (route.request().url().endsWith('/pray-time/share')) {
        posted = route.request().postDataJSON();
        return fulfillPrayerFixture(route, { json: { success: true, shareId: 'audio-share', date: new Date().toISOString() } });
      }
      return mockPrayerApi(route, base);
    });
    await seed(page, [{ _id: 'local-audio', words: 'Audio prayer', date: new Date().toISOString(), prayType: 'general',
      sharedWith: { username: 'friend', userId: 'friend', status: 'sent', shareId: null },
      _sync: { kind: 'send', ownerId: 'tester', requestId: '12345678-1234-4234-8234-123456789abc', state: 'pending', audioCount: 1 } }]);
    await page.evaluate(async () => {
      const db = await new Promise(resolve => { const request = indexedDB.open('my_prays', 2); request.onsuccess = () => resolve(request.result); });
      const index = await new Promise(resolve => { const request = db.transaction('keyvaluepairs').objectStore('keyvaluepairs').get('index'); request.onsuccess = () => resolve(request.result); });
      index.recordings['local-audio'] = [{ id: 'audio-clip', blockType: 'general', sectionIndex: 0, mimeType: 'audio/webm', ext: 'webm', duration: 2 }];
      await new Promise(resolve => { const tx = db.transaction('keyvaluepairs', 'readwrite'), store = tx.objectStore('keyvaluepairs'); store.put(index, 'index'); store.put(new Blob(['audio bytes'], { type: 'audio/webm' }), 'audio_audio-clip'); tx.oncomplete = resolve; });
      db.close();
    });
    await page.goto(base + '/pray/');
    await page.getByRole('button', { name: /^Prayer Circle/ }).click();
    const card = page.locator('[data-prayer-id="local-audio"]');
    await card.getByRole('button', { name: 'Delete Note', exact: true }).waitFor();
    assert.equal(posted.recordings[0].data, Buffer.from('audio bytes').toString('base64'));
    assert.equal(posted.recordings[0].sectionIndex, 0); assert.equal(posted.recordings[0].id, 'audio-clip');
    assert.equal(await page.locator('[data-prayer-id]').count(), 1);
  } finally { await context.close(); }
});

test('optimistic replies appear immediately, retain failed text, and offer a compact Retry', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  let release; const pending = new Promise(resolve => { release = resolve; }); const bodies = [];
  try {
    const page = await context.newPage();
    await context.route('**/*', async route => {
      if (route.request().url().endsWith('/confirm-share')) {
        bodies.push(route.request().postDataJSON());
        if (bodies.length === 1) { await pending; return fulfillPrayerFixture(route, { status: 503, json: { msg: 'Offline' } }); }
        return fulfillPrayerFixture(route, { json: { success: true, respondedAt: new Date().toISOString() } });
      }
      return mockPrayerApi(route, base);
    });
    await seed(page, [received('reply')]);
    await page.goto(base + '/pray/?notificationType=PRAY_SHARED&shareId=reply');
    const card = page.locator('[data-prayer-id="received-reply"]');
    await card.getByRole('textbox').fill('Keep this reply');
    await card.getByRole('button', { name: 'Send reply', exact: true }).click();
    await card.getByText('Keep this reply', { exact: true }).waitFor();
    await card.getByText('Sending', { exact: true }).waitFor();
    assert.equal(await card.getByRole('textbox').count(), 0);
    release(); await card.getByRole('button', { name: 'Retry', exact: true }).waitFor();
    assert.equal(await card.getByText('Keep this reply', { exact: true }).count(), 1);
    await card.getByRole('button', { name: 'Retry', exact: true }).click();
    await card.getByRole('status').waitFor({ state: 'detached' });
    assert.equal(bodies.length, 2); assert.equal(bodies[0].requestId, bodies[1].requestId);
    assert.equal(await card.locator('time').count(), 1);
  } finally { release(); await context.close(); }
});

test('returning users see the Prayer layout before JavaScript loads, then receive the authenticated screen', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  let release; const scriptsReady = new Promise(resolve => { release = resolve; });
  try {
    const page = await context.newPage();
    const errors = []; page.on('pageerror', error => errors.push(error.message));
    await context.route('**/*', route => mockPrayerApi(route, base));
    await seed(page, personalPrayers(1));
    await context.route('**/_next/static/chunks/*.js', async route => {
      await scriptsReady; await route.continue().catch(() => {});
    });
    await page.goto(base + '/', { waitUntil: 'commit' });
    const shell = page.locator('[data-startup-prayer]');
    await shell.waitFor({ state: 'visible' });
    assert.equal(await shell.getAttribute('inert'), '');
    assert.equal(await page.locator('[data-startup-loading]').isVisible(), false);
    assert.equal(await page.locator('textarea').count(), 0, 'The public shell must not contain an editable draft');
    assert.equal(await page.getByText('Personal prayer 0', { exact: true }).count(), 0, 'Private data remains behind authentication');
    const screenshot = path.join(require('node:os').tmpdir(), 'wasla-startup-shell.png');
    await page.screenshot({ path: screenshot });
    release();
    await page.getByRole('button', { name: 'Save Note', exact: true }).waitFor();
    await page.getByText('Personal prayer 0', { exact: true }).waitFor();
    assert.equal(await page.locator('[data-startup-shell]').count(), 0);
    assert.deepEqual(errors, []);
  } finally { release(); await context.close(); }
});

test('the startup layout never exposes Prayer for signed-out users while scripts are loading', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  let release; const scriptsReady = new Promise(resolve => { release = resolve; });
  try {
    const page = await context.newPage();
    await context.route('**/*', route => mockPrayerApi(route, base));
    await context.route('**/_next/static/chunks/*.js', async route => {
      await scriptsReady; await route.continue().catch(() => {});
    });
    await page.goto(base + '/', { waitUntil: 'commit' });
    await page.getByRole('status', { name: 'Loading', exact: true }).waitFor({ state: 'visible' });
    assert.equal(await page.locator('[data-startup-loading] img, [data-startup-loading] svg').count(), 0);
    assert.equal(await page.locator('[data-startup-prayer]').isVisible(), false);
    release();
    await page.locator('input[type="email"]').waitFor();
    assert.equal(await page.locator('nav[aria-label="Primary navigation"]').count(), 0);
  } finally { release(); await context.close(); }
});

test('app startup renders Prayer directly without an empty navigation shell or a second document navigation', async t => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  let release; const pending = new Promise(resolve => { release = resolve; });
  try {
    const page = await context.newPage();
    await context.route('**/*', async route => {
      if (route.request().url().startsWith(base)) {
        // Expose the old redirect gap even on a fast desktop with local assets.
        if (new URL(route.request().url()).pathname.startsWith('/pray')) await new Promise(resolve => setTimeout(resolve, 250));
        return route.continue();
      }
      await pending;
      await fulfillPrayerFixture(route, { json: { user: { username: 'tester', prayTime: [] }, inbox: [], updates: [], friends: [] } }).catch(() => {});
    });
    await seed(page, personalPrayers(1));
    await page.addInitScript(() => {
      window.__startup = { emptyShellFrames: Number(sessionStorage.getItem('startup_empty_frames') || 0), frames: 0, session: Math.random() };
      const sample = () => {
        window.__startup.frames++;
        if (document.querySelector('nav[aria-label="Primary navigation"]') && !document.querySelector('textarea')) {
          window.__startup.emptyShellFrames++;
          sessionStorage.setItem('startup_empty_frames', String(window.__startup.emptyShellFrames));
        }
        requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
    });
    const prayerDocumentRequests = [];
    page.on('request', request => {
      if (request.isNavigationRequest() && new URL(request.url()).pathname.startsWith('/pray')) prayerDocumentRequests.push(request.url());
    });
    // No service worker or warmed route cache: reproduce a cold app launch.
    await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Save Note', exact: true }).waitFor();
    await page.getByText('Personal prayer 0', { exact: true }).waitFor();
    const startup = await page.evaluate(() => window.__startup);
    t.diagnostic(`Startup frames with navigation but no Prayer composer: ${startup.emptyShellFrames}`);
    assert.equal(startup.emptyShellFrames, 0);
    assert.equal(new URL(page.url()).pathname, '/');
    assert.deepEqual(prayerDocumentRequests, []);
    const prayTab = page.locator('nav[aria-label="Primary navigation"] a').filter({ hasText: 'Pray' });
    assert.equal(await prayTab.getAttribute('aria-current'), 'page');
    await page.getByRole('textbox').first().fill('Keep this startup draft');
    await prayTab.click();
    await page.waitForTimeout(100);
    assert.equal(new URL(page.url()).pathname, '/');
    assert.equal(await page.getByRole('textbox').first().inputValue(), 'Keep this startup draft');
    assert.equal(await page.evaluate(() => window.__startup.session), startup.session);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Save Note', exact: true }).waitFor();
    assert.equal(await page.evaluate(() => window.__startup.emptyShellFrames), 0);
  } finally { release(); await context.close(); }
});

test('the native index.html entry keeps Prayer drafts and opens notification targets without reloading', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  try {
    const page = await context.newPage();
    await context.route('**/*', route => mockPrayerApi(route, base));
    await seed(page, [received('launch-target')]);
    await page.goto(base + '/index.html');
    await page.getByRole('button', { name: 'Save Note', exact: true }).waitFor();
    const draft = page.getByRole('textbox').first();
    await draft.fill('Native launch draft');
    await page.locator('nav[aria-label="Primary navigation"] a[aria-current="page"]').filter({ hasText: 'Pray' }).click();
    assert.equal(await draft.inputValue(), 'Native launch draft');
    const href = page.url();
    assert.equal(await page.evaluate(() => !window.dispatchEvent(new CustomEvent('taspe7:open-prayer', {
      detail: { href: '/pray/?notificationType=PRAY_SHARED&shareId=launch-target' }, cancelable: true,
    }))), true);
    await page.locator('[data-prayer-id="received-launch-target"]').getByRole('textbox').waitFor();
    assert.equal(page.url(), href);
    assert.equal(await draft.inputValue(), 'Native launch draft');
  } finally { await context.close(); }
});

test('prayer taps from primary tabs and settings open the latest target in the same document', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  try {
    const page = await context.newPage();
    await context.route('**/*', route => {
      const path = new URL(route.request().url()).pathname;
      if (path.endsWith('/translations')) return route.fulfill({ json: ['AVD'] });
      if (/\/(catalog|status)$/.test(path)) return route.fulfill({ status: 503, json: {} });
      return mockPrayerApi(route, base);
    });
    await seed(page, [received('first'), received('latest')], { controlledNavigation: true });
    for (const path of ['/friends/', '/bible_form/', '/normal_UserProfile/', '/plans/']) {
      await page.goto(base + path);
      await page.locator('nav[aria-label="Primary navigation"]').waitFor({ timeout: 5000 }).catch(error => {
        throw Error('Navigation shell missing at ' + path, { cause: error });
      });
      const startLength = await page.evaluate(() => {
        window.originalPrayerDocument = document;
        const initial = history.length;
        // Interrupt a real pager drag before it can settle on another tab.
        if (location.pathname === '/friends/') {
          const panel = document.querySelector('[data-tab-active="true"]');
          for (const [type, x] of [['touchstart', 200], ['touchmove', 130]]) {
            const point = new Touch({ identifier: 1, target: panel, clientX: x, clientY: 300 });
            panel.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: [point], changedTouches: [point] }));
          }
          if (!document.querySelector('[data-swiping]')) throw Error('Expected a swipe in progress');
        }
        for (const id of ['first', 'latest', 'latest']) {
          const handled = !window.dispatchEvent(new CustomEvent('taspe7:open-prayer', {
            cancelable: true, detail: { href: '/pray/?notificationType=PRAY_SHARED&shareId=' + id, notificationId: id },
          }));
          if (!handled) throw Error('Prayer tap was unclaimed');
        }
        return initial;
      });
      await page.locator('[data-prayer-id="received-latest"]').getByRole('textbox').waitFor();
      assert.equal(await page.locator('[data-prayer-id="received-first"]').getByRole('textbox').count(), 0);
      assert.equal(await page.evaluate(() => window.originalPrayerDocument === document), true, path);
      assert.equal(await page.evaluate(() => history.length), startLength + 1, path);
    }
  } finally { await context.close(); }
});

test('the direct Prayer entry still requires sign-in before mounting the app', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  try {
    const page = await context.newPage();
    await context.route('**/*', route => mockPrayerApi(route, base));
    await page.goto(base + '/');
    await page.locator('input[type="email"]').waitFor();
    assert.equal(await page.locator('nav[aria-label="Primary navigation"]').count(), 0);
    assert.equal(await page.getByRole('button', { name: 'Save Note', exact: true }).count(), 0);
  } finally { await context.close(); }
});

test('large prayer lists defer offscreen controls while keyboard access, saving and deletion still work', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  try {
    const page = await context.newPage();
    await context.route('**/*', route => mockPrayerApi(route, base));
    page.on('dialog', dialog => dialog.accept());
    await seed(page, personalPrayers(200)); await page.goto(base + '/pray/');
    const first = page.locator('[data-prayer-id="personal-0"]');
    await first.getByText('Personal prayer 0', { exact: true }).waitFor();
    assert.equal(await page.locator('[data-prayer-list]').getAttribute('data-loaded-prayers'), '10');
    assert.ok(await page.locator('[data-prayer-id]').count() < 30);
    await page.getByRole('button', { name: 'Load 10 more', exact: true }).focus();
    await page.keyboard.press('Enter');
    await page.locator('[data-prayer-row="personal-10"]:focus').waitFor();
    await reachPrayer(page, 'personal-199');
    await page.locator('[data-prayer-id="personal-199"]').getByText('Personal prayer 199', { exact: true }).waitFor();
    assert.equal(await page.getByRole('button', { name: 'Edit Note', exact: true }).count(), 0);
    await page.getByRole('textbox').first().fill('New prayer from the latest draft');
    await page.getByRole('button', { name: 'Save Note', exact: true }).click();
    const created = page.locator('[data-prayer-id]').filter({ hasText: 'New prayer from the latest draft' });
    await created.waitFor();
    await created.getByRole('button', { name: 'Delete Note', exact: true }).click();
    await created.waitFor({ state: 'detached' });
    assert.equal(await first.getByRole('button', { name: 'Delete Note', exact: true }).count(), 0, 'older personal prayers cannot be deleted');
  } finally { await context.close(); }
});

test('personal prayer delete buttons expire one minute after saving and stay hidden after reload', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  try {
    const page = await context.newPage();
    await page.clock.install({ time: new Date('2026-10-24T11:59:00Z') });
    await page.clock.pauseAt(new Date('2026-10-24T12:00:00Z'));
    await context.route('**/*', route => mockPrayerApi(route, base));
    await seed(page, [
      { _id: 'fresh', words: 'Just saved personal prayer', date: '2026-10-24T12:00:00Z' },
      { _id: 'older', words: 'Older personal prayer', date: '2026-10-24T11:58:00Z' },
      received('shared-delete'),
    ]);
    await page.goto(base + '/pray/');
    const fresh = page.locator('[data-prayer-id="fresh"]');
    const older = page.locator('[data-prayer-id="older"]');
    await fresh.getByRole('button', { name: 'Delete Note', exact: true }).waitFor();
    assert.equal(await older.getByRole('button', { name: 'Delete Note', exact: true }).count(), 0);
    await page.clock.fastForward(59_999);
    assert.equal(await fresh.getByRole('button', { name: 'Delete Note', exact: true }).count(), 1);
    await page.clock.fastForward(1);
    await fresh.getByRole('button', { name: 'Delete Note', exact: true }).waitFor({ state: 'detached' });
    await page.reload();
    await fresh.getByText('Just saved personal prayer', { exact: true }).waitFor();
    assert.equal(await fresh.getByRole('button', { name: 'Delete Note', exact: true }).count(), 0);
    await page.getByRole('button', { name: /^Prayer Circle/ }).click();
    const receivedCard = page.locator('[data-prayer-id="received-shared-delete"]');
    await receivedCard.waitFor();
    assert.equal(await receivedCard.getByRole('button', { name: 'Delete Note', exact: true }).count(), 0);
  } finally { await context.close(); }
});

test('sent prayer delete buttons expire after one minute; received prayers never show delete', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  try {
    const page = await context.newPage();
    await page.clock.install({ time: new Date('2026-10-24T11:59:00Z') });
    await page.clock.pauseAt(new Date('2026-10-24T12:00:00Z'));
    await context.route('**/*', route => mockPrayerApi(route, base));
    await seed(page, [{ ...sent, date: '2026-10-24T12:00:00Z' }, received('read-only')]);
    await page.goto(base + '/pray/');
    await page.getByRole('button', { name: /^Prayer Circle/ }).click();
    const sentCard = page.locator('[data-prayer-id="sent-789"]');
    await sentCard.getByRole('button', { name: 'Delete Note', exact: true }).waitFor();
    assert.equal(await page.locator('[data-prayer-id="received-read-only"]').getByRole('button', { name: 'Delete Note', exact: true }).count(), 0);
    await page.clock.fastForward(59_999);
    assert.equal(await sentCard.getByRole('button', { name: 'Delete Note', exact: true }).count(), 1);
    await page.clock.fastForward(1);
    await sentCard.getByRole('button', { name: 'Delete Note', exact: true }).waitFor({ state: 'detached' });
    await page.reload();
    await page.getByRole('button', { name: /^Prayer Circle/ }).click();
    await sentCard.waitFor();
    assert.equal(await sentCard.getByRole('button', { name: 'Delete Note', exact: true }).count(), 0);
  } finally { await context.close(); }
});

test('deleting a sent prayer removes both device copies after reconnect; failed requests keep both copies', async () => {
  const sender = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const receiver = await browser.newContext({ viewport: { width: 390, height: 844 } });
  let deleted = false, attempts = 0;
  const deletedAt = new Date().toISOString();
  try {
    const senderPage = await sender.newPage(), receiverPage = await receiver.newPage();
    for (const [page, recipient] of [[senderPage, false], [receiverPage, true]]) {
      page.on('dialog', dialog => dialog.accept());
      await page.context().route('**/*', route => {
        const request = route.request();
        if (request.url().startsWith(base)) return route.continue();
        const url = new URL(request.url());
        if (url.pathname.endsWith('/pray-time/share/live') && request.method() === 'DELETE') {
          attempts++;
          if (attempts === 1) return fulfillPrayerFixture(route, { json: { success: false, msg: 'Deletion not accepted' } });
          deleted = true;
          return fulfillPrayerFixture(route, { json: { success: true, shareId: 'live' } });
        }
        if (url.pathname.endsWith('/pray-time/inbox')) return fulfillPrayerFixture(route, { json: { inbox: [], deletedShareIds: recipient && deleted ? ['live'] : [], deletionCursor: recipient && deleted ? deletedAt : null } });
        return mockPrayerApi(route, base);
      });
      await seed(page, [recipient ? { ...received('live'), words: 'Shared private prayer' }
        : { ...sent, _id: 'sent-live', date: new Date().toISOString(), sharedWith: { ...sent.sharedWith, shareId: 'live' } }]);
      if (recipient) await page.evaluate(() => { localStorage.setItem('user_Taspe7_ID', 'friend'); localStorage.setItem('user_Taspe7_Username', 'friend'); });
      await page.goto(base + '/pray/');
      await page.getByRole('button', { name: /^Prayer Circle/ }).click();
    }
    const sentCard = senderPage.locator('[data-prayer-id="sent-live"]');
    const receivedCard = receiverPage.locator('[data-prayer-id="received-live"]');
    assert.equal(await receivedCard.getByRole('button', { name: 'Delete Note', exact: true }).count(), 0);
    await receiver.setOffline(true);
    await sentCard.getByRole('button', { name: 'Delete Note', exact: true }).click();
    await sentCard.getByRole('button', { name: 'Retry', exact: true }).waitFor();
    assert.equal(deleted, false); assert.equal(await sentCard.count(), 1); assert.equal(await receivedCard.count(), 1);
    const acknowledged = senderPage.waitForResponse(response => response.url().endsWith('/pray-time/share/live') && response.request().method() === 'DELETE');
    await sentCard.getByRole('button', { name: 'Retry', exact: true }).click();
    await acknowledged;
    await sentCard.waitFor({ state: 'detached' });
    assert.equal(deleted, true); assert.equal(await receivedCard.count(), 1, 'an offline device reconciles on reconnect');
    await receiver.setOffline(false);
    await receiverPage.evaluate(() => window.dispatchEvent(new Event('online')));
    await receivedCard.waitFor({ state: 'detached' });
    await receiverPage.reload();
    await receiverPage.getByRole('button', { name: /^Prayer Circle/ }).click();
    assert.equal(await receivedCard.count(), 0);
    assert.equal(attempts, 2);
  } finally { await sender.close(); await receiver.close(); }
});

test('deep notification targets render immediately in a long list even while the backend is stalled', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  let release; const pending = new Promise(resolve => { release = resolve; });
  try {
    const page = await context.newPage();
    await context.route('**/*', async route => {
      if (route.request().url().startsWith(base)) return route.continue();
      await pending; await fulfillPrayerFixture(route, { json: {} }).catch(() => {});
    });
    await seed(page, Array.from({ length: 300 }, (_, i) => ({ ...received(String(i)), date: '2026-10-01T00:00:00.000Z' })));
    await page.goto(base + '/pray/?notificationType=PRAY_SHARED&shareId=299', { waitUntil: 'domcontentloaded' });
    const card = page.locator('[data-prayer-id="received-299"]');
    await card.getByText('Prayer 299', { exact: true }).waitFor();
    assert.ok(await page.locator('[data-prayer-id]').count() < 40);
    await page.waitForFunction(() => {
      const rect = document.querySelector('[data-prayer-id="received-299"]')?.getBoundingClientRect();
      return rect && rect.top < innerHeight && rect.bottom > 0;
    });
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('taspe7:open-prayer', { detail: { href: '/pray/?notificationType=PRAY_SHARED&shareId=150' }, cancelable: true })));
    await page.locator('[data-prayer-id="received-150"]').getByText('Prayer 150', { exact: true }).waitFor();
    await card.waitFor({ state: 'detached' });
    assert.ok(await page.locator('[data-prayer-id]').count() < 30);
  } finally { release(); await context.close(); }
});

test('an offline notification reveals the saved reply below a long original at large text size', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 740 }, hasTouch: true, isMobile: true });
  try {
    const page = await context.newPage();
    const targets = [];
    await context.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.pathname.includes('/pray-time/') && url.searchParams.has('target')) targets.push(url.pathname);
      return mockPrayerApi(route, base);
    });
    await seed(page, [{ ...sent, words: 'A long original prayer. '.repeat(350),
      sharedWith: { ...sent.sharedWith, status: 'confirmed', responseWords: 'My saved reply', respondedAt: new Date().toISOString() } }]);
    await page.goto(base + '/pray/');
    await page.getByRole('button', { name: /^Prayer Circle/ }).waitFor();
    await page.addStyleTag({ content: 'html { font-size: 24px !important }' });
    await context.setOffline(true);
    const tapReply = shareId => page.evaluate(id => window.dispatchEvent(new CustomEvent('taspe7:open-prayer', {
      cancelable: true, detail: { href: '/pray/?notificationType=PRAY_CONFIRMED&shareId=' + id },
    })), shareId);
    await tapReply('superseded');
    await page.getByRole('list').first().waitFor();
    await tapReply('789');
    await page.getByText('My saved reply', { exact: true }).waitFor();
    await page.waitForFunction(() => {
      const text = [...document.querySelectorAll('[data-prayer-id] p')].find(p => p.textContent === 'My saved reply');
      const rect = text?.getBoundingClientRect();
      return rect && rect.top > 0 && rect.bottom < innerHeight && text.contains(document.elementFromPoint(rect.left + 4, rect.top + 4));
    }, undefined, { timeout: 4000 });
    await context.setOffline(false);
    await page.waitForFunction(() => navigator.onLine);
    assert.deepEqual(targets, []);
  } finally { await context.close(); }
});

test('saved-card actions use the latest reply text after other cards and composer state change', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  let posted;
  try {
    const page = await context.newPage();
    await context.route('**/*', async route => {
      if (route.request().url().includes('/confirm-share')) { posted = route.request().postDataJSON(); return fulfillPrayerFixture(route, { json: { success: true } }); }
      return mockPrayerApi(route, base);
    });
    await seed(page, [received('first'), received('second')]);
    await page.goto(base + '/pray/?notificationType=PRAY_SHARED&shareId=first');
    const card = page.locator('[data-prayer-id="received-first"]');
    await card.getByRole('textbox').fill('Old reply');
    await page.getByRole('textbox').first().fill('Unrelated composer draft');
    await card.getByRole('textbox').fill('Latest reply');
    await card.getByRole('button', { name: 'Send reply', exact: true }).click();
    await card.getByRole('textbox').waitFor({ state: 'detached' });
    await card.getByText('Latest reply', { exact: true }).waitFor();
    await page.waitForFunction(() => document.querySelector('[data-prayer-id="received-first"] [role="status"]') === null);
    assert.equal(posted.shareId, 'first'); assert.equal(posted.responseWords, 'Latest reply');
    assert.equal(await page.getByRole('textbox').first().inputValue(), 'Unrelated composer draft');
  } finally { await context.close(); }
});

test('large prayer lists remain accessible when IntersectionObserver is unavailable', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  try {
    const page = await context.newPage();
    await context.route('**/*', route => mockPrayerApi(route, base));
    await page.addInitScript(() => { window.IntersectionObserver = undefined; });
    await seed(page, personalPrayers(40)); await page.goto(base + '/pray/');
    await page.locator('[data-prayer-id="personal-0"]').waitFor();
    await reachPrayer(page, 'personal-39');
    await page.locator('[data-prayer-id="personal-39"]').getByText('Personal prayer 39', { exact: true }).waitFor();
  } finally { await context.close(); }
});

test('recording starts, pauses and cancels while waveform code is still loading', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  let release; const pending = new Promise(resolve => { release = resolve; });
  let seen; const started = new Promise(resolve => { seen = resolve; });
  try {
    const page = await context.newPage();
    await context.route('**/*', route => mockPrayerApi(route, base));
    const chunkDir = path.join(root, '_next/static/chunks');
    const chunks = new Set(fs.readdirSync(chunkDir).filter(name => name.endsWith('.js') && fs.readFileSync(path.join(chunkDir, name), 'utf8').includes('continuousWaveformDuration')));
    assert.ok(chunks.size > 0);
    await context.route('**/_next/static/chunks/*.js', async route => {
      if (chunks.has(path.basename(new URL(route.request().url()).pathname))) { seen(); await pending; }
      await route.continue().catch(() => {});
    });
    await page.addInitScript(() => {
      window.__micCalls = 0;
      navigator.mediaDevices.getUserMedia = async () => {
        window.__micCalls++;
        const audio = new AudioContext(), tone = audio.createOscillator(), destination = audio.createMediaStreamDestination();
        tone.connect(destination); tone.start(); await audio.resume();
        window.__fakeMicStream = destination.stream;
        return destination.stream;
      };
      const Recorder = window.MediaRecorder;
      window.MediaRecorder = class extends Recorder {
        constructor(...args) { super(...args); window.__prayerRecorder = this; }
      };
    });
    await seed(page, []); await page.goto(base + '/');
    await page.getByRole('button', { name: 'Record voice', exact: true }).click();
    await started;
    assert.equal(await page.evaluate(() => window.__prayerRecorder.state), 'recording');
    await page.getByRole('button', { name: 'Pause recording', exact: true }).click();
    assert.equal(await page.evaluate(() => window.__prayerRecorder.state), 'paused');
    await page.getByRole('button', { name: 'Discard recording', exact: true }).click();
    await page.waitForFunction(() => window.__prayerRecorder.state === 'inactive' && window.__fakeMicStream.getTracks().every(track => track.readyState === 'ended'));
    release();
    await page.getByRole('button', { name: 'Record voice', exact: true }).waitFor();
    assert.equal(await page.evaluate(() => window.__micCalls), 1);
  } finally { release(); await context.close(); }
});

test('a live microphone recording survives composer updates and offscreen-card loading', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  try {
    const page = await context.newPage();
    await context.route('**/*', route => mockPrayerApi(route, base));
    await page.addInitScript(() => {
      navigator.mediaDevices.getUserMedia = async () => {
        const context = new AudioContext();
        const tone = context.createOscillator(), destination = context.createMediaStreamDestination();
        tone.connect(destination); tone.start(); await context.resume();
        window.__fakeMicStream = destination.stream;
        return destination.stream;
      };
      const Recorder = window.MediaRecorder;
      window.MediaRecorder = class extends Recorder {
        constructor(...args) { super(...args); window.__prayerRecorder = this; }
      };
    });
    await seed(page, personalPrayers(200)); await page.goto(base + '/pray/');
    await page.getByRole('button', { name: 'Record voice', exact: true }).click();
    await page.getByRole('button', { name: 'Discard recording', exact: true }).waitFor();
    await page.getByRole('textbox').first().fill('Draft written while recording');
    // A trusted user scroll remains allowed while typing; the app intentionally
    // blocks programmatic scroll jumps while the prayer input is focused.
    await reachPrayer(page, 'personal-199');
    await page.locator('[data-prayer-id="personal-199"]').getByText('Personal prayer 199', { exact: true }).waitFor();
    assert.equal(await page.evaluate(() => window.__prayerRecorder.state), 'recording');
    await page.getByRole('button', { name: 'Pause recording', exact: true }).click();
    assert.equal(await page.evaluate(() => window.__prayerRecorder.state), 'paused');
    await page.getByRole('button', { name: 'Resume recording', exact: true }).click();
    assert.equal(await page.evaluate(() => window.__prayerRecorder.state), 'recording');
    await page.getByRole('button', { name: 'Discard recording', exact: true }).click();
    await page.waitForFunction(() => window.__prayerRecorder.state === 'inactive' && window.__fakeMicStream.getTracks().every(track => track.readyState === 'ended'));
  } finally { await context.close(); }
});

test('long prayer lists retain audio playback while offscreen and while the composer changes', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  try {
    const page = await context.newPage();
    await context.route('**/*', route => route.request().url().startsWith(base) ? route.continue()
      : fulfillPrayerFixture(route, { json: { user: { username: 'tester', prayTime: [] }, inbox: [], updates: [], friends: [] } }));
    const prayers = personalPrayers(200);
    await seed(page, prayers);
    await page.evaluate(async () => {
      const bytes = new ArrayBuffer(44 + 8000 * 60 * 2), view = new DataView(bytes);
      const text = (offset, value) => { for (let i = 0; i < value.length; i++) view.setUint8(offset + i, value.charCodeAt(i)); };
      text(0, 'RIFF'); view.setUint32(4, bytes.byteLength - 8, true); text(8, 'WAVE'); text(12, 'fmt ');
      view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
      view.setUint32(24, 8000, true); view.setUint32(28, 16000, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
      text(36, 'data'); view.setUint32(40, bytes.byteLength - 44, true);
      const db = await new Promise(resolve => { const req = indexedDB.open('my_prays', 2); req.onsuccess = () => resolve(req.result); });
      const index = await new Promise(resolve => { const req = db.transaction('keyvaluepairs').objectStore('keyvaluepairs').get('index'); req.onsuccess = () => resolve(req.result); });
      index.recordings['personal-0'] = [{ id: 'test-audio', ext: 'wav', mimeType: 'audio/wav', duration: 60, blockType: 'general', sectionIndex: 0 }];
      await new Promise(resolve => { const tx = db.transaction('keyvaluepairs', 'readwrite'); const store = tx.objectStore('keyvaluepairs'); store.put(index, 'index'); store.put(new Blob([bytes], { type: 'audio/wav' }), 'audio_test-audio'); tx.oncomplete = resolve; });
      db.close();
    });
    await page.addInitScript(() => {
      const play = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function () { window.__playingPrayerAudio = this; return play.call(this); };
    });
    await page.goto(base + '/pray/');
    const first = page.locator('[data-prayer-id="personal-0"]');
    await page.locator('[data-prayer-row="personal-0"]').scrollIntoViewIfNeeded();
    await first.getByRole('button', { name: 'Play', exact: true }).click();
    await first.getByRole('button', { name: 'Pause', exact: true }).waitFor();
    await page.evaluate(() => { window.__firstPrayerCard = document.querySelector('[data-prayer-id="personal-0"]'); document.activeElement.blur(); });
    await reachPrayer(page, 'personal-199');
    await page.locator('[data-prayer-id="personal-199"]').getByText('Personal prayer 199', { exact: true }).waitFor();
    assert.equal(await page.evaluate(() => !window.__firstPrayerCard.isConnected && !window.__playingPrayerAudio.paused), true);
    await page.getByRole('textbox').first().fill('Composer draft stays separate');
    assert.equal(await page.evaluate(() => !window.__playingPrayerAudio.paused), true);
    await page.evaluate(() => document.activeElement.blur());
    await page.mouse.wheel(0, -100000);
    await first.scrollIntoViewIfNeeded();
    await first.getByRole('button', { name: 'Pause', exact: true }).click();
    await page.waitForFunction(() => window.__playingPrayerAudio.paused);
  } finally { await context.close(); }
});

test('Journal defers delivery, Circle retries only failed or invalidated streams', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const calls = { inbox: 0, replies: 0 };
  try {
    const page = await context.newPage();
    await context.route('**/*', route => {
      const url = new URL(route.request().url());
      const kind = url.searchParams.get('kind');
      if (url.pathname.includes('/pray-time/') && kind) {
        if (kind in calls) calls[kind]++;
        const status = kind === 'replies' && calls.replies === 1 ? 503 : 200;
        return route.fulfill({ status, json: { protocol: 2, items: [], nextCursor: null } });
      }
      return mockPrayerApi(route, base);
    });
    await seed(page, [...personalPrayers(1), received('cached')]);
    await page.goto(base + '/pray/');
    const circle = page.getByRole('button', { name: /^Prayer Circle/ });
    const journal = page.getByRole('button', { name: 'My Journal', exact: true });
    const open = () => circle.click();
    const push = type => page.evaluate(type => window.dispatchEvent(new CustomEvent('taspe7:prayer-push', { detail: { type } })), type);
    await page.locator('[data-prayer-id="personal-0"]').waitFor();
    await push('PRAY_SHARED');
    assert.deepEqual(calls, { inbox: 0, replies: 0 });
    await open();
    await page.locator('[data-prayer-id="received-cached"]').waitFor();
    await page.waitForTimeout(250);
    assert.deepEqual(calls, { inbox: 1, replies: 1 });
    await journal.click(); await open(); await page.waitForTimeout(250);
    assert.deepEqual(calls, { inbox: 1, replies: 2 });
    await journal.click(); await push('PRAY_SHARED');
    assert.deepEqual(calls, { inbox: 1, replies: 2 });
    await open(); await page.waitForTimeout(250);
    assert.deepEqual(calls, { inbox: 2, replies: 2 });
    await journal.click(); await open(); await page.waitForTimeout(250);
    assert.deepEqual(calls, { inbox: 2, replies: 2 });
  } finally { await context.close(); }
});

test('prayer circle orders latest activity, distinguishes new replies, and persists read state', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  try {
    const page = await context.newPage();
    const errors = []; page.on('pageerror', error => errors.push(error.message));
    await context.route('**/*', route => mockPrayerApi(route, base));
    const oldPending = { ...received('old'), date: '2026-10-01T10:00:00Z' };
    const newPrayer = { ...received('new'), date: '2026-10-20T10:00:00Z' };
    const reply = { ...sent, date: '2026-09-01T10:00:00Z', sharedWith: { ...sent.sharedWith, status: 'confirmed', respondedAt: '2026-10-22T10:00:00Z', responseWords: 'Praying with you today', seenActivityBy: {} } };
    await seed(page, [oldPending, reply, newPrayer]);
    await page.goto(base + '/pray/');
    await page.getByRole('button', { name: /^Prayer Circle/ }).click();
    assert.deepEqual(await page.locator('[data-prayer-row]').evaluateAll(rows => rows.map(row => row.dataset.prayerRow)), ['sent-789', 'received-new', 'received-old']);
    const card = page.locator('[data-prayer-id="sent-789"]');
    await card.getByText('New reply', { exact: true }).waitFor();
    assert.equal(await page.getByRole('button', { name: 'Edit Note', exact: true }).count(), 0);
    assert.equal(await card.locator('time').getAttribute('datetime'), '2026-09-01T10:00:00.000Z');
    await card.getByText('Sent to @friend', { exact: true }).click();
    await card.getByText('Praying with you today', { exact: true }).last().scrollIntoViewIfNeeded();
    await page.waitForFunction(() => document.querySelector('[data-prayer-id="sent-789"]')?.dataset.prayerUnread === 'false');
    const filters = page.getByRole('group', { name: 'Prayer Circle' });
    await filters.getByRole('button', { name: /^Unread/ }).click();
    const incoming = page.locator('[data-prayer-id="received-new"]');
    await incoming.getByText('New prayer', { exact: true }).waitFor();
    await incoming.getByText('@friend', { exact: true }).click();
    await incoming.getByRole('textbox').fill('My reply draft');
    await page.waitForFunction(() => document.querySelector('[data-prayer-id="received-new"]')?.dataset.prayerUnread === 'false');
    assert.equal(await incoming.getByRole('textbox').inputValue(), 'My reply draft', 'reading an Unread result must not remove the reply composer');
    assert.equal(await incoming.getByText('Awaiting your reply', { exact: true }).count(), 0);
    assert.equal(await incoming.locator('time').count(), 1);
    assert.equal(await incoming.locator('time').getAttribute('datetime'), '2026-10-20T10:00:00.000Z');
    assert.equal(await incoming.getByText(/Original prayer/).count(), 0);
    await page.reload();
    await page.getByRole('button', { name: /^Prayer Circle/ }).click();
    assert.equal(await page.locator('[data-prayer-id="sent-789"]').getAttribute('data-prayer-unread'), 'false');
    assert.equal(await page.locator('[data-prayer-id="received-new"]').getAttribute('data-prayer-unread'), 'false');
    assert.equal(await page.locator('[data-prayer-id="received-old"]').getAttribute('data-prayer-unread'), 'true');
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});

test('prayer circle defers new activity while typing on a throttled CPU and keeps offscreen cards lightweight', async t => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  let inbox = [];
  try {
    const page = await context.newPage();
    await context.route('**/*', route => new URL(route.request().url()).pathname.endsWith('/pray-time/inbox') ? fulfillPrayerFixture(route, { json: { inbox } }) : mockPrayerApi(route, base));
    await seed(page, Array.from({ length: 300 }, (_, i) => ({ ...received(String(i)), date: '2026-10-01T10:00:00Z' })));
    const session = await context.newCDPSession(page);
    await session.send('Emulation.setCPUThrottlingRate', { rate: 6 });
    await page.goto(base + '/pray/');
    await page.getByRole('button', { name: /^Prayer Circle/ }).click();
    assert.equal(await page.locator('[data-prayer-list]').getAttribute('data-loaded-prayers'), '10');
    t.diagnostic(`300 prayers at 6× CPU throttling: ${await page.locator('[data-prayer-id]').count()} mounted cards initially`);
    assert.ok(await page.locator('[data-prayer-id]').count() < 30);
    const first = page.locator('[data-prayer-id="received-0"]');
    await first.getByText('@friend', { exact: true }).click();
    await first.getByRole('textbox').fill('Keep this response while new prayers arrive');
    await page.waitForFunction(() => document.querySelector('[data-prayer-id="received-0"]')?.dataset.prayerUnread === 'false');
    await page.evaluate(() => { window.__existingPrayer = document.querySelector('[data-prayer-id="received-0"]'); window.__beforeUpdateScroll = scrollY; });
    inbox = [{ shareId: 'live', words: 'Newly delivered prayer', senderUsername: 'mary', date: '2026-10-23T10:00:00Z' }];
    await page.evaluate(() => window.dispatchEvent(new Event('taspe7:prayer-push')));
    const updates = page.getByRole('button', { name: 'View new updates: 1', exact: true });
    await updates.waitFor();
    assert.equal(await page.locator('[data-prayer-row="received-live"]').count(), 0);
    assert.equal(await first.getByRole('textbox').inputValue(), 'Keep this response while new prayers arrive');
    assert.equal(await page.evaluate(() => window.__existingPrayer === document.querySelector('[data-prayer-id="received-0"]')), true);
    assert.ok(await page.evaluate(() => Math.abs(scrollY - window.__beforeUpdateScroll)) < 3, 'background activity must preserve scroll position');
    await updates.click();
    await page.locator('[data-prayer-id="received-live"]').getByText('New prayer', { exact: true }).waitFor();
    assert.equal(await page.locator('[data-prayer-row]').first().getAttribute('data-prayer-row'), 'received-live');
    assert.equal(await first.getByRole('textbox').inputValue(), 'Keep this response while new prayers arrive');
    await page.evaluate(() => {
      window.__circleMutations = 0; window.__indexWrites = 0;
      const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (...args) { if (this.transaction.db.name === 'my_prays' && args[1] === 'index') window.__indexWrites++; return put.apply(this, args); };
      new MutationObserver(records => { window.__circleMutations += records.length; }).observe(document.querySelector('[data-prayer-id="received-0"]'), { childList: true, subtree: true, attributes: true, characterData: true });
    });
    await page.evaluate(() => window.dispatchEvent(new Event('taspe7:prayer-push')));
    await page.waitForTimeout(800);
    assert.equal(await page.evaluate(() => window.__indexWrites), 0, 'duplicate delivery must not rewrite the prayer index');
    assert.equal(await page.evaluate(() => window.__circleMutations), 0, 'unchanged cards must not mutate during duplicate sync');
  } finally { await context.close(); }
});

test('reply love toggles from a sent prayer and its notification opens the friend reply', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const respondedAt = '2026-12-01T12:00:00.000Z';
  const writes = [];
  let loved = false;
  try {
    const page = await context.newPage();
    await context.route('**/*', route => {
      const request = route.request();
      const pathname = new URL(request.url()).pathname;
      if (!pathname.endsWith('/reply-love')) return mockPrayerApi(route, base);
      const headers = {
        'access-control-allow-origin': '*', 'access-control-allow-headers': '*',
        'access-control-allow-methods': 'GET, PUT, OPTIONS',
      };
      if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
      const canReact = pathname.includes('/789/');
      if (request.method() === 'PUT') {
        const body = request.postDataJSON();
        writes.push(body);
        loved = body.loved;
      }
      return route.fulfill({ headers, json: { loved: canReact ? loved : true, respondedAt, canReact } });
    });
    const friendPrayer = received('reply-loved');
    friendPrayer.sharedFrom = { ...friendPrayer.sharedFrom, status: 'confirmed',
      responseWords: 'My reply to the friend', respondedAt };
    await seed(page, [friendPrayer, { ...sent, sharedWith: { ...sent.sharedWith, status: 'confirmed',
      responseWords: 'My friend replied', respondedAt } }], { controlledNavigation: true });
    await page.goto(base + '/pray/?notificationType=PRAY_CONFIRMED&shareId=789');
    const outgoing = page.locator('[data-prayer-id="sent-789"]');
    await outgoing.getByRole('button', { name: 'Love this reply' }).click();
    const lovedButton = outgoing.getByRole('button', { name: 'Remove love' });
    await lovedButton.waitFor();
    await page.waitForFunction(() => Array.from(document.querySelectorAll('button')).some(
      button => button.getAttribute('aria-label') === 'Remove love' && !button.disabled));
    assert.equal(await lovedButton.getAttribute('aria-pressed'), 'true');
    assert.equal(await lovedButton.locator('svg').getAttribute('fill'), 'currentColor');
    await lovedButton.click();
    await page.waitForFunction(() => Array.from(document.querySelectorAll('button')).some(
      button => button.getAttribute('aria-label') === 'Love this reply' && !button.disabled));
    assert.deepEqual(writes, [{ loved: true, respondedAt }, { loved: false, respondedAt }]);

    await page.evaluate(() => window.dispatchEvent(new CustomEvent('taspe7:open-prayer', {
      cancelable: true, detail: { href: '/pray/?notificationType=PRAY_REPLY_LOVED&shareId=reply-loved' },
    })));
    const incoming = page.locator('[data-prayer-id="received-reply-loved"]');
    await incoming.locator('[data-prayer-reply-text]').filter({ hasText: 'My reply to the friend' }).waitFor();
    await incoming.getByRole('img', { name: 'Your reply was loved' }).waitFor();
    assert.equal(await incoming.getByRole('button', { name: 'Remove love' }).count(), 0);
  } finally { await context.close(); }
});

test('prayer circle reply notification waits for its payload before opening the sent prayer', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  let release, requested, waitForReply = false;
  const payload = new Promise(resolve => { release = resolve; });
  const requestStarted = new Promise(resolve => { requested = resolve; });
  try {
    const page = await context.newPage();
    await context.route('**/*', async route => {
      if (new URL(route.request().url()).pathname.endsWith('/pray-time/sent-updates') && waitForReply) {
        requested(); await payload;
        return fulfillPrayerFixture(route, { json: { updates: [{ shareId: '789', recipientId: 'friend', responseWords: 'Delayed reply', respondedAt: '2026-10-23T10:00:00Z' }] } });
      }
      return mockPrayerApi(route, base);
    });
    await seed(page, [{ ...sent, date: '2026-10-01T10:00:00Z' }]);
    await page.goto(base + '/pray/');
    await page.getByRole('button', { name: 'Save Note', exact: true }).waitFor();
    waitForReply = true;
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('taspe7:open-prayer', { detail: { href: '/pray/?notificationType=PRAY_CONFIRMED&shareId=789' }, cancelable: true })));
    await requestStarted;
    const card = page.locator('[data-prayer-id="sent-789"]');
    assert.equal(await card.getByText('Sent prayer', { exact: true }).count(), 0, 'old content stays closed while the reply is loading');
    release();
    await card.getByText('Delayed reply', { exact: true }).last().waitFor();
    await card.getByText('Delayed reply', { exact: true }).last().scrollIntoViewIfNeeded();
    await page.waitForFunction(() => document.querySelector('[data-prayer-id="sent-789"]')?.dataset.prayerUnread === 'false');
  } finally { release(); await context.close(); }
});

test('prayer circle retains playing audio when updates are revealed and cards reorder', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  let inbox = [];
  try {
    const page = await context.newPage();
    await context.route('**/*', route => new URL(route.request().url()).pathname.endsWith('/pray-time/inbox') ? fulfillPrayerFixture(route, { json: { inbox } }) : mockPrayerApi(route, base));
    await seed(page, [{ ...received('audio'), date: '2026-10-01T10:00:00Z' }]);
    await page.evaluate(async () => {
      const bytes = new ArrayBuffer(44 + 8000 * 60 * 2), view = new DataView(bytes);
      const text = (offset, value) => { for (let i = 0; i < value.length; i++) view.setUint8(offset + i, value.charCodeAt(i)); };
      text(0, 'RIFF'); view.setUint32(4, bytes.byteLength - 8, true); text(8, 'WAVE'); text(12, 'fmt ');
      view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
      view.setUint32(24, 8000, true); view.setUint32(28, 16000, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
      text(36, 'data'); view.setUint32(40, bytes.byteLength - 44, true);
      const db = await new Promise(resolve => { const req = indexedDB.open('my_prays', 2); req.onsuccess = () => resolve(req.result); });
      const index = await new Promise(resolve => { const req = db.transaction('keyvaluepairs').objectStore('keyvaluepairs').get('index'); req.onsuccess = () => resolve(req.result); });
      index.recordings['received-audio'] = [{ id: 'circle-audio', ext: 'wav', mimeType: 'audio/wav', duration: 60, blockType: 'general', sectionIndex: 0 }];
      await new Promise(resolve => { const tx = db.transaction('keyvaluepairs', 'readwrite'); const store = tx.objectStore('keyvaluepairs'); store.put(index, 'index'); store.put(new Blob([bytes], { type: 'audio/wav' }), 'audio_circle-audio'); tx.oncomplete = resolve; });
      db.close();
    });
    await page.addInitScript(() => {
      const play = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function () { window.__circleAudio = this; return play.call(this); };
    });
    await page.goto(base + '/pray/?notificationType=PRAY_SHARED&shareId=audio');
    const first = page.locator('[data-prayer-id="received-audio"]');
    await first.getByRole('button', { name: 'Play', exact: true }).click();
    await first.getByRole('button', { name: 'Pause', exact: true }).waitFor();
    await page.waitForFunction(() => document.querySelector('[data-prayer-id="received-audio"]')?.dataset.prayerUnread === 'false');
    await page.evaluate(() => { window.__audioCard = document.querySelector('[data-prayer-id="received-audio"]'); });
    const wav = Buffer.alloc(44 + 16000);
    wav.write('RIFF', 0); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8);
    wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
    wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(16000, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
    wav.write('data', 36); wav.writeUInt32LE(16000, 40);
    inbox = [{ shareId: 'newer', words: 'New prayer while listening', senderUsername: 'mary', date: '2026-10-23T10:00:00Z',
      recordings: [{ id: 'incoming-clip', mimeType: 'audio/wav', ext: 'wav', duration: 1, data: wav.toString('base64') }] }];
    await page.evaluate(() => window.dispatchEvent(new Event('taspe7:prayer-push')));
    await page.getByRole('button', { name: 'View new updates: 1', exact: true }).click();
    await page.locator('[data-prayer-id="received-newer"]').waitFor();
    await page.locator('[data-prayer-id="received-newer"]').getByText('@mary', { exact: true }).click();
    await page.locator('[data-prayer-id="received-newer"]').getByRole('button', { name: 'Play', exact: true }).waitFor();
    assert.equal(await page.evaluate(() => !window.__circleAudio.paused), true, 'playback survives even if the reordered card leaves the buffer');
    assert.equal(await page.locator('[data-prayer-row]').first().getAttribute('data-prayer-row'), 'received-newer');
  } finally { await context.close(); }
});

test('prayer circle labels and cards fit narrow screens in light/dark English and Arabic', async t => {
  const context = await browser.newContext({ viewport: { width: 320, height: 740 } });
  try {
    const page = await context.newPage();
    await context.route('**/*', route => mockPrayerApi(route, base));
    await seed(page, [received('layout'), { ...sent, sharedWith: { ...sent.sharedWith, status: 'confirmed', respondedAt: '2026-10-23T10:00:00Z', responseWords: 'May God give you peace today', seenActivityBy: {} } }]);
    for (const theme of ['light', 'dark']) for (const language of ['en', 'ar']) {
      await page.setViewportSize({ width: 320, height: 740 });
      await page.evaluate(({ theme, language }) => { localStorage.setItem('taspe7_theme', theme); localStorage.setItem('app-language', language); }, { theme, language });
      await page.goto(base + '/pray/');
      await page.getByRole('button', { name: language === 'ar' ? /دائرة الصلاة/ : /^Prayer Circle/ }).click();
      const filters = page.getByRole('group', { name: language === 'ar' ? 'دائرة الصلاة' : 'Prayer Circle' });
      await filters.waitFor();
      await filters.evaluate(el => el.scrollIntoView({ block: 'start' }));
      const screenshot = path.join(require('node:os').tmpdir(), `wasla-prayer-circle-${theme}-${language}.png`);
      await page.screenshot({ path: screenshot });
      t.diagnostic(screenshot);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      assert.equal(await page.locator('[data-prayer-id]').evaluateAll(cards => cards.every(card => card.scrollWidth <= card.clientWidth)), true);
      for (const width of [280, 320, 390, 768, 1280]) {
        await page.setViewportSize({ width, height: 740 });
        assert.equal(await filters.evaluate(el => {
          const bounds = el.getBoundingClientRect();
          return el.scrollWidth <= el.clientWidth && Array.from(el.querySelectorAll('button')).every(button => {
            const rect = button.getBoundingClientRect();
            return rect.left >= bounds.left && rect.right <= bounds.right && rect.top >= bounds.top && rect.bottom <= bounds.bottom;
          });
        }), true, `All filters must fit without horizontal scrolling at ${width}px (${theme}, ${language})`);
      }
    }
  } finally { await context.close(); }
});

async function seed(page, prayers, { controlledNavigation = false } = {}) {
  if (controlledNavigation) await page.addInitScript(() => Object.defineProperty(navigator.serviceWorker, 'controller', {
    configurable: true, value: { scriptURL: '/sw.js?v=navigation-v2' },
  }));
  await page.goto(base + '/__seed');
  await page.evaluate(async ({ prayers, version }) => {
    for (const [key, value] of Object.entries({ 'app-language': 'en', user_Taspe7_Token: 'test-token', user_Taspe7_ID: 'tester', user_Taspe7_Username: 'tester', wasla_splash_version: version, wasla_intro_last_time: String(Date.now()) })) localStorage.setItem(key, value);
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('my_prays', 2);
      request.onupgradeneeded = () => request.result.createObjectStore('keyvaluepairs');
      request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error);
    });
    await new Promise((resolve, reject) => {
      const tx = db.transaction('keyvaluepairs', 'readwrite');
      tx.objectStore('keyvaluepairs').put({ version: 1, recordings: {}, pendingWords: {}, guestPrays: prayers }, 'index');
      tx.oncomplete = resolve; tx.onerror = () => reject(tx.error);
    });
    db.close();
  }, { prayers, version });
}

test('native backup settings save intervals and manual progress continues after closing settings', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  try {
    const page = await context.newPage();
    await page.addInitScript(() => {
      window.backupCalls = [];
      window.backupStatus = { state: 'idle', progress: 0, intervalDays: 0 };
      window.CapacitorCustomPlatform = { name: 'ios' };
      const files = new Map();
      window.Capacitor = {
        PluginHeaders: [{ name: 'PrayerBackup', methods: ['configure', 'getStatus', 'runNow', 'suspend', 'setOwner'].map(name => ({ name, rtype: 'promise' })) },
          { name: 'Filesystem', methods: ['readFile', 'writeFile'].map(name => ({ name, rtype: 'promise' })) }],
        nativePromise: async (plugin, method, options) => {
          if (plugin === 'Filesystem') {
            if (method === 'writeFile') { files.set(options.path, options.data); return {}; }
            if (!files.has(options.path)) throw Object.assign(new Error('File does not exist'), { code: 'OS-PLUG-FILE-0008' });
            return { data: files.get(options.path) };
          }
          window.backupCalls.push({ method, options });
          if (method === 'configure') window.backupStatus = { ...window.backupStatus, ...options, nextBackupAt: Date.now() + options.intervalDays * 86400000 };
          if (method === 'runNow') window.backupStatus = { ...window.backupStatus, state: 'running', progress: 57 };
          return window.backupStatus;
        },
      };
    });
    await context.route('**/*', route => {
      if (route.request().url().startsWith(base)) return route.continue();
      if (route.request().url().includes('/backup/drive-accounts')) return fulfillPrayerFixture(route, { json: { accounts: [{ email: 'drive@test', isDefault: true }] } });
      return fulfillPrayerFixture(route, { json: { user: { username: 'tester', prayTime: [] }, inbox: [], updates: [], friends: [] } });
    });
    await seed(page, [], { controlledNavigation: true }); await page.goto(base + '/pray/');
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    const schedule = page.getByRole('group', { name: 'Automatic backup' });
    await schedule.waitFor(); await page.getByText('drive@test', { exact: true }).waitFor();
    for (const days of [7, 14, 30]) {
      await schedule.getByRole('button', { name: /^Automatic backup:/ }).click();
      await schedule.getByRole('menuitemradio', { name: `Every ${days} days`, exact: true }).click();
      await page.waitForFunction(days => JSON.parse(localStorage.getItem('my_prays_schedule_tester') || '{}').intervalDays === days, days);
    }
    const wifi = page.getByRole('switch', { name: 'Wi-Fi only' });
    await wifi.uncheck();
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('my_prays_schedule_tester')).wifiOnly === false);
    await wifi.check();
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('my_prays_schedule_tester')).wifiOnly === true);
    await page.getByRole('button', { name: 'Backup', exact: true }).click();
    await page.waitForFunction(() => window.backupCalls.some(call => call.method === 'runNow'));
    await page.getByText('57%', { exact: true }).waitFor();
    await page.keyboard.press('Escape');
    await schedule.waitFor({ state: 'hidden' });
    assert.equal(await page.evaluate(() => window.backupStatus.state), 'running');
    await page.getByRole('link', { name: 'Friends', exact: true }).click();
    await page.waitForURL(/\/friends\/?$/);
    assert.equal(await page.evaluate(() => window.backupStatus.state), 'running', 'route teardown does not cancel native backup');
    const statusCalls = await page.evaluate(() => window.backupCalls.filter(call => call.method === 'getStatus').length);
    await page.waitForTimeout(1700);
    assert.equal(await page.evaluate(() => window.backupCalls.filter(call => call.method === 'getStatus').length), statusCalls, 'closed settings do not poll native status');
    await page.evaluate(() => { window.backupStatus = { ...window.backupStatus, state: 'complete', progress: 100, lastSuccess: Date.now() }; });
    await page.getByRole('link', { name: 'Pray', exact: true }).click();
    await page.waitForURL(/\/pray\/?$/);
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await page.getByText('Backup completed', { exact: true }).waitFor();
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('my_prays_schedule_tester')).email), 'drive@test');
  } finally { await context.close(); }
});

test('cached cards open while every backend request is stalled; further taps do not reload', async t => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  let release;
  const stalled = new Promise(resolve => { release = resolve; });
  try {
    const page = await context.newPage();
    await context.route('**/*', async route => {
      if (route.request().url().startsWith(base)) return route.continue();
      if (!['fetch', 'xhr'].includes(route.request().resourceType())) return route.abort();
      await stalled;
      await fulfillPrayerFixture(route, { json: {} }).catch(() => {});
    });
    await seed(page, [received('123'), received('456')]);
    const started = performance.now();
    await page.goto(base + '/pray/?notificationType=PRAY_SHARED&shareId=123', { waitUntil: 'domcontentloaded' });
    const card = page.locator('[data-prayer-id="received-123"]');
    await card.getByText('Prayer 123', { exact: true }).waitFor({ state: 'visible', timeout: 5000 });
    t.diagnostic(`Cached document navigation and card opening: ${Math.round(performance.now() - started)} ms on this machine`);
    assert.equal(await page.getByText('Prayer 456', { exact: true }).count(), 0);
    assert.equal(await card.evaluate(el => getComputedStyle(el).outlineStyle), 'none');
    assert.equal(await card.evaluate(el => el === document.activeElement), false);
    const href = page.url();
    const warmStart = performance.now();
    const handled = await page.evaluate(() => !window.dispatchEvent(new CustomEvent('taspe7:open-prayer', {
      detail: { href: '/pray/?notificationType=PRAY_SHARED&shareId=456' }, cancelable: true,
    })));
    assert.equal(handled, true);
    await page.locator('[data-prayer-id="received-456"]').getByText('Prayer 456', { exact: true }).waitFor({ state: 'visible', timeout: 5000 });
    t.diagnostic(`Already mounted page, tap to expanded card: ${Math.round(performance.now() - warmStart)} ms on this machine`);
    assert.equal(page.url(), href);
    await card.locator(':scope > div').first().click();
    await card.getByText('Prayer 123', { exact: true }).waitFor({ state: 'detached' });
    assert.equal(await page.getByText('Opening the prayer from your notification...', { exact: true }).count(), 0);
  } finally { release(); await context.close(); }
});

test('uncached prayers and replies appear before acknowledgement requests finish', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  let release;
  const stalled = new Promise(resolve => { release = resolve; });
  const acknowledged = [];
  try {
    const page = await context.newPage();
    await context.route('**/*', async route => {
      const url = route.request().url();
      if (url.startsWith(base)) return route.continue();
      if (/\/(ack|sent-ack)$/.test(url)) {
        acknowledged.push(route.request().postDataJSON().shareId);
        await stalled;
        return fulfillPrayerFixture(route, { json: {} }).catch(() => {});
      }
      const inbox = ['456', '123'].map(shareId => ({ shareId, words: `Prayer ${shareId}`, senderUsername: 'friend' }));
      const updates = [{ shareId: '789', responseWords: 'New reply', recipientUsername: 'friend' }];
      return fulfillPrayerFixture(route, { json: { user: { username: 'tester', prayTime: [] }, friends: [], inbox, updates } });
    });
    await seed(page, [sent]);
    await page.goto(base + '/pray/?notificationType=PRAY_SHARED&shareId=123');
    await page.locator('[data-prayer-id="received-123"]').getByText('Prayer 123', { exact: true }).waitFor({ state: 'visible', timeout: 5000 });
    await page.waitForFunction(() => document.querySelector('[data-prayer-id="received-456"]'));
    // The selected prayer is processed before earlier unrelated inbox entries.
    assert.equal(acknowledged.filter(id => id !== '789')[0], '123');
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('taspe7:open-prayer', {
      detail: { href: '/pray/?notificationType=PRAY_CONFIRMED&shareId=789' }, cancelable: true,
    })));
    await page.locator('[data-prayer-id="sent-789"]').getByText('New reply', { exact: true }).last().waitFor({ state: 'visible', timeout: 5000 });
  } finally { release(); await context.close(); }
});

test('failed delivery acknowledgements replay after reload without duplicate text or audio', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  let acknowledgements = 0;
  try {
    const page = await context.newPage();
    await context.route('**/*', route => {
      const url = route.request().url();
      if (url.startsWith(base)) return route.continue();
      if (url.endsWith('/pray-time/ack')) { acknowledgements++; return fulfillPrayerFixture(route, { status: 503, json: { success: false } }); }
      const inbox = [{ shareId: 'retry-audio', words: 'Durable before acknowledgement', senderUsername: 'friend', recordings: [{ id: 'retry-clip', ext: 'webm', mimeType: 'audio/webm', data: btoa('fixture-audio') }] }];
      return fulfillPrayerFixture(route, { json: { user: { username: 'tester', prayTime: [] }, inbox, updates: [], friends: [] } });
    });
    await seed(page, []); await page.goto(base + '/pray/?notificationType=PRAY_SHARED&shareId=retry-audio');
    const persisted = () => page.evaluate(async () => {
      const db = await new Promise(resolve => { const request = indexedDB.open('my_prays', 2); request.onsuccess = () => resolve(request.result); });
      const result = await new Promise(resolve => { const request = db.transaction('keyvaluepairs').objectStore('keyvaluepairs').get('index'); request.onsuccess = () => resolve(request.result); });
      db.close(); return result;
    });
    for (let round = 0; round < 2; round++) {
      await page.locator('[data-prayer-id="received-retry-audio"]').waitFor();
      await page.waitForFunction(async () => {
        const db = await new Promise(resolve => { const r = indexedDB.open('my_prays', 2); r.onsuccess = () => resolve(r.result); });
        const clips = await new Promise(resolve => { const r = db.transaction('keyvaluepairs').objectStore('keyvaluepairs').get('index'); r.onsuccess = () => resolve(r.result?.recordings?.['received-retry-audio']); });
        db.close(); return clips?.length === 1;
      });
      const index = await persisted();
      assert.equal(index.guestPrays.filter(p => p._id === 'received-retry-audio').length, 1);
      assert.equal(index.recordings['received-retry-audio'].length, 1);
      if (round === 0) {
        await page.waitForTimeout(100);
        await page.reload();
        await page.getByRole('button', { name: /^Prayer Circle/ }).click();
      }
    }
    await page.waitForTimeout(100); assert.ok(acknowledgements >= 2);
  } finally { await context.close(); }
});

test('a missing notification shows pending feedback, waits offline and resolves an unavailable target', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  let targetRequests = 0;
  try {
    await context.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.searchParams.get('target') === 'gone') {
        targetRequests++;
        await gate;
        return route.fulfill({ json: { protocol: 2, items: [] } });
      }
      return mockPrayerApi(route, base);
    });
    const page = await context.newPage();
    await seed(page, [received('other')]);
    await page.goto(base + '/pray/');
    await page.getByRole('button', { name: /^Prayer Circle/ }).waitFor();
    await context.setOffline(true);
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('taspe7:open-prayer', {
      cancelable: true, detail: { href: '/pray/?notificationType=PRAY_SHARED&shareId=gone' },
    })));
    await page.getByText('Waiting for a connection…', { exact: true }).waitFor();
    assert.equal(targetRequests, 0);
    await context.setOffline(false);
    await page.getByText('Opening message…', { exact: true }).waitFor();
    release();
    await page.getByText('This message is unavailable.', { exact: true }).waitFor();
    assert.equal(targetRequests, 1);
    assert.equal(await page.locator('[data-prayer-id="received-other"]').getByRole('textbox').count(), 0);
  } finally { release(); await context.close(); }
});

test('versioned inbox pages use real workers and open a deep notification before the ordinary queue', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const acknowledgements = [], requests = [];
  try {
    await context.addInitScript(() => {
      const Original = Worker; window.deliveryWorkers = { live: 0, maximum: 0 };
      window.Worker = class extends Original {
        constructor(...args) { super(...args); window.deliveryWorkers.live++; window.deliveryWorkers.maximum = Math.max(window.deliveryWorkers.maximum, window.deliveryWorkers.live); }
        terminate() { window.deliveryWorkers.live--; return super.terminate(); }
      };
    });
    await context.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin === base) return route.continue();
      const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Authorization,Content-Type', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS' };
      if (route.request().method() === 'OPTIONS') return fulfillPrayerFixture(route, { status: 204, headers });
      let json;
      if (url.pathname.endsWith('/pray-time/inbox')) {
        requests.push(Object.fromEntries(url.searchParams));
        if (url.searchParams.get('kind') === 'deletions') json = { protocol: 2, items: [], nextCursor: null };
        else if (url.searchParams.get('target')) json = { protocol: 2, items: [{ shareId: 'paged-20', isAnonymous: true }], nextCursor: null };
        else { const start = Number(url.searchParams.get('cursor') || 0); json = { protocol: 2, items: Array.from({ length: Math.min(10, 21 - start) }, (_, i) => ({ shareId: 'paged-' + (start + i), isAnonymous: true })), nextCursor: start + 10 < 21 ? String(start + 10) : null }; }
      } else if (url.pathname.includes('/inbox/payload/')) {
        const shareId = url.pathname.split('/').pop();
        json = { shareId, words: 'Paged prayer ' + shareId, senderUsername: 'private sender', recordings: [{ id: 'clip-' + shareId, ext: 'webm', data: btoa('recorded bytes') }] };
      } else if (url.pathname.endsWith('/pray-time/sent-updates')) json = { protocol: 2, items: [], nextCursor: null };
      else if (url.pathname.endsWith('/pray-time/ack')) { acknowledgements.push(route.request().postDataJSON().shareId); json = { success: true }; }
      else json = { user: { username: 'tester', prayTime: [] }, friends: [], inbox: [], updates: [] };
      return fulfillPrayerFixture(route, { headers, json });
    });
    const page = await context.newPage(); await seed(page, []);
    await page.goto(base + '/pray/?notificationType=PRAY_SHARED&shareId=paged-20');
    await page.locator('[data-prayer-id="received-paged-20"]').waitFor({ state: 'attached', timeout: 15000 }).catch(async error => {
      const cards = await page.locator('[data-prayer-id]').evaluateAll(nodes => nodes.map(node => node.dataset.prayerId));
      throw new Error('Deep target unavailable: '+JSON.stringify({requests, acknowledgements, cards}), { cause: error });
    });
    await page.waitForFunction(async () => {
      const db = await new Promise(resolve => { const r = indexedDB.open('my_prays', 2); r.onsuccess = () => resolve(r.result); });
      const count = await new Promise(resolve => { const r = db.transaction('keyvaluepairs').objectStore('keyvaluepairs').get('index'); r.onsuccess = () => resolve(Object.keys(r.result?.recordings || {}).length); });
      db.close(); return count === 21 && window.deliveryWorkers.live === 0;
    }, null, { timeout: 15000 });
    for (let attempt = 0; attempt < 100 && !requests.some(request => request.cursor === '20'); attempt++) await page.waitForTimeout(50);
    assert.ok(requests.some(request => request.cursor === '20'));
    await page.locator('[data-prayer-id="received-paged-20"]').waitFor({ state: 'visible', timeout: 3000 });
    assert.ok(acknowledgements.indexOf('paged-20') < acknowledgements.indexOf('paged-19'));
    assert.ok(await page.evaluate(() => window.deliveryWorkers.maximum <= 2));
    assert.equal(await page.getByText('@private sender', { exact: true }).count(), 0);
  } finally { await context.close(); }
});

const { seedFriendCache } = require('./helpers/friend-cache.cjs');
const aliceId = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const bobId = 'bbbbbbbbbbbbbbbbbbbbbbbb';
const friendViewerId = 'dddddddddddddddddddddddd';
const requestRow = person => ({ _id: 'cccccccccccccccccccccccc', from: person });
const incomingUrl = url => url.endsWith('/friend-requests?kind=incoming');
async function seedFriends(page, cache) {
  await seed(page, []);
  await page.evaluate(id => localStorage.setItem('user_Taspe7_ID', id), friendViewerId);
  await page.evaluate(seedFriendCache, { ...cache, ownerId: friendViewerId });
}

for (const engine of ['chromium', 'webkit']) test(`${engine}: Friends keeps a deep reading anchor while reconciling only the required cursor pages`, async t => {
  const runner = engine === 'webkit' ? await require('playwright').webkit.launch() : browser;
  if (runner !== browser) t.after(() => runner.close());
  const context = await runner.newContext({ serviceWorkers: 'block', viewport: { width: 390, height: 844 } });
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    const id = value => value.toString(16).padStart(24, '0');
    const makeRow = value => ({ _id: id(9000 - value), from: { _id: id(value), Name: 'Sender ' + value } });
    let rows = Array.from({ length: 100 }, (_, index) => makeRow(index + 1));
    let summaryReads = 0;
    const cursors = [];
    await context.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.origin === base) return route.continue();
      const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type, cache-control, pragma', 'access-control-allow-methods': 'GET, POST, OPTIONS' };
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
      if (url.pathname.endsWith('/friends-summary')) {
        summaryReads++;
        return route.fulfill({ headers, json: { incoming: rows.length, outgoing: 0, friends: 0 } });
      }
      if (url.pathname.endsWith('/friend-requests') && url.searchParams.get('kind') === 'incoming') {
        const cursor = url.searchParams.get('cursor');
        const start = cursor ? rows.findIndex(row => row._id === cursor) + 1 : 0;
        const items = rows.slice(start, start + 10);
        cursors.push(start);
        return route.fulfill({ headers, json: { items, total: rows.length, nextCursor: start + 10 < rows.length ? items.at(-1)._id : null } });
      }
      return fulfillPrayerFixture(route, { headers, json: { items: [], nextCursor: null, changes: [], cursor: '1', user: { _id: friendViewerId, username: 'fixture' } } });
    });
    await seedFriends(page, { friends: [], incomingRequests: rows });
    await page.goto(base + '/friends/');
    const target = page.locator('[data-friend-id="' + id(75) + '"]');
    await target.waitFor({ state: 'attached' });
    await page.waitForFunction(() => document.querySelectorAll('[data-pending-page="incoming"]').length === 90);
    assert.deepEqual(cursors, [0]);
    await target.evaluate(row => row.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await page.waitForFunction(() => document.querySelectorAll('[data-pending-page="incoming"]').length <= 20);
    const top = await target.evaluate(row => row.getBoundingClientRect().top);
    cursors.length = 0;
    rows = [makeRow(0), ...rows];
    await page.evaluate(() => window.dispatchEvent(new Event('taspe7:friends-push')));
    await page.getByText('Incoming requests (101)', { exact: true }).waitFor();
    await page.waitForFunction(() => {
      const count = document.querySelectorAll('[data-pending-page="incoming"]').length;
      return count > 0 && count <= 21 && !document.body.innerText.includes('Loading people');
    });
    assert.ok(cursors.includes(70) && !cursors.includes(90), JSON.stringify(cursors));
    assert.ok(Math.abs(await target.evaluate(row => row.getBoundingClientRect().top) - top) <= 2, 'The same user should remain at the same viewport offset');
    assert.equal(summaryReads, 2);
    const before = cursors.length;
    await page.evaluate(() => {
      window.dispatchEvent(new Event('online'));
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await page.waitForTimeout(150);
    assert.equal(summaryReads, 2);
    assert.equal(cursors.length, before);
  } finally { await context.close(); }
});
test('friend notifications select the right cached section with a stalled backend and no warm-page reload', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  let release;
  const stalled = new Promise(resolve => { release = resolve; });
  const fetched = [];
  try {
    const page = await context.newPage();
    await context.route('**/*', async route => {
      const url = route.request().url();
      if (url.startsWith(base)) return route.continue();
      if (!['fetch', 'xhr'].includes(route.request().resourceType())) return route.abort();
      fetched.push(url); await stalled;
      return fulfillPrayerFixture(route, { json: {} }).catch(() => {});
    });
    await seedFriends(page, { friends: [{ _id: aliceId, Name: 'Alice', username: 'alice' }],
      incomingRequests: [{ _id: 'cccccccccccccccccccccccc', from: { _id: bobId, Name: 'Bob', username: 'bob' } }], outgoingRequests: [] });
    await page.goto(base + '/friends/?notificationType=FRIEND_REQUEST_ACCEPTED&actorId=' + aliceId, { waitUntil: 'domcontentloaded' });
    await page.locator(`[data-friend-id="${aliceId}"]`).getByText('Alice', { exact: true }).waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await page.locator('[data-page-skeleton="friends"]').count(), 0);
    const href = page.url();
    const handled = await page.evaluate(id => !window.dispatchEvent(new CustomEvent('taspe7:open-friends', {
      detail: { href: '/friends/?notificationType=FRIEND_REQUEST_RECEIVED&actorId=' + id }, cancelable: true,
    })), bobId);
    assert.equal(handled, true);
    const row = page.locator(`[data-friend-id="${bobId}"]`);
    await row.getByRole('button', { name: 'Accept', exact: true }).waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await row.evaluate(el => getComputedStyle(el).outlineStyle), 'none');
    assert.equal(page.url(), href);
    assert.ok(fetched.some(incomingUrl), 'Opening the incoming notification should also revalidate the cached list');
  } finally { release(); await context.close(); }
});

test('a new incoming request appears before a slow friends-list response completes', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  let release;
  const stalled = new Promise(resolve => { release = resolve; });
  let requests = 0;
  try {
    const page = await context.newPage();
    await context.route('**/*', async route => {
      const url = route.request().url();
      if (url.startsWith(base)) return route.continue();
      if (!['fetch', 'xhr'].includes(route.request().resourceType())) return route.abort();
      if (url.includes('/friends-directory/sync?')) { await stalled; return fulfillPrayerFixture(route, { json: { changes: [], cursor: '1', hasMore: false } }).catch(() => {}); }
      if (incomingUrl(url)) {
        requests++;
        return fulfillPrayerFixture(route, { json: { items: [requestRow({ _id: requests === 1 ? aliceId : bobId, Name: 'New Friend', username: 'newfriend' })], total: 1, nextCursor: null } });
      }
      return fulfillPrayerFixture(route, { json: { user: { username: 'tester' } } });
    });
    await seedFriends(page, { friends: [], incomingRequests: [], outgoingRequests: [] });
    const directoryStarted = page.waitForRequest(request => request.method() === 'GET' && request.url().includes('/friends-directory/sync?'), { timeout: 5000 });
    await page.goto(base + '/friends/', { waitUntil: 'domcontentloaded' });
    await directoryStarted;
    await page.locator(`[data-friend-id="${aliceId}"]`).getByText('New Friend', { exact: true }).waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await page.locator('[data-page-skeleton="friends"]').count(), 0);
    await page.evaluate(() => window.dispatchEvent(new Event('taspe7:friends-push')));
    await page.locator(`[data-friend-id="${bobId}"]`).getByText('New Friend', { exact: true }).waitFor({ state: 'visible', timeout: 5000 });
  } finally { release(); await context.close(); }
});

test('concurrent accepts preserve the confirmed friend, request badge and note access', async () => {
  const context = await browser.newContext({serviceWorkers: 'block', viewport: {width:390,height:844}});
  let releaseAlice;
  const held = new Promise(resolve => {releaseAlice = resolve;});
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    const alice = {_id:aliceId,username:'alice',Name:'Alice'};
    const bob = {_id:bobId,username:'bob',Name:'Bob'};
    let incoming = [requestRow(alice),{_id:'eeeeeeeeeeeeeeeeeeeeeeee',from:bob}];
    let bobAccepted = false, reads = 0;
    await context.route('**/*',async route=>{
      const url = new URL(route.request().url());
      if (url.origin === base) return route.continue();
      const reply = json => route.fulfill({json});
      if (route.request().method()==='OPTIONS') return route.fulfill({status:204});
      if (url.pathname.endsWith('/accept/'+aliceId)) {
        await held;
        return route.fulfill({status:403,json:{msg:'Alice request rejected'}});
      }
      if (url.pathname.endsWith('/accept/'+bobId)) {
        bobAccepted = true;
        incoming = incoming.filter(row => row.from._id !== bobId);
        return reply({success:true});
      }
      if (incomingUrl(url.href)) { reads++; return reply({items:incoming,total:incoming.length,nextCursor:null}); }
      if (url.pathname.endsWith('/friends-summary')) return reply({incoming:incoming.length,outgoing:0,friends:Number(bobAccepted)});
      if (url.pathname.endsWith('/sync')) return reply({cursor:'2',changes:bobAccepted?[{type:'upsert',person:bob}]:[],hasMore:false});
      return reply({items:[],nextCursor:null,activeNotes:[],publishing:{canPublish:true},user:{_id:friendViewerId}});
    });
    await seedFriends(page,{friends:[],incomingRequests:incoming});
    await page.goto(base+'/friends/');
    const row = id => page.locator('[data-friend-id="'+id+'"]');
    await page.getByText('Incoming requests (2)',{exact:true}).waitFor();
    const first = page.waitForRequest(request=>request.url().endsWith('/accept/'+aliceId));
    await row(aliceId).getByRole('button',{name:'Accept'}).click();
    await first;
    const refresh = page.waitForResponse(response=>incomingUrl(response.url()) && bobAccepted);
    await row(bobId).getByRole('button',{name:'Accept'}).click();
    await refresh;
    await page.getByText('Incoming requests (0)',{exact:true}).waitFor();
    const before = reads;
    releaseAlice();
    await row(aliceId).getByRole('button',{name:'Accept'}).waitFor();
    await page.getByText('Incoming requests (1)',{exact:true}).waitFor();
    assert.equal(await row(bobId).count(),0);
    assert.equal(reads,before);
    await page.getByRole('button',{name:'My Friends',exact:true}).click();
    await row(bobId).waitFor();
    assert.equal(await row(aliceId).count(),0);
  } finally { releaseAlice(); await context.close(); }
});
test('rejected discovery send leaves notes alone and confirmed removal revokes only that friend immediately', async () => {
  const context = await browser.newContext({serviceWorkers:'block',viewport:{width:390,height:844}});
  let release;
  const stalledFeed = new Promise(resolve => {release = resolve;});
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    const alice = {_id:aliceId,username:'alice',Name:'Alice'};
    const bob = {_id:bobId,username:'bob',Name:'Bob'};
    const stranger = {_id:'eeeeeeeeeeeeeeeeeeeeeeee',username:'stranger',Name:'Stranger',relationship:'none'};
    const note = author => ({_id:author._id,title:author.Name+' note',body:'Fixture',author,style:'olive',
      createdAt:new Date().toISOString(), feedExpiresAt:new Date(Date.now()+3600000).toISOString()});
    const notes = [note(alice),note(bob)];
    let feedReads = 0, removed = false;
    await context.route('**/*',async route=>{
      const url = new URL(route.request().url()), method=route.request().method();
      if (url.origin===base) return route.continue();
      const reply = json=>route.fulfill({json});
      if (method==='OPTIONS') return route.fulfill({status:204});
      if (url.pathname.endsWith('/friend-request/'+stranger._id)) return route.fulfill({status:403,json:{msg:'Send declined'}});
      if (url.pathname.endsWith('/friends/'+aliceId) && method==='DELETE') {removed=true; return reply({success:true});}
      if (url.pathname.endsWith('/people-search')) return reply({items:[stranger],nextCursor:null});
      if (url.pathname.endsWith('/testimonies')) {
        feedReads++;
        if (removed) await stalledFeed;
        const items=removed?[notes[1]]:notes;
        return reply({items,activeNotes:items.map(n=>({_id:n._id,authorId:n.author._id,feedExpiresAt:n.feedExpiresAt})),publishing:{canPublish:true},nextCursor:null});
      }
      if (url.pathname.endsWith('/friends-summary')) return reply({incoming:0,outgoing:0,friends:removed?1:2});
      if (url.pathname.endsWith('/sync')) return reply({cursor:'2',hasMore:false,changes:removed?[{type:'remove',id:aliceId}]:[]});
      return reply({items:[],nextCursor:null,total:0,user:{_id:friendViewerId}});
    });
    await seedFriends(page,{friends:[alice,bob],incomingRequests:[]});
    await page.goto(base+'/friends/');
    const aliceNote=page.getByRole('button',{name:'Read testimony: Alice note'});
    const bobNote=page.getByRole('button',{name:'Read testimony: Bob note'});
    await aliceNote.waitFor();
    const initial=feedReads;
    await page.getByRole('button',{name:'Search friends',exact:true}).click();
    await page.getByRole('textbox',{name:'Search friends by username'}).fill('stranger');
    await page.getByRole('button',{name:'Add',exact:true}).click();
    await page.getByText('Send declined',{exact:true}).waitFor();
    assert.equal(feedReads,initial);
    await page.getByRole('button',{name:'Close search',exact:true}).click();
    await page.getByRole('button',{name:'My Friends',exact:true}).click();
    const refresh=page.waitForRequest(r=>removed && new URL(r.url()).pathname.endsWith('/testimonies'));
    await page.locator('[data-friend-id="'+aliceId+'"]').getByRole('button',{name:'Remove Friend'}).click();
    await refresh;
    await aliceNote.waitFor({state:'hidden'});
    await bobNote.waitFor();
    await page.getByText('1 friend',{exact:true}).waitFor();
    assert.equal(feedReads,initial+1);
    release();
  } finally {release();await context.close();}
});
test('a late background response cannot restore a request that the user has already accepted', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const alice = { _id: aliceId, Name: 'Alice', username: 'alice' };
  let release, accepted = false, count = 0;
  const stale = new Promise(resolve => { release = resolve; });
  try {
    const page = await context.newPage();
    await context.route('**/*', async route => {
      const url = route.request().url();
      if (url.startsWith(base)) return route.continue();
      if (!['fetch', 'xhr'].includes(route.request().resourceType())) return route.abort();
      if (url.endsWith('/friend-request/accept/' + aliceId)) { accepted = true; return fulfillPrayerFixture(route, { json: { success: true } }); }
      if (incomingUrl(url)) {
        count++;
        if (count === 1) {
          await stale;
          return fulfillPrayerFixture(route, { json: { items: [requestRow(alice)], total: 1, nextCursor: null } }).catch(() => {});
        }
        return fulfillPrayerFixture(route, { json: { items: accepted ? [] : [requestRow(alice)], total: accepted ? 0 : 1, nextCursor: null } });
      }
      if (url.includes('/friends-directory/sync?')) return fulfillPrayerFixture(route, { json: { changes: accepted ? [{ type: 'upsert', person: alice }] : [], cursor: '2', hasMore: false } });
      return fulfillPrayerFixture(route, { json: { user: { username: 'tester' } } });
    });
    await seedFriends(page, { friends: [], incomingRequests: [requestRow(alice)], outgoingRequests: [] });
    const first = page.waitForRequest(request => incomingUrl(request.url()) && request.method() === 'GET', { timeout: 5000 });
    await page.goto(base + '/friends/', { waitUntil: 'domcontentloaded' });
    await first;
    const second = page.waitForResponse(response => incomingUrl(response.url()) && response.request().method() === 'GET', { timeout: 5000 });
    await page.locator(`[data-friend-id="${aliceId}"]`).getByRole('button', { name: 'Accept', exact: true }).click();
    await page.getByText('No pending incoming requests', { exact: true }).waitFor({ state: 'visible' });
    await page.evaluate(aliceId => {
      window.requestRestored = false;
      new MutationObserver(() => { if (document.querySelector(`[data-friend-id="${aliceId}"]`)) window.requestRestored = true; })
        .observe(document.body, { childList: true, subtree: true });
    }, aliceId);
    await second;
    release();
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert.equal(await page.evaluate(() => window.requestRestored), false);
    await page.getByRole('button', { name: /My Friends/ }).click();
    await page.locator(`[data-friend-id="${aliceId}"]`).getByText('Alice', { exact: true }).waitFor({ state: 'visible' });
  } finally { release(); await context.close(); }
});

for (const theme of ['light', 'dark']) {
  for (const viewport of [{ width: 320, height: 568 }, { width: 390, height: 844 }, { width: 667, height: 375 }, { width: 1280, height: 800 }]) {
    test(`backup dialog stays above cards and navigation in ${theme} mode at ${viewport.width}x${viewport.height}`, async () => {
      const context = await browser.newContext({ viewport });
      try {
        const page = await context.newPage();
        const accounts = Array.from({ length: 8 }, (_, index) => ({ email: `long.backup.account.${index}@example.com`, isDefault: index === 0 }));
        await context.route('**/*', route => {
          if (route.request().url().startsWith(base)) return route.continue();
          if (route.request().url().includes('/backup/drive-accounts')) return fulfillPrayerFixture(route, { json: { accounts } });
          return mockPrayerApi(route, base);
        });
        await seed(page, personalPrayers(3));
        await page.evaluate(theme => localStorage.setItem('taspe7_theme', theme), theme);
        await page.goto(base + '/pray/');
        const trigger = page.getByRole('button', { name: 'Settings', exact: true });
        await trigger.click();
        const dialog = page.getByRole('dialog', { name: 'My Prays Backup' });
        const account = dialog.getByRole('button', { name: 'Change Drive Email: ' + accounts[0].email, exact: true });
        await account.waitFor();
        assert.equal(await dialog.evaluate(el => el.matches(':modal')), true);
        assert.equal(await page.evaluate(() => document.body.style.overflow), 'hidden');
        const schedule = dialog.getByRole('group', { name: 'Automatic backup' });
        assert.equal(await schedule.count(), 1);
        const frequency = schedule.getByRole('button', { name: 'Automatic backup: Off', exact: true });
        assert.equal(await frequency.isDisabled(), true);
        assert.equal(await frequency.getAttribute('aria-haspopup'), 'menu');
        assert.equal(await dialog.getByRole('switch', { name: 'Wi-Fi only' }).count(), 1);
        assert.equal(await dialog.getByRole('switch', { name: 'Wi-Fi only' }).isChecked(), true);
        const background = await dialog.evaluate(el => getComputedStyle(el).backgroundColor);
        assert.equal(background, theme === 'dark' ? 'rgba(16, 20, 23, 0.97)' : 'rgba(20, 24, 36, 0.97)');
        await account.click();
        await dialog.getByText('Connected Google Accounts', { exact: true }).waitFor();
        await dialog.getByRole('button', { name: 'Disconnect ' + accounts[7].email, exact: true }).scrollIntoViewIfNeeded();
        assert.equal(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth), true);
        const bounds = await dialog.boundingBox();
        assert.ok(bounds.x >= 15 && bounds.y >= 15);
        assert.ok(bounds.x + bounds.width <= viewport.width - 15 && bounds.y + bounds.height <= viewport.height - 15);
        const disconnect = dialog.getByRole('button', { name: 'Disconnect ' + accounts[7].email, exact: true });
        assert.equal(await disconnect.evaluate(el => {
          const rect = el.getBoundingClientRect();
          return el.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
        }), true, 'expanded accounts cannot be covered by cards or navigation');
        await page.keyboard.press('Tab');
        assert.equal(await dialog.evaluate(el => el.contains(document.activeElement)), true);
        await page.keyboard.press('Escape');
        await dialog.waitFor({ state: 'detached' });
        assert.equal(await trigger.evaluate(el => el === document.activeElement), true);
        assert.equal(await page.evaluate(() => document.body.style.overflow), '');
        await trigger.click();
        await dialog.waitFor();
        assert.equal(await dialog.getByText('Connected Google Accounts', { exact: true }).count(), 0);
        await page.mouse.click(4, 4);
        await dialog.waitFor({ state: 'detached' });
      } finally { await context.close(); }
    });
  }
}

test('mobile prayer typing keeps the page position through keyboard viewport changes', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  try {
    const page = await context.newPage();
    await context.route('**/*', route => mockPrayerApi(route, base));
    await seed(page, personalPrayers(3));
    await page.goto(base + '/pray/');
    const input = page.getByRole('textbox').first();
    await input.waitFor();
    await page.waitForFunction(() => document.documentElement.classList.contains('manual-input-scroll'));
    const baseline = await page.evaluate(() => scrollY);
    await input.tap();
    assert.equal(await input.evaluate(el => getComputedStyle(el).fontSize), '16px');
    await input.fill('Typing a prayer without moving the page');
    await page.setViewportSize({ width: 390, height: 480 });
    await page.evaluate(() => window.scrollBy({ top: 180, behavior: 'instant' }));
    await page.waitForTimeout(100);
    assert.equal(await page.evaluate(() => scrollY), baseline);
    assert.equal(await input.inputValue(), 'Typing a prayer without moving the page');
    await input.evaluate(el => el.blur());
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(100);
    assert.equal(await page.evaluate(() => scrollY), baseline);
  } finally { await context.close(); }
});


test('the personal journal prepares cards on both sides of the viewport for a fling or reversal', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  try {
    const page = await context.newPage();
    await context.route('**/*', route => mockPrayerApi(route, base));
    await seed(page, personalPrayers(120));
    await page.goto(base + '/pray/');
    await page.locator('[data-prayer-id="personal-0"]').waitFor();
    // Move far enough from both list ends for the full buffer to fit.
    await reachPrayer(page, 'personal-45');
    for (const distance of [-1100, 700]) {
      await page.mouse.wheel(0, distance);
      await page.waitForFunction(() => {
        const rows = document.querySelectorAll('[data-prayer-row]');
        const reserve = innerHeight / 2;
        return rows.length && rows.length < 25 && rows[0].getBoundingClientRect().top <= -reserve &&
          rows[rows.length - 1].getBoundingClientRect().bottom >= innerHeight + reserve;
      });
    }
  } finally { await context.close(); }
});

test('2000 prayers stay bounded through a complete forward traversal and restore the reading anchor', async t => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  try {
    const page = await context.newPage();
    await context.route('**/*', route => mockPrayerApi(route, base));
    await seed(page, [...personalPrayers(2000), received('other-list')], { controlledNavigation: true });
    await page.goto(base + '/pray/');
    await page.locator('[data-prayer-id="personal-0"]').waitFor();
    const result = await page.evaluate(async () => {
      const seen = new Set(); let maximum = 0;
      const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
      for (let step = 0; step < 2000; step++) {
        await frame(); await frame(); await frame();
        const cards = [...document.querySelectorAll('[data-prayer-id]')];
        maximum = Math.max(maximum, cards.length);
        const ids = cards.map(card => card.dataset.prayerId);
        if (new Set(ids).size !== ids.length) throw new Error('Duplicate cards');
        ids.forEach(id => seen.add(id));
        if (seen.size === 2000) break;
        window.scrollBy(0, 550);
      }
      return { seen: seen.size, maximum, loaded: document.querySelector('[data-prayer-list]').dataset.loadedPrayers };
    });
    assert.equal(result.seen, 2000); assert.equal(result.loaded, '2000'); assert.ok(result.maximum < 25, JSON.stringify(result));
    t.diagnostic(JSON.stringify(result));
    await page.mouse.wheel(0, -4000);
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const anchor = await page.locator('[data-prayer-row]').evaluateAll(rows => {
      const row = rows.find(row => row.getBoundingClientRect().bottom > 0);
      return { id: row.dataset.prayerRow, top: row.getBoundingClientRect().top };
    });
    // Dispatch a tab action without scrolling to its offscreen button first.
    await page.getByRole('button', { name: /Prayer Circle/ }).evaluate(button => button.click());
    await page.locator('[data-prayer-id="received-other-list"]').waitFor();
    await page.getByRole('button', { name: /My Journal/ }).evaluate(button => button.click());
    await page.waitForFunction(anchor => {
      const row = document.querySelector(`[data-prayer-row="${anchor.id}"]`);
      return row && Math.abs(row.getBoundingClientRect().top - anchor.top) < 3;
    }, anchor);
    assert.ok(await page.locator('[data-prayer-id]').count() < 25);
    await page.getByRole('link', { name: 'Friends', exact: true }).evaluate(link => link.click());
    await page.waitForURL(/\/friends\/?$/);
    await page.getByRole('link', { name: 'Pray', exact: true }).evaluate(link => link.click());
    await page.waitForURL(/\/pray\/?$/);
    await page.waitForFunction(anchor => {
      const row = document.querySelector(`[data-prayer-row="${anchor.id}"]`);
      return row && Math.abs(row.getBoundingClientRect().top - anchor.top) < 3;
    }, anchor);
  } finally { await context.close(); }
});

test('one focused reply stays mounted offscreen, then restores its draft after release and filter changes', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  try {
    const page = await context.newPage();
    await context.route('**/*', route => mockPrayerApi(route, base));
    await seed(page, Array.from({ length: 100 }, (_, i) => ({ ...received(String(i)), date: '2026-10-01T00:00:00Z' })));
    await page.goto(base + '/pray/');
    await page.getByRole('button', { name: /Prayer Circle/ }).click();
    const first = page.locator('[data-prayer-id="received-0"]');
    await first.getByText('@friend', { exact: true }).click();
    await first.getByRole('textbox').fill('A reply that must survive windowing');
    await page.evaluate(() => { window.__replyEditor = document.activeElement; });
    await reachPrayer(page, 'received-99');
    assert.equal(await page.evaluate(() => window.__replyEditor === document.activeElement && window.__replyEditor.isConnected), true);
    assert.ok(await page.locator('[data-prayer-id]').count() < 25);
    await page.evaluate(() => document.activeElement.blur());
    await first.waitFor({ state: 'detached' });
    await page.mouse.wheel(0, -100000);
    await first.getByRole('textbox').waitFor();
    assert.equal(await first.getByRole('textbox').inputValue(), 'A reply that must survive windowing');
    const filters = page.getByRole('group', { name: 'Prayer Circle' });
    await filters.getByRole('button', { name: /^Sent/ }).click();
    await filters.getByRole('button', { name: /^All/ }).click();
    assert.equal(await first.getByRole('textbox').inputValue(), 'A reply that must survive windowing');
  } finally { await context.close(); }
});

test('long Arabic cards remeasure on rotation without overlap and keyboard navigation crosses batches', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  try {
    const page = await context.newPage();
    await context.route('**/*', route => mockPrayerApi(route, base));
    await seed(page, personalPrayers(11).map(entry => ({ ...entry, words: 'يا رب أشكرك على محبتك '.repeat(120) })));
    await page.evaluate(() => localStorage.setItem('app-language', 'ar'));
    await page.goto(base + '/pray/');
    const first = page.locator('[data-prayer-row="personal-0"]');
    await first.waitFor(); await first.focus();
    for (let i = 1; i < 11; i++) {
      await page.keyboard.press('ArrowDown');
      await page.locator(`[data-prayer-row="personal-${i}"]:focus`).waitFor();
    }
    await page.setViewportSize({ width: 844, height: 390 });
    await page.waitForFunction(() => {
      const row = document.querySelector('[data-prayer-row="personal-10"]');
      return row && Math.abs(row.getBoundingClientRect().top) < 3;
    });
    await page.keyboard.press('ArrowUp');
    await page.locator('[data-prayer-row="personal-9"]:focus').waitFor();
    await page.waitForFunction(() => {
      const rows = [...document.querySelectorAll('[data-prayer-row]')].map(row => row.getBoundingClientRect()).sort((a, b) => a.top - b.top);
      return rows.every((row, i) => !i || row.top >= rows[i - 1].bottom - 1);
    });
    assert.equal(await page.locator('[data-prayer-list]').getAttribute('data-loaded-prayers'), '11');
  } finally { await context.close(); }
});


test('two browser tabs save concurrently without losing either prayer or existing history', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  try {
    const first = await context.newPage(), second = await context.newPage();
    for (const page of [first, second]) await context.route('**/*', route => mockPrayerApi(route, base));
    await seed(first, personalPrayers(1));
    await Promise.all([first.goto(base + '/pray/'), second.goto(base + '/pray/')]);
    await first.getByRole('textbox').first().fill('Prayer saved from first tab');
    await second.getByRole('textbox').first().fill('Prayer saved from second tab');
    await Promise.all([first.getByRole('button', { name: 'Save Note', exact: true }).click(), second.getByRole('button', { name: 'Save Note', exact: true }).click()]);
    await first.waitForFunction(async () => {
      const db = await new Promise(resolve => { const r = indexedDB.open('my_prays', 2); r.onsuccess = () => resolve(r.result); });
      const value = await new Promise(resolve => { const r = db.transaction('keyvaluepairs').objectStore('keyvaluepairs').get('index'); r.onsuccess = () => resolve(r.result); }); db.close();
      const words = new Set(value.guestPrays.map(entry => entry.words));
      return words.has('Personal prayer 0') && words.has('Prayer saved from first tab') && words.has('Prayer saved from second tab') && value.guestPrays.every(entry => !entry._sync);
    });
    for (const page of [first, second]) {
      await page.getByText('Prayer saved from first tab', { exact: true }).waitFor();
      await page.getByText('Prayer saved from second tab', { exact: true }).waitFor();
    }
  } finally { await context.close(); }
});

test('unavailable prayer storage shows Retry and recovers the existing history', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  try {
    const page = await context.newPage(); await context.route('**/*', route => mockPrayerApi(route, base));
    await seed(page, personalPrayers(2));
    await page.addInitScript(() => {
      window.__failPrayerRead = true; const get = IDBObjectStore.prototype.get;
      IDBObjectStore.prototype.get = function(key) {
        if (window.__failPrayerRead && this.transaction.db.name === 'my_prays' && key === 'index') throw new Error('Storage temporarily unavailable');
        return get.call(this, key);
      };
    });
    await page.goto(base + '/pray/');
    await page.getByRole('alert').filter({ hasText: 'Saved prayers could not be accessed' }).waitFor();
    await page.evaluate(() => { window.__failPrayerRead = false; });
    await page.getByRole('button', { name: 'Retry storage', exact: true }).click();
    await page.getByText('Personal prayer 0', { exact: true }).waitFor();
    await page.getByText('Personal prayer 1', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Retry storage', exact: true }).waitFor({ state: 'detached' });
  } finally { await context.close(); }
});

test('returning from Bible preserves the composer and bounded rows before activation', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  try {
    const page = await context.newPage(); await context.route('**/*', route => mockPrayerApi(route, base));
    await seed(page, personalPrayers(100), { controlledNavigation: true }); await page.goto(base + '/pray/');
    const panel = page.locator('[data-tab-panel="/pray"]');
    await panel.locator('[data-prayer-id="personal-0"]').waitFor();
    await panel.getByRole('textbox').first().fill('Keep this draft ready');
    await page.evaluate(() => { const p = document.querySelector('[data-tab-panel="/pray"]'); window.returnPreview = { editor: p.querySelector('textarea'), row: p.querySelector('[data-prayer-id]'), height: p.querySelector('textarea').closest('.app-card').getBoundingClientRect().height }; });
    for (let i = 0; i < 3; i++) {
      await page.getByRole('link', { name: 'Bible', exact: true }).click();
      await page.locator('[data-tab-panel="/bible_form"][data-tab-active="true"]').waitFor();
      const state = await page.evaluate(() => { const p = document.querySelector('[data-tab-panel="/pray"]'); return { editor: p.querySelector('textarea') === returnPreview.editor, row: returnPreview.row.isConnected, height: p.querySelector('textarea')?.closest('.app-card').getBoundingClientRect().height, cards: p.querySelectorAll('[data-prayer-id]').length }; });
      assert.equal(state.editor, true); assert.equal(state.row, true); assert.ok(state.cards > 0 && state.cards < 25);
      assert.ok(Math.abs(state.height - await page.evaluate(() => returnPreview.height)) < 1, JSON.stringify({ state, expected: await page.evaluate(() => returnPreview.height) }));
      await page.getByRole('link', { name: 'Pray', exact: true }).click();
      await panel.locator('textarea').first().waitFor();
      assert.equal(await panel.locator('textarea').first().inputValue(), 'Keep this draft ready');
    }
  } finally { await context.close(); }
});
test('My Friends reveals a distant saved person cold and warm with a bounded keyboard-accessible window', async () => {
  for (const size of [1250, 2500]) {
    const context = await browser.newContext({ viewport: { width: 393, height: 800 } });
    try {
      const page = await context.newPage();
      const friends = Array.from({length: size}, (_, index) => ({
        _id: (index + 1).toString(16).padStart(24, '0'), Name: 'Person ' + index, username: 'person' + index,
      }));
      await context.route('**/*', route => route.request().url().startsWith(base) ? route.continue() : route.abort());
      await seedFriends(page, { friends, incomingRequests: [], outgoingRequests: [] });
      const href = index => '/friends/?notificationType=FRIEND_REQUEST_ACCEPTED&actorId=' + friends[index]._id;
      await page.goto(base + href(999), {waitUntil:'domcontentloaded'});
      for (const index of [999, size - 1]) {
        if (index !== 999) await page.evaluate(href => window.dispatchEvent(new CustomEvent('taspe7:open-friends', {
          cancelable: true, detail: { href },
        })), href(index));
        await page.waitForFunction(id => {
          const box = document.querySelector('[data-friend-id="' + id + '"]')?.getBoundingClientRect();
          return box && box.top >= 0 && box.bottom <= innerHeight;
        }, friends[index]._id);
        const list = page.getByRole('list', {name:'My Friends'});
        assert.ok(await list.getByRole('listitem').count() < 40);
        assert.equal(await list.locator('[aria-posinset="' + (index + 1) + '"]').getAttribute('aria-setsize'), String(size));
      }
      const last = page.getByRole('button', {name:'Open Person ' + (size - 1) + ' profile',exact:true});
      await last.evaluate(button => button.addEventListener('click', () => {
        sessionStorage.setItem('expectedFriendOffset', String(button.closest('[data-friend-id]').getBoundingClientRect().top));
      }, { once: true }));
      await last.click();
      await page.waitForURL(url => url.pathname.includes('normal_UserProfile') && url.searchParams.has('user'), {timeout:5000});
      const offset = await page.evaluate(() => Number(sessionStorage.getItem('expectedFriendOffset')));
      await page.goBack({waitUntil:'domcontentloaded'});
      await page.waitForFunction(({id,offset}) => {
        const row = document.querySelector('[data-friend-id="' + id + '"]');
        return row && Math.abs(row.getBoundingClientRect().top - offset) < 4;
      }, {id:friends[size - 1]._id, offset}, {timeout:5000});
      await last.focus();
      await page.mouse.wheel(0, -800);
      await page.evaluate(() => window.scrollTo({top:0,behavior:'instant'}));
      await page.locator('[aria-posinset="1"]').waitFor();
      assert.equal(await last.evaluate(el => document.activeElement === el), true);
      const first = page.getByRole('button', {name:'Open Person 0 profile',exact:true});
      await first.focus();
      for (let i = 0; i < 32; i++) {
        await page.keyboard.press('Tab');
        await page.keyboard.press('Tab');
        assert.equal(await page.locator(':focus').getAttribute('aria-label'), 'Open Person ' + (i+1) + ' profile');
      }
      const count = await page.evaluate(async () => {
        const list = document.querySelector('[aria-label="My Friends"][role="list"]');
        const start = list.getBoundingClientRect().top + scrollY;
        const seen = new Set();
        for (let top = 0; top < list.offsetHeight + innerHeight; top += innerHeight) {
          scrollTo({top: start + top, behavior:'instant'});
          await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
          for (const row of list.querySelectorAll('[data-friend-id]')) seen.add(row.dataset.friendId);
        }
        return seen.size;
      });
      assert.equal(count, size);
    } finally { await context.close(); }
  }
});

test('withdrawn and unavailable offline notification targets leave the saved friend list usable', async () => {
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    const lookups = [];
    await context.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin === base) return route.continue();
      if (url.searchParams.has('target') && route.request().method() === 'GET') lookups.push(url.pathname);
      return fulfillPrayerFixture(route, {headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'},
        json:{items:[], changes:[], total:0, cursor:'1', nextCursor:null, user:{_id:friendViewerId}}});
    });
    await seedFriends(page,{friends:[{_id:aliceId,Name:'Alice',username:'alice'}],incomingRequests:[]});
    await page.goto(base + '/friends/?notificationType=FRIEND_REQUEST_RECEIVED&actorId=' + bobId);
    await page.getByText('This person is no longer in this list.').waitFor();
    assert.equal(lookups.length,1);
    await context.setOffline(true);
    await page.evaluate(id => window.dispatchEvent(new CustomEvent('taspe7:open-friends',{cancelable:true,
      detail:{href:'/friends/?notificationType=FRIEND_REQUEST_ACCEPTED&actorId='+id}})),bobId);
    await page.getByText('This person is unavailable in your saved list.').waitFor();
    await page.getByRole('button',{name:'Open Alice profile'}).waitFor();
    assert.equal(lookups.length,1);
  } finally { await context.close(); }
});

test('Friends discovery isolates delayed queries and keeps confirmed actions visible', async () => {
  const context = await browser.newContext({viewport:{width:390,height:844}});
  const calls = [];
  let release;
  const slow = new Promise(resolve => { release = resolve; });
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(6000);
    const alice = {_id:aliceId, Name:'Alice', username:'alice', relationship:'none'};
    const bob = {_id:bobId, Name:'Bob', username:'bob', relationship:'incoming'};
    let retry = false;
    await context.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.origin === base) return route.continue();
      if (route.request().method() === 'OPTIONS') return route.fulfill({status:204});
      const reply = json => route.fulfill({json});
      if (url.pathname.endsWith('/people-search')) {
        const query = url.searchParams.get('q');
        calls.push(query);
        if (query === 'slow') await slow;
        if (query === 'retry' && !retry) { retry = true; return route.fulfill({status:503,json:{message:'Search unavailable'}}); }
        return reply({items:query === 'bob' ? [bob] : query === 'alice' || query === 'slow' ? [alice] : [],nextCursor:null});
      }
      if (url.pathname.includes('/friend-request/')) return reply({success:true});
      return reply({items:[],nextCursor:null,total:0,changes:[],cursor:'1',user:{_id:friendViewerId}});
    });
    await seedFriends(page,{friends:[{_id:'eeeeeeeeeeeeeeeeeeeeeeee',Name:'Jos\u00e9 Garc\u00eda',username:'jose'},
      {_id:'ffffffffffffffffffffffff',Name:'\u064a\u064f\u0648\u0633\u0641 \u0634\u0643\u0631\u064a',username:'youssef'}]});
    await page.goto(base+'/friends/');
    await page.getByRole('button',{name:'Search friends',exact:true}).click();
    const input=page.getByRole('textbox',{name:'Search friends by username'});
    const empty=page.getByText(/No users found matching/);
    await input.fill('@s');
    assert.equal(await empty.count(),0);
    const started = page.waitForRequest(r => r.url().includes('people-search?q=slow'));
    await input.fill('slow');
    await started;
    await input.fill('@ALICE');
    assert.equal(await empty.count(),0);
    await page.getByRole('button',{name:'Open Alice profile'}).waitFor();
    await input.fill('absent');
    assert.equal(await page.getByRole('button',{name:'Open Alice profile'}).count(),0);
    release();
    await empty.waitFor();
    await input.fill('retry');
    await page.getByRole('alert').filter({hasText:'Search unavailable'}).waitFor();
    await page.getByRole('button',{name:'Retry',exact:true}).click();
    await empty.waitFor();
    await input.fill('alice');
    const aliceRow=page.getByRole('button',{name:'Open Alice profile'}).locator('../..');
    await aliceRow.getByRole('button',{name:'Add'}).click();
    await page.getByText('Request sent to @alice',{exact:true}).waitFor();
    await aliceRow.getByRole('button',{name:'Cancel'}).click();
    await page.getByText('Request cancelled',{exact:true}).waitFor();
    await aliceRow.getByRole('button',{name:'Add'}).waitFor();
    await input.fill('bob');
    const bobRow=page.getByRole('button',{name:'Open Bob profile'}).locator('../..');
    await bobRow.getByRole('button',{name:'Accept'}).click();
    await bobRow.getByText('Friends',{exact:true}).waitFor();
    await page.getByRole('button',{name:'My Friends',exact:true}).click();
    const count=calls.length;
    await context.setOffline(true);
    await input.fill('@garcia jose');
    await page.getByRole('button',{name:'Open Jos\u00e9 Garc\u00eda profile'}).waitFor();
    await input.fill('\u0634\u0643\u0631\u064a \u064a\u0648\u0633\u0641');
    await page.getByText('@youssef',{exact:true}).waitFor();
    await input.fill('absent');
    await page.getByText('No matching friends',{exact:true}).waitFor();
    await page.waitForTimeout(400);
    assert.equal(calls.length,count);
    await input.press('Escape');
    assert.equal(await input.count(),0);
  } finally { release(); await context.close(); }
});
