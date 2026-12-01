// Run with the local Next dev server on port 3000: node --test tests/testimonies-ui.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit, devices } from 'playwright';
import { mkdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const A = 'aaaaaaaaaaaaaaaaaaaaaaaa', B = 'bbbbbbbbbbbbbbbbbbbbbbbb';
const owner = { _id: A, Name: 'Alice', username: 'alice', profilePhoto: null };
const friend = { _id: B, Name: 'Youssef', username: 'youssef', profilePhoto: null };
const base = process.env.TESTIMONY_TEST_URL || 'http://localhost:3000';
const output = resolve('../work/testimonies');
let desktopBrowser, mobileBrowser;
before(async () => { await mkdir(output, { recursive: true }); desktopBrowser = await chromium.launch({ executablePath: chromium.executablePath() }); mobileBrowser = await webkit.launch(); });
after(async () => { await desktopBrowser?.close(); await mobileBrowser?.close(); });

async function setup(t, { startPath = '/friends/', mobile = false, mobileChrome = false, failFirstPublish = false, failFirstLove = false, empty = false, expiresSoon = false, programer = false, cooldownSoon = false, relationship = 'friends', failFriendship = false, friendPhoto = false, omitProfileMetadata = false, profileRelationship = null, waitForSocket = false, extraNotes = 0 } = {}) {
  const context = await (mobile ? mobileBrowser : desktopBrowser).newContext({ ...(mobileChrome ? devices['Pixel 7'] : mobile ? devices['iPhone 13'] : { viewport: { width: 1440, height: 1100 } }), serviceWorkers: 'block' });
  t.after(() => context.close());
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(`${error.message} (${page.url()}) ${error.stack || ''}`));
  await page.addInitScript(({ A, programer }) => {
    localStorage.setItem('wasla_splash_version', '1.0.6');
    localStorage.setItem('user_Taspe7_Token', 'testimony-test-token');
    localStorage.setItem('user_Taspe7_ID', A);
    localStorage.setItem('user_Taspe7_Username', 'alice');
    localStorage.setItem('user_Taspe7_GlobalRole', programer ? 'PROGRAMER' : 'USER');
    localStorage.setItem('app-language', 'en');
    localStorage.setItem('taspe7_theme', 'dark');
    Object.defineProperty(navigator.serviceWorker, 'controller', { value: { scriptURL: '/sw.js?v=navigation-v2' } });
  }, { A, programer });
  const now = Date.now();
  const post = (id, title, body, style, author, age = 10000) => ({ _id: id, title, body, style, author,
    loved: false, loveCount: 0, loveVersion: 0, contentVersion: 0,
    createdAt: new Date(now - age).toISOString(), updatedAt: new Date(now - age).toISOString(), feedExpiresAt: new Date(now - age + 86400000).toISOString() });
  const state = { posts: empty ? [] : [
    post('111111111111111111111111', 'Peace in the middle of it all', 'This week was full of uncertainty. In a quiet moment of prayer, God reminded me that I don’t have to carry tomorrow today. I’m learning to trust Him one small step at a time.', 'olive', friend, expiresSoon ? 86400000 - 20000 : 10000),
    { ...post('222222222222222222222222', 'A prayer, quietly answered', 'An unexpected conversation brought the encouragement I had been praying for. Sometimes grace arrives through the people beside us.', 'dawn', owner), verse: { reference: 'Matthew 6:34', text: 'Therefore do not worry about tomorrow, for tomorrow will worry about itself.' } },
    post('333333333333333333333333', 'Finding stillness again', 'I put my phone away and spent a little time reading. It was a simple reminder that God is near, even when life feels noisy.', 'still', friend),
    post('444444444444444444444444', 'A story from last week', 'An older testimony remains on my profile for friends to read long after its day on the board.', 'olive', friend, 7 * 86400000),
  ], notesVersions: { [A]: 0, [B]: 0 }, profileBodyReads: 0, profileChecks: 0, profileBatchReads: [], noteReads: [], sent: [], socialReads: [], loveRequests: [], loveNotifications: [], reactorUsers: [], reactorReads: 0, failReactors: false, publishAttempts: 0, denyProfile: false, relationship, failFriendship, friendshipRequests: [], privateProfileReads: 0, alreadyFriendsOnAdd: false, failRelationshipRead: false };
  state.nextPublishAt = cooldownSoon ? now + 20000 : 0;
  for (let index = 0; index < extraNotes; index++) {
    const id = (index + 100).toString(16).padStart(24, '0');
    state.posts.push(post(id, `Feed note ${index}`, 'A synthetic note preview.', 'olive',
      { ...friend, _id: id, profilePhoto: `https://avatars.example.test/${id}.png` }, 1000 * (index + 12)));
  }
  if (cooldownSoon) state.posts.push(post('666666666666666666666666', 'An expiring note', 'This active note expires soon.', 'olive', owner, 86400000 - 20000));
  const publishing = () => {
    if (programer) return { canPublish: true, unlimited: true, nextPublishAt: null };
    const next = Math.max(0, ...state.posts.filter(item => item.author._id === A).map(item => new Date(item.feedExpiresAt).getTime()));
    return { canPublish: next <= Date.now(), unlimited: false, nextPublishAt: next > Date.now() ? new Date(next).toISOString() : null };
  };
  if (expiresSoon || cooldownSoon) await page.clock.install({ time: new Date(now) });
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'Authorization, Content-Type', 'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS' };
  state.sockets = new Set();
  state.publishNote = event => { for (const socket of state.sockets) socket.send(`42/testimonies,${JSON.stringify(['note-changed', event])}`); };
  let socketReady;
  const firstSocket = new Promise(resolve => { socketReady = resolve; });
  await page.route(/\/socket\.io\/.*transport=polling/, route => route.fulfill({ status: 503, headers: cors }));
  await page.routeWebSocket(/\/socket\.io\//, socket => {
    socket.onMessage(message => {
      if (String(message).startsWith('40/testimonies,')) {
        state.sockets.add(socket);
        socketReady();
        socket.send('40/testimonies,{"sid":"notes-test"}');
        socket.send('42/testimonies,["notes-ready"]');
      }
    });
    socket.onClose(() => state.sockets.delete(socket));
    socket.send('0{"sid":"engine-test","upgrades":[],"pingInterval":6000000,"pingTimeout":6000000,"maxPayload":1000000}');
  });
  const viewedFriend = { ...friend, profilePhoto: friendPhoto ? 'https://avatars.example.test/friend.png' : null };
  if (friendPhoto) state.posts = state.posts.map(item => item.author._id === B ? { ...item, author: viewedFriend } : item);
  const avatarImage = await readFile(resolve('public/wasla.jpg'));
  await page.route('https://avatars.example.test/**', route => route.fulfill({ body: avatarImage, contentType: 'image/jpeg', headers: cors }));
  await page.route('**/version.json?*', route => route.fulfill({ json: { version: '1.0.6' } }));
  await page.route(/\/api\//, async route => {
    const request = route.request(), url = new URL(request.url()), path = url.pathname, method = request.method();
    const reply = (json, status = 200) => route.fulfill({ json, status, headers: cors });
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (method === 'GET' && /\/(testimonies(?:\/profile\/[a-f\d]+)?|friends|friend-requests)$/.test(path)) state.socialReads.push(path);
    if (path.endsWith('/testimonies') && method === 'GET') {
      const items = state.posts.filter(item => new Date(item.feedExpiresAt).getTime() > Date.now() && (item.author._id === A || state.relationship === 'friends'));
      return reply({ items, activeNotes: items.map(item => ({ _id: item._id, authorId: item.author._id, feedExpiresAt: item.feedExpiresAt })), nextCursor: null, publishing: publishing() });
    }
    if (path.includes('/testimonies/note/')) {
      state.noteReads.push(path);
      const item = state.posts.find(item => item._id === path.split('/').pop());
      if (!item) return reply({ message: 'This note is no longer available.' }, 404);
      if (item.author._id !== A && state.relationship !== 'friends') return reply({ message: 'This note is available only to current friends.' }, 403);
      return reply({ item, ...(item.author._id === A ? { publishing: publishing() } : {}) });
    }
    if (path.includes('/testimonies/own/')) {
      const item = state.posts.find(item => item._id === path.split('/').pop() && item.author._id === A);
      return item ? reply({ item }) : reply({ message: 'This note is no longer available.' }, 404);
    }
    if (/\/testimonies\/[a-f\d]{24}\/loves$/.test(path)) {
      state.reactorReads++;
      const item = state.posts.find(item => item._id === path.split('/').at(-2) && item.author._id === A);
      if (!item) return reply({ message: 'This note is no longer available.' }, 404);
      if (state.failReactors) return reply({ message: 'Could not load reactions. Please try again.' }, 500);
      const cursor = url.searchParams.get('cursor');
      const start = cursor ? state.reactorUsers.findIndex(user => user._id === cursor) + 1 : 0;
      const users = state.reactorUsers.slice(start, start + 20);
      return reply({ users, nextCursor: start + 20 < state.reactorUsers.length ? users.at(-1)._id : null, loveVersion: item.loveVersion || 0 });
    }
    if (/\/testimonies\/[a-f\d]{24}\/love$/.test(path)) {
      const item = state.posts.find(item => item._id === path.split('/').at(-2));
      state.loveRequests.push({ path, method });
      if (state.loveGate) await state.loveGate;
      if (failFirstLove && state.loveRequests.length === 1) return reply({ message: 'Could not save your reaction. Please try again.' }, 500);
      if (!item) return reply({ message: 'This note is no longer available.' }, 404);
      const loved = method === 'PUT';
      if (loved !== item.loved) item.loveCount += loved ? 1 : -1;
      item.loved = loved;
      if (loved && !state.loveNotifications.includes(item._id)) state.loveNotifications.push(item._id);
      return reply({ reaction: { loved, loveCount: item.loveCount } });
    }
    if (path.includes('/testimonies/profile/')) {
      if (state.denyProfile) return reply({ message: 'This profile is available only to current friends.' }, 403);
      const batch = path.endsWith('/notes');
      const id = batch ? path.split('/').at(-2) : path.split('/').pop();
      const isOwner = id === A, canViewTestimonies = isOwner || state.relationship === 'friends';
      const items = state.posts.filter(item => item.author._id === id).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt) || b._id.localeCompare(a._id));
      const notesVersion = state.notesVersions[id] || 0;
      if (batch) {
        const ids = url.searchParams.get('ids').split(','); state.profileBatchReads.push(ids);
        if (!canViewTestimonies) return reply({ message: 'Become friends to read these notes.' }, 403);
        return reply({ notesVersion, items: items.filter(item => ids.includes(item._id)) });
      }
      const checking = url.searchParams.has('notesVersion');
      const unchanged = checking && Number(url.searchParams.get('notesVersion')) === notesVersion;
      if (checking) state.profileChecks++; else state.profileBodyReads++;
      const manifest = canViewTestimonies ? items.map(({ _id, createdAt, updatedAt, contentVersion, loveCount, loveVersion }) => ({ _id, createdAt, updatedAt, contentVersion, loveCount, loveVersion })) : [];
      const loaded = (url.searchParams.get('cachedIds') || '').split(',');
      const cursor = url.searchParams.get('cursor');
      const [time, cursorId] = cursor ? cursor.split('_') : [];
      const pageItems = cursor ? items.filter(item => new Date(item.createdAt).getTime() < Number(time) || (new Date(item.createdAt).getTime() === Number(time) && item._id < cursorId)) : items;
      const last = pageItems[11];
      const pageData = { items: canViewTestimonies ? pageItems.slice(0, 12) : [], nextCursor: pageItems.length > 12 ? `${new Date(last.createdAt).getTime()}_${last._id}` : null };
      const collection = checking ? { unchanged, ...(unchanged ? {} : isOwner ? { manifest } : pageData), reactions: items.filter(item => loaded.includes(item._id)).map(({ _id, loveCount, loveVersion, loved }) => ({ _id, loveCount, loveVersion, loved })) }
        : { ...pageData, ...(isOwner ? { manifest } : {}) };
      if (omitProfileMetadata) return reply({ user: isOwner ? owner : viewedFriend, isOwner, notesVersion, ...collection, ...(isOwner ? { publishing: publishing() } : {}) });
      return reply({ user: isOwner ? owner : viewedFriend, isOwner, relationship: isOwner ? 'self' : profileRelationship || state.relationship,
        canViewTestimonies, stats: { friends: state.relationship === 'friends' ? 3 : 2, mutualFriends: 1, testimonies: canViewTestimonies ? items.length : null },
        notesVersion, ...collection, ...(isOwner ? { publishing: publishing() } : {}) });
    }
    if (path.endsWith('/testimonies') && method === 'POST') {
      state.publishAttempts++;
      const body = request.postDataJSON(); state.sent.push(body);
      if (!publishing().canPublish) return reply({ message: 'You already have an active note. You can share again after it expires.', code: 'TESTIMONY_ACTIVE', publishing: publishing() }, 409);
      if (failFirstPublish && state.publishAttempts === 1) return reply({ message: 'Could not publish. Your draft is safe; please try again.' }, 500);
      const item = post('555555555555555555555555', body.title, body.body, body.style, owner, 0);
      if (body.verse) item.verse = body.verse;
      item.contentVersion = ++state.notesVersions[A];
      state.posts = [item, ...state.posts.filter(old => old._id !== item._id)];
      state.nextPublishAt = Date.now() + 86400000;
      return reply({ item, publishing: publishing(), notesVersion: state.notesVersions[A] }, 201);
    }
    if (/\/testimonies\/[a-f\d]{24}$/.test(path)) {
      const id = path.split('/').pop();
      if (method === 'DELETE') { state.posts = state.posts.filter(item => item._id !== id); return reply({ success: true, publishing: publishing(), notesVersion: ++state.notesVersions[A] }); }
      if (method === 'PATCH') {
        const body = request.postDataJSON();
        const notesVersion = ++state.notesVersions[A];
        state.posts = state.posts.map(item => item._id === id ? { ...item, ...body, contentVersion: notesVersion, updatedAt: new Date().toISOString(), verse: body.verse || undefined } : item);
        return reply({ item: state.posts.find(item => item._id === id), notesVersion });
      }
    }
    if (path.endsWith('/profile-summary')) return reply({ user: owner, counts: { notes: 1, highlights: 1 } });
    if (path.endsWith('/my-profile')) {
      state.privateProfileReads++;
      return reply({ user: { ...owner, bibleNotes: [{ _id: 'private-note', verseId: 'verse2', bookName: 'John', chapter: 1, verseNumber: 1, text: 'A private saved verse.', note: 'A private reflection only Alice should see.' }], prayTime: [], bibleHighlights: [{ _id: 'highlight1', verseId: 'verse1', bookName: 'Matthew', chapter: 6, verseNumber: 34, text: 'Do not worry about tomorrow.', color: '#aacc88' }] } });
    }
    if ((path.includes('/friend-request/') || (path.endsWith(`/friends/${B}`) && method === 'DELETE')) && method !== 'GET') {
      state.friendshipRequests.push({ path, method });
      if (state.alreadyFriendsOnAdd && path.endsWith(`/friend-request/${B}`)) {
        state.relationship = 'friends';
        return reply({ msg: 'Already friends' }, 400);
      }
      if (state.failFriendship) { state.failFriendship = false; return reply({ msg: 'Could not update friendship. Please try again.' }, 500); }
      if (method === 'DELETE' || path.includes('/cancel/')) state.relationship = 'none';
      else if (path.includes('/accept/') || state.relationship === 'incoming') state.relationship = 'friends';
      else state.relationship = 'outgoing';
      return reply({ success: true, status: state.relationship === 'friends' ? 'accepted' : 'pending' });
    }
    if (path.includes('/friendship/')) return state.failRelationshipRead ? reply({ message: 'Could not check friendship.' }, 503) : reply({ relationship: state.relationship });
    if (path.endsWith('/friends-summary')) return reply({ friends: Number(state.relationship === 'friends'), incoming: Number(state.relationship === 'incoming'), outgoing: Number(state.relationship === 'outgoing') });
    if (path.endsWith('/friends')) return reply({ items: state.relationship === 'friends' ? [friend] : [], total: Number(state.relationship === 'friends'), nextCursor: null });
    if (path.endsWith('/friend-requests')) {
      const kind = url.searchParams.get('kind');
      const items = state.relationship === kind ? [{ _id: 'request1', [kind === 'incoming' ? 'from' : 'to']: friend }] : [];
      return reply({ items, total: items.length, nextCursor: null });
    }
    if (path.endsWith('/friend-suggestions')) return reply({ items: [], nextCursor: null });
    if (path.endsWith('/friends-directory/snapshot')) {
      const connected = state.relationship === 'friends';
      return reply({ items: connected ? [viewedFriend] : [], cursor: connected ? 'present' : 'absent', next: null });
    }
    if (path.endsWith('/friends-directory/sync')) {
      const connected = state.relationship === 'friends';
      const cursor = connected ? 'present' : 'absent';
      const changes = url.searchParams.get('cursor') === cursor ? []
        : [connected ? { type: 'upsert', person: viewedFriend } : { type: 'remove', id: B }];
      return reply({ changes, cursor, hasMore: false });
    }
    if (path.endsWith('/people-search')) return reply({ items: [{ ...friend, relationship: state.relationship }], nextCursor: null });
    if (path.endsWith('/search-username')) return reply([friend]);
    if (path.endsWith('/my-teams')) return reply({ teams: [] });
    return reply({ friends: [], incoming: [], outgoing: [], users: [], data: [] });
  });
  const initialFriends = startPath === '/friends/' ? Promise.all(['friends-summary', 'friend-requests'].map(name =>
    page.waitForResponse(response => new URL(response.url()).pathname.endsWith(`/users/${name}`) && response.request().method() === 'GET')
      .then(response => response.finished()))) : Promise.resolve();
  const initialFeed = page.waitForResponse(response => new URL(response.url()).pathname.endsWith('/users/testimonies') && response.request().method() === 'GET').then(response => response.finished());
  // Finish the offline avatar download before navigating away from this document.
  const initialAvatar = friendPhoto && !empty ? page.waitForResponse(response => response.url() === viewedFriend.profilePhoto && response.request().resourceType() === 'fetch').then(response => response.finished()) : Promise.resolve();
  await page.goto(`${base}${startPath}`, { waitUntil: 'domcontentloaded' });
  await Promise.all([initialFriends, initialAvatar, initialFeed]);
  if (waitForSocket) await firstSocket;
  await page.getByRole('button', { name: 'Share your testimony', exact: true }).waitFor();
  await page.getByRole('status', { name: 'Loading testimonies' }).waitFor({ state: 'hidden' });
  return { page, state, errors };
}

test('compact dark notes, full reader, and permanent friend collection', async t => {
  const { page, errors } = await setup(t, { friendPhoto: true });
  assert.equal(await page.getByTestId('testimony-cards').getByRole('article').count(), 3);
  assert.ok((await page.getByRole('region', { name: 'Friends highlights' }).boundingBox()).height < 160);
  await page.screenshot({ path: resolve(output, 'friends-desktop.png'), fullPage: true });
  assert.equal(await page.getByTestId('testimony-cards').getByRole('link').count(), 0);
  // The compact name/photo area opens the note, rather than navigating away.
  await page.getByRole('button', { name: /^Read testimony:/ }).first().click({ position: { x: 40, y: 13 } });
  const reader = page.getByRole('dialog');
  await reader.getByText('I’m learning to trust Him one small step at a time.', { exact: false }).waitFor();
  assert.equal(await reader.getByRole('button', { name: 'Edit testimony' }).count(), 0);
  const expanded = await reader.getByTestId('expanded-testimony-note').boundingBox();
  assert.ok(Math.abs(expanded.width - expanded.height) < 1);
  assert.equal(await reader.getByText('A moment of faith', { exact: true }).count(), 0);
  await page.screenshot({ path: resolve(output, 'reader-desktop.png'), animations: 'disabled' });
  assert.equal(await reader.getByRole('link', { name: 'Visit Youssef profile', exact: true }).count(), 0);
  await page.goto(`${base}/normal_UserProfile/?user=${B}`);
  await page.getByRole('heading', { name: 'Youssef', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Read testimony: A story from last week', exact: true }).waitFor();
  await page.screenshot({ path: resolve(output, 'friend-profile-desktop.png'), fullPage: true });
  assert.deepEqual(errors, []);
});

test('writing directly on a dark note restores drafts, retries, edits, and deletes', async t => {
  const { page, state, errors } = await setup(t, { failFirstPublish: true, programer: true });
  await page.getByRole('button', { name: 'Share your testimony', exact: true }).click();
  let dialog = page.getByRole('dialog');
  assert.equal(await dialog.getByRole('button', { name: 'Share', exact: true }).isDisabled(), true);
  assert.equal(await dialog.locator('input').count(), 0);
  assert.equal(await dialog.getByRole('textbox').count(), 1);
  const note = dialog.getByTestId('testimony-composer-note');
  const noteStyle = await note.evaluate(element => {
    const style = getComputedStyle(element);
    return { radius: style.borderRadius, transform: style.transform, width: element.offsetWidth, height: element.offsetHeight };
  });
  assert.equal(noteStyle.radius, '16px 16px 36px');
  assert.notEqual(noteStyle.transform, 'none');
  assert.equal(noteStyle.width, noteStyle.height, 'Compose directly on the same square pinned note as the reader');
  assert.equal(await note.locator('svg.lucide-pin').count(), 1);
  assert.equal(await note.locator('svg.lucide-heart, svg.lucide-pencil, svg.lucide-trash-2').count(), 0);
  assert.equal(await dialog.getByRole('textbox').evaluate(element => getComputedStyle(element).backgroundImage), 'none');
  const closeBox = await dialog.getByRole('button', { name: 'Close', exact: true }).boundingBox();
  assert.ok(closeBox.y + closeBox.height < (await note.boundingBox()).y, 'Close sits above the note');
  const story = 'A friend called at just the right moment. Through that conversation, God reminded me that I was not alone.';
  await dialog.getByRole('textbox', { name: 'Your testimony', exact: true }).fill(story);
  await page.keyboard.press('Escape');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: 'Share your testimony', exact: true }).click();
  dialog = page.getByRole('dialog');
  assert.equal(await dialog.getByRole('textbox', { name: 'Your testimony', exact: true }).inputValue(), story);
  await page.screenshot({ path: resolve(output, 'composer-desktop.png'), fullPage: true, animations: 'disabled' });
  await dialog.getByRole('button', { name: 'Share', exact: true }).click();
  await dialog.getByRole('alert').waitFor();
  assert.match(await dialog.getByRole('alert').innerText(), /Your draft is safe/);
  await dialog.getByRole('button', { name: 'Share', exact: true }).click();
  await dialog.waitFor({ state: 'hidden' });
  assert.equal(state.publishAttempts, 2);
  assert.equal(state.sent[0].clientId, state.sent[1].clientId);
  assert.equal(state.sent[1].verse, null);
  assert.equal(state.sent[1].body, story);
  assert.equal(state.sent[1].title, story.slice(0, 80));
  assert.equal(await page.evaluate(A => localStorage.getItem(`taspe7_testimony_draft_v1:${A}:new`), A), null);
  await page.getByRole('button', { name: `Read testimony: ${state.sent[1].title}`, exact: true }).click();
  await page.getByRole('button', { name: 'Edit testimony', exact: true }).click();
  const editedStory = 'Grace through a friend helped me take a small step forward.';
  await page.getByRole('textbox', { name: 'Your testimony', exact: true }).fill(editedStory);
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  await page.getByRole('button', { name: `Read testimony: ${editedStory}`, exact: true }).click();
  await page.getByRole('button', { name: 'Remove', exact: true }).click();
  await page.getByRole('button', { name: 'Remove testimony', exact: true }).click();
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  assert.equal(state.posts.some(item => item.body === editedStory), false);
  assert.deepEqual(errors, []);
});

test('iPhone Safari note editor fits the screen, supports Arabic, and restores focus', async t => {
  const { page, state, errors } = await setup(t, { mobile: true, programer: true, friendPhoto: true });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  await page.screenshot({ path: resolve(output, 'friends-mobile.png'), fullPage: true });
  await page.getByRole('button', { name: 'Share your testimony', exact: true }).click();
  const dialog = page.getByRole('dialog');
  const writing = dialog.getByRole('textbox', { name: 'Your testimony', exact: true });
  await writing.fill('في وسط القلق، افتكرت إن ربنا معايا. كلمة بسيطة من صديق رجعت لي السلام وشجعتني أكمل اليوم بإيمان.');
  assert.ok(parseFloat(await writing.evaluate(element => getComputedStyle(element).fontSize)) >= 16);
  assert.equal(await writing.evaluate(element => getComputedStyle(element).borderTopWidth), '0px');
  assert.equal(await writing.evaluate(element => getComputedStyle(element).direction), 'rtl');
  assert.notEqual(await dialog.getByTestId('testimony-composer-note').evaluate(element => getComputedStyle(element).backgroundColor), 'rgba(0, 0, 0, 0)');
  await page.screenshot({ path: resolve(output, 'composer-mobile-write.png'), fullPage: true, animations: 'disabled' });
  assert.equal(await dialog.getByRole('button', { name: 'Preview', exact: true }).count(), 0);
  const box = await dialog.boundingBox();
  assert.ok(box.y >= 0 && box.y + box.height <= page.viewportSize().height);
  assert.equal(await dialog.evaluate(element => element.scrollWidth <= element.clientWidth), true);
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  assert.equal(await page.getByRole('button', { name: 'Share your testimony', exact: true }).evaluate(element => element === document.activeElement), true);
  await page.getByRole('button', { name: 'Share your testimony', exact: true }).click();
  await page.getByRole('button', { name: 'Share', exact: true }).click();
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  await page.getByRole('button', { name: `Read testimony: ${state.sent[0].title}`, exact: true }).click();
  const enlarged = page.getByTestId('expanded-testimony-note');
  const enlargedBox = await enlarged.boundingBox();
  assert.ok(Math.abs(enlargedBox.width - enlargedBox.height) < 1);
  assert.ok(enlargedBox.width > 250 && enlargedBox.width < page.viewportSize().width);
  assert.equal(await enlarged.getByRole('heading').count(), 0);
  await page.screenshot({ path: resolve(output, 'reader-mobile.png'), animations: 'disabled' });
  await page.keyboard.press('Escape');
  assert.deepEqual(errors, []);
});

for (const mobile of [false, true]) test(`expanded notes fit all text without scrolling in ${mobile ? 'Safari mobile' : 'Chromium desktop'}`, async t => {
  const { page, state, errors } = await setup(t, { mobile });
  page.setDefaultTimeout(10000);
  const assertFits = async label => {
    try {
      await page.waitForFunction(() => {
        const text = document.querySelector('[aria-label="Testimony text"]');
        return text && text.scrollHeight <= text.clientHeight && text.scrollWidth <= text.clientWidth;
      });
    } catch (error) {
      const metrics = await page.getByLabel('Testimony text', { exact: true }).evaluate(text => ({
        height: text.clientHeight, scrollHeight: text.scrollHeight, width: text.clientWidth, scrollWidth: text.scrollWidth,
        font: getComputedStyle(text).fontSize, cardHeight: text.parentElement.offsetHeight,
      }));
      throw new Error(`${label}: ${JSON.stringify(metrics)}`, { cause: error });
    }
  };
  const fixtures = [
    { body: 'A quiet reminder. '.repeat(72).slice(0, 1200) },
    { body: 'وَقَالَ فِي قَلْبِي إِنَّ الرَّبَّ قَرِيبٌ. '.repeat(40).slice(0, 1200) },
    { body: 'A line of faith and hope.\n'.repeat(48).slice(0, 1200) },
    { body: 'W'.repeat(1200) },
    { body: 'An older saved story. '.repeat(150).slice(0, 3000), title: 'An older note', verse: { reference: 'Matthew 6:34', text: 'A saved verse. '.repeat(40) } },
  ];
  for (const [index, fixture] of fixtures.entries()) {
    state.posts[0] = { ...state.posts[0], verse: undefined, ...fixture, title: fixture.title || fixture.body.slice(0, 80) };
    await page.reload({ waitUntil: 'domcontentloaded' });
    const open = page.getByRole('button', { name: `Read testimony: ${state.posts[0].title}`, exact: true });
    await open.click();
    const text = page.getByLabel('Testimony text', { exact: true });
    await text.waitFor();
    await page.evaluate(() => document.fonts.ready);
    await assertFits(`Fixture ${index}`);
    assert.equal(await text.locator('p').first().textContent(), fixture.body);
    assert.equal(await text.evaluate(element => getComputedStyle(element).overflowY), 'hidden');
    assert.ok(parseFloat(await text.locator('p').first().evaluate(element => getComputedStyle(element).fontSize)) < 18);
    if (index === 1) await page.screenshot({ path: resolve(output, `reader-fitted-arabic-${mobile ? 'mobile' : 'desktop'}.png`), animations: 'disabled' });
    const card = await page.getByTestId('expanded-testimony-note').boundingBox();
    assert.ok(card.y > 0 && card.y + card.height < page.viewportSize().height);
    if (index === 0) {
      await page.setViewportSize({ width: 568, height: 320 });
      await assertFits('Landscape');
      const close = await page.getByRole('button', { name: 'Close', exact: true }).boundingBox();
      assert.ok(close.y >= 0);
      await page.setViewportSize(mobile ? { width: 390, height: 664 } : { width: 1440, height: 1100 });
    }
    await page.keyboard.press('Escape');
  }
  assert.deepEqual(errors, []);
});

for (const mobile of [false, true]) test(`blank composer publishes a single character on ${mobile ? 'Safari mobile' : 'Chromium desktop'}`, async t => {
  const { page, state, errors } = await setup(t, { empty: true, mobile });
  await page.getByRole('button', { name: 'Share your testimony', exact: true }).click();
  const dialog = page.getByRole('dialog');
  const writing = dialog.getByRole('textbox', { name: 'Your testimony', exact: true });
  const share = dialog.getByRole('button', { name: 'Share', exact: true });
  assert.equal(await writing.getAttribute('placeholder'), null);
  assert.equal(await share.isDisabled(), true);
  await writing.fill('   ');
  assert.equal(await share.isDisabled(), true);
  const character = mobile ? 'ب' : 'A';
  await writing.fill(character);
  assert.equal(await share.isEnabled(), true);
  await share.click();
  await dialog.waitFor({ state: 'hidden' });
  assert.equal(state.sent[0].body, character);
  assert.equal(state.sent[0].title, character);
  assert.deepEqual(errors, []);
});

test('note limit keeps long drafts intact and limits new writing to 1,200 characters', async t => {
  const { page, state, errors } = await setup(t, { programer: true });
  const oldDraft = 'A saved reflection. '.repeat(100);
  await page.evaluate(({ A, oldDraft }) => localStorage.setItem(`taspe7_testimony_draft_v1:${A}:new`, JSON.stringify({ body: oldDraft })), { A, oldDraft });
  await page.getByRole('button', { name: 'Share your testimony', exact: true }).click();
  const writing = page.getByRole('textbox', { name: 'Your testimony', exact: true });
  assert.equal(await writing.inputValue(), oldDraft);
  await page.getByRole('alert').filter({ hasText: 'Please shorten this note' }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Share', exact: true }).isDisabled(), true);
  await writing.fill('A'.repeat(1199));
  await writing.press('End');
  await writing.press('B');
  await writing.press('C');
  assert.equal((await writing.inputValue()).length, 1200);
  await page.getByText('1,200/1,200 characters', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Share', exact: true }).click();
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  assert.equal(state.sent[0].body.length, 1200);
  assert.deepEqual(errors, []);
});

test('client expiry removes a card while profile retains it; denied access clears shared content', async t => {
  const { page, state, errors } = await setup(t, { expiresSoon: true });
  const reads = state.socialReads.length;
  await page.clock.fastForward(31000);
  await page.getByRole('button', { name: 'Read testimony: Peace in the middle of it all', exact: true }).waitFor({ state: 'hidden' });
  assert.equal(await page.getByRole('button', { name: 'Read testimony: Peace in the middle of it all', exact: true }).count(), 0);
  assert.equal(state.socialReads.length, reads, 'expiring a note must not call the server');
  await page.goto(`${base}/normal_UserProfile/?user=${B}`);
  await page.getByRole('button', { name: 'Read testimony: Peace in the middle of it all', exact: true }).waitFor();
  state.denyProfile = true;
  await page.evaluate(() => window.dispatchEvent(new Event('taspe7:testimonies-changed')));
  await page.getByText('This profile is available only to current friends.', { exact: true }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Read testimony: Peace in the middle of it all', exact: true }).count(), 0);
  assert.deepEqual(errors, []);
});

test('empty state is only a small pinned plus tile, positioned immediately above profile settings', async t => {
  const { page, errors } = await setup(t, { empty: true, mobile: true });
  const tile = await page.getByRole('button', { name: 'Share your testimony', exact: true }).boundingBox();
  assert.ok(Math.abs(tile.width - tile.height) < 1);
  assert.ok(tile.width <= 90);
  await page.screenshot({ path: resolve(output, 'friends-empty-mobile.png'), fullPage: true });
  await page.goto(`${base}/normal_UserProfile/`);
  await page.getByRole('heading', { name: 'Your testimony highlights', exact: true }).waitFor();
  const gap = await page.getByRole('button', { name: /Bible Highlights/ }).evaluate(settings => {
    const tile = document.querySelector('[aria-label="Share your testimony"]');
    return settings.getBoundingClientRect().top - tile.getBoundingClientRect().top;
  });
  assert.ok(gap > 0 && gap < 230);
  await page.screenshot({ path: resolve(output, 'profile-compact-mobile.png'), fullPage: true });
  assert.deepEqual(errors, []);
});

test('friend profile confirms removal, locks testimonies, and supports sending and cancelling requests', async t => {
  const { page, state, errors } = await setup(t);
  await page.goto(`${base}/normal_UserProfile/?user=${B}`);
  await page.getByRole('button', { name: 'Remove friend', exact: true }).waitFor();
  assert.equal(await page.locator('dl > div').first().locator('dd').textContent(), '3');
  assert.equal(await page.locator('dl > div').nth(1).locator('dd').textContent(), '1');
  await page.getByRole('button', { name: 'Remove friend', exact: true }).click();
  await page.getByRole('button', { name: 'Keep friend', exact: true }).click();
  assert.equal(state.friendshipRequests.length, 0);
  await page.getByRole('button', { name: 'Remove friend', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Remove friend', exact: true }).click();
  await page.getByRole('button', { name: 'Add friend', exact: true }).waitFor();
  await page.getByText('Become friends to read each other’s testimonies.', { exact: true }).waitFor();
  assert.equal(await page.getByRole('button', { name: /^Read testimony:/ }).count(), 0);
  assert.equal(await page.locator('dl > div').first().locator('dd').textContent(), '2');
  await page.screenshot({ path: resolve(output, 'profile-add-friend-desktop.png'), animations: 'disabled' });
  await page.getByRole('button', { name: 'Add friend', exact: true }).click();
  await page.getByRole('button', { name: 'Cancel request', exact: true }).waitFor();
  await page.screenshot({ path: resolve(output, 'profile-request-sent-desktop.png'), animations: 'disabled' });
  await page.getByRole('button', { name: 'Cancel request', exact: true }).click();
  await page.getByRole('button', { name: 'Add friend', exact: true }).waitFor();
  assert.deepEqual(state.friendshipRequests.map(request => request.method), ['DELETE', 'POST', 'POST']);
  assert.ok(await page.evaluate(A => Number(localStorage.getItem(`taspe7_friends_dirty_${A}`)) > 0, A));
  await page.goto(`${base}/friends/`);
  await page.getByRole('button', { name: 'My Friends' }).click();
  await page.getByText('No friends yet', { exact: true }).waitFor();
  assert.deepEqual(errors, []);
});

test('incoming requests can be declined or accepted on iPhone, revealing posts and updated counts', async t => {
  const { page, state, errors } = await setup(t, { mobile: true, relationship: 'incoming' });
  await page.goto(`${base}/normal_UserProfile/?user=${B}`);
  await page.getByRole('button', { name: 'Accept request', exact: true }).waitFor();
  assert.equal(await page.getByRole('button', { name: /^Read testimony:/ }).count(), 0);
  await page.screenshot({ path: resolve(output, 'profile-incoming-mobile.png'), animations: 'disabled' });
  await page.getByRole('button', { name: 'Decline', exact: true }).click();
  await page.getByRole('button', { name: 'Add friend', exact: true }).waitFor();
  state.relationship = 'incoming';
  await page.evaluate(() => window.dispatchEvent(new Event('taspe7:friends-push')));
  await page.getByRole('button', { name: 'Accept request', exact: true }).click();
  await page.getByRole('button', { name: 'Remove friend', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Read testimony: A story from last week', exact: true }).waitFor();
  await page.getByRole('button', { name: '3 Friends', exact: true }).waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  await page.screenshot({ path: resolve(output, 'friend-profile-mobile.png'), animations: 'disabled' });
  await page.goto(`${base}/friends/`);
  await page.getByRole('button', { name: 'My Friends' }).click();
  await page.getByRole('button', { name: 'Open Youssef profile', exact: true }).waitFor();
  assert.deepEqual(errors, []);
});

test('search opens nonfriend profiles, failed requests keep the right state, and own profiles have no friend actions', async t => {
  const { page, state, errors } = await setup(t, { relationship: 'none', failFriendship: true });
  await page.getByPlaceholder('Search by @username...').fill('youssef');
  await page.getByRole('button', { name: 'Open Youssef profile', exact: true }).click();
  await page.getByRole('button', { name: 'Add friend', exact: true }).click();
  await page.getByRole('alert').getByText('Could not update friendship. Please try again.', { exact: true }).waitFor();
  assert.equal(state.relationship, 'none');
  assert.equal(await page.getByRole('button', { name: /^Read testimony:/ }).count(), 0);
  await page.getByRole('button', { name: 'Add friend', exact: true }).click();
  await page.getByRole('button', { name: 'Cancel request', exact: true }).waitFor();
  await page.goto(`${base}/normal_UserProfile/?user=${A}`);
  await page.getByRole('heading', { name: 'Alice', exact: true }).waitFor();
  await page.getByTitle('Edit Name', { exact: true }).waitFor();
  await page.getByRole('button', { name: /Bible Notes/ }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Add friend', exact: true }).count(), 0);
  assert.equal(await page.getByRole('button', { name: 'Remove friend', exact: true }).count(), 0);
  assert.deepEqual(errors, []);
});

test('the main normal profile hides private data and owner controls, including in the photo viewer, when another user visits', async t => {
  const { page, state, errors } = await setup(t, { mobile: true, friendPhoto: true });
  await page.goto(`${base}/normal_UserProfile/`);
  await page.getByRole('heading', { name: 'Alice', exact: true }).waitFor();
  const ownerHeader = page.getByTestId('profile-header-card');
  const ownerClass = await ownerHeader.getAttribute('class');
  const ownerWidth = (await ownerHeader.boundingBox()).width;
  assert.equal(await ownerHeader.getByTitle('Edit Name', { exact: true }).count(), 1);
  await page.getByRole('button', { name: /Bible Notes/ }).click();
  await page.getByText('A private reflection only Alice should see.', { exact: true }).waitFor();
  const privateReads = state.privateProfileReads;
  await page.goto(`${base}/normal_UserProfile/?user=${B}#notes`);
  await page.getByRole('heading', { name: 'Youssef', exact: true }).waitFor();
  const visitorHeader = page.getByTestId('profile-header-card');
  assert.equal(await visitorHeader.getAttribute('class'), ownerClass);
  assert.equal((await visitorHeader.boundingBox()).width, ownerWidth);
  assert.equal(await visitorHeader.getByTitle('Edit Name', { exact: true }).count(), 0);
  assert.equal(await page.getByTitle('Edit Username', { exact: true }).count(), 0);
  assert.equal(await page.getByTitle('Change Photo', { exact: true }).count(), 0);
  assert.equal(await page.locator('input[type=file]').count(), 0);
  assert.equal(await page.getByRole('button', { name: /Bible Notes|Bible Highlights|General Preferences/ }).count(), 0);
  assert.equal(await page.getByText('A private reflection only Alice should see.', { exact: true }).count(), 0);
  assert.equal(state.privateProfileReads, privateReads);
  await page.getByRole('button', { name: 'Remove friend', exact: true }).waitFor();
  await page.screenshot({ path: resolve(output, 'unified-profile-visitor-mobile.png'), animations: 'disabled' });
  await visitorHeader.getByRole('img', { name: 'Profile', exact: true }).click();
  await page.waitForFunction(() => document.querySelectorAll('img[alt="Profile"]').length === 2);
  assert.equal(await page.getByTitle('Change Photo', { exact: true }).count(), 0);
  assert.equal(await page.getByTitle('Remove Photo', { exact: true }).count(), 0);
  await page.mouse.click(5, 400);
  await page.waitForFunction(() => document.querySelectorAll('img[alt="Profile"]').length === 1);
  await page.getByRole('navigation', { name: 'Primary navigation' }).getByRole('link', { name: 'Profile', exact: true }).click();
  await page.waitForURL(/\/normal_UserProfile\/?$/);
  await page.getByRole('heading', { name: 'Alice', exact: true }).waitFor();
  await page.getByRole('button', { name: /Bible Notes/ }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Remove friend', exact: true }).count(), 0);
  await page.screenshot({ path: resolve(output, 'unified-profile-owner-mobile.png'), fullPage: true, animations: 'disabled' });
  assert.deepEqual(errors, []);
});

test('the separate friend-profile page is removed', async t => {
  const { page, errors } = await setup(t);
  const response = await page.goto(`${base}/friend-profile/?user=${B}`);
  assert.equal(response.status(), 404);
  assert.deepEqual(errors, []);
});

test('accepted friends never show Add friend when profile friendship metadata is missing', async t => {
  const { page, state, errors } = await setup(t, { mobile: true, omitProfileMetadata: true });
  await page.goto(`${base}/normal_UserProfile/?user=${B}`);
  await page.getByRole('button', { name: 'Remove friend', exact: true }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Add friend', exact: true }).count(), 0);
  assert.equal(state.friendshipRequests.length, 0);
  await page.screenshot({ path: resolve(output, 'friendship-status-fixed-mobile.png'), animations: 'disabled' });
  assert.deepEqual(errors, []);
});

test('fresh Friends data overrides stale profile metadata, including after refresh', async t => {
  const { page, state, errors } = await setup(t, { profileRelationship: 'none' });
  await page.goto(`${base}/normal_UserProfile/?user=${B}`);
  await page.getByRole('button', { name: 'Remove friend', exact: true }).waitFor();
  await page.evaluate(() => window.dispatchEvent(new Event('taspe7:friends-push')));
  await page.getByRole('button', { name: 'Remove friend', exact: true }).click();
  await page.getByRole('button', { name: 'Keep friend', exact: true }).click();
  assert.equal(await page.getByRole('button', { name: 'Add friend', exact: true }).count(), 0);
  assert.equal(state.friendshipRequests.length, 0);
  assert.deepEqual(errors, []);
});

test('Already friends from the server corrects the button instead of leaving a red error and Add friend', async t => {
  const { page, state, errors } = await setup(t, { relationship: 'none', profileRelationship: 'none' });
  await page.goto(`${base}/normal_UserProfile/?user=${B}`);
  await page.getByRole('button', { name: 'Add friend', exact: true }).waitFor();
  state.alreadyFriendsOnAdd = true;
  await page.getByRole('button', { name: 'Add friend', exact: true }).click();
  await page.getByRole('button', { name: 'Remove friend', exact: true }).waitFor();
  await page.getByText('You are already friends.', { exact: true }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Add friend', exact: true }).count(), 0);
  assert.deepEqual(await page.getByTestId('profile-header-card').getByRole('alert').allTextContents(), []);
  assert.equal(state.friendshipRequests.length, 1);
  assert.deepEqual(errors, []);
});

test('a failed friendship lookup offers retry without guessing Add friend', async t => {
  const { page, state, errors } = await setup(t, { omitProfileMetadata: true });
  state.failRelationshipRead = true;
  await page.goto(`${base}/normal_UserProfile/?user=${B}`);
  await page.getByRole('button', { name: 'Retry friendship check', exact: true }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Add friend', exact: true }).count(), 0);
  state.failRelationshipRead = false;
  await page.getByRole('button', { name: 'Retry friendship check', exact: true }).click();
  await page.getByRole('button', { name: 'Remove friend', exact: true }).waitFor();
  assert.deepEqual(errors, []);
});

test('active notes explain blocked sharing with a toast on Friends and the main profile; editing stays available', async t => {
  const { page, state, errors } = await setup(t);
  const add = page.getByRole('button', { name: 'Share your testimony', exact: true });
  assert.equal(await add.isDisabled(), true);
  await page.getByText('Note active', { exact: true }).waitFor();
  assert.equal(await add.evaluate(element => element.disabled), false);
  await add.click({ force: true });
  await page.getByText('Share again when your note disappears.', { exact: true }).waitFor();
  assert.equal(await page.getByRole('dialog').count(), 0);
  assert.equal(state.publishAttempts, 0);
  assert.equal(await page.getByText(/24h left/).count(), 0);
  await page.goto(`${base}/normal_UserProfile/`);
  await page.getByText('Note active', { exact: true }).waitFor();
  assert.equal(await add.isDisabled(), true);
  await add.focus();
  await add.press('Enter');
  await page.getByText('Share again when your note disappears.', { exact: true }).waitFor();
  assert.equal(await page.getByRole('dialog').count(), 0);
  await page.getByRole('button', { name: 'Read testimony: A prayer, quietly answered', exact: true }).click();
  await page.getByRole('button', { name: 'Edit testimony', exact: true }).click();
  await page.getByRole('textbox', { name: 'Your testimony', exact: true }).fill('I can still improve the note I already shared.');
  assert.equal(await page.getByRole('button', { name: 'Save changes', exact: true }).isEnabled(), true);
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  assert.equal(await add.isDisabled(), true);
  assert.deepEqual(errors, []);
});

test('publishing blocks another active note and deletion immediately allows a replacement, including after reload', async t => {
  const { page, errors } = await setup(t, { empty: true, mobile: true });
  const add = page.getByRole('button', { name: 'Share your testimony', exact: true });
  await add.click();
  const story = 'Today a quiet prayer brought peace to my heart.';
  await page.getByRole('textbox', { name: 'Your testimony', exact: true }).fill(story);
  await page.getByRole('button', { name: 'Share', exact: true }).click();
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  await page.getByText('Note active', { exact: true }).waitFor();
  assert.equal(await add.isDisabled(), true);
  await add.click({ force: true });
  await page.getByText('Share again when your note disappears.', { exact: true }).waitFor();
  await page.getByRole('button', { name: `Read testimony: ${story}`, exact: true }).click();
  await page.getByRole('button', { name: 'Remove', exact: true }).click();
  await page.getByRole('button', { name: 'Remove testimony', exact: true }).click();
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  await page.waitForFunction(() => document.querySelector('[aria-label="Share your testimony"]')?.getAttribute('aria-disabled') === 'false');
  assert.equal(await add.isEnabled(), true);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.querySelector('[aria-label="Share your testimony"]')?.getAttribute('aria-disabled') === 'false');
  await add.click();
  await page.getByRole('textbox', { name: 'Your testimony', exact: true }).fill('A new note after removing the previous one.');
  await page.getByRole('button', { name: 'Share', exact: true }).click();
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  await page.getByRole('button', { name: 'Read testimony: A new note after removing the previous one.', exact: true }).waitFor();
  assert.deepEqual(errors, []);
});

for (const startPath of ['/friends/', '/normal_UserProfile/']) test(`deleting a note on another device unlocks sharing immediately on ${startPath}`, async t => {
  const { page, state, errors } = await setup(t, { startPath });
  const add = page.getByRole('button', { name: 'Share your testimony', exact: true });
  await page.getByText('Note active', { exact: true }).waitFor();
  const own = state.posts.find(item => item.author._id === A);
  state.posts = state.posts.filter(item => item._id !== own._id);
  state.publishNote({ id: own._id, authorId: A, action: 'deleted', notesVersion: ++state.notesVersions[A] });
  await page.waitForFunction(() => document.querySelector('[aria-label="Share your testimony"]')?.getAttribute('aria-disabled') === 'false');
  await add.click();
  await page.getByRole('textbox', { name: 'Your testimony', exact: true }).waitFor();
  assert.deepEqual(errors, []);
});

test('sharing enables automatically when the active note expires', async t => {
  const { page, state, errors } = await setup(t, { empty: true, cooldownSoon: true });
  const add = page.getByRole('button', { name: 'Share your testimony', exact: true });
  assert.equal(await add.isDisabled(), true);
  const reads = state.socialReads.length;
  await page.clock.fastForward(21000);
  assert.equal(await add.isEnabled(), true);
  assert.equal(state.socialReads.length, reads, 'unlocking sharing must not call the server');
  await add.click();
  await page.getByRole('textbox', { name: 'Your testimony', exact: true }).waitFor();
  assert.deepEqual(errors, []);
});

test('PROGRAMER can publish successive notes without waiting', async t => {
  const { page, state, errors } = await setup(t, { empty: true, programer: true });
  for (const story of ['First testimony about faith and hope.', 'Another testimony from this same day.']) {
    await page.getByRole('button', { name: 'Share your testimony', exact: true }).click();
    await page.getByRole('textbox', { name: 'Your testimony', exact: true }).fill(story);
    await page.getByRole('button', { name: 'Share', exact: true }).click();
    await page.getByRole('dialog').waitFor({ state: 'hidden' });
  }
  assert.equal(state.publishAttempts, 2);
  assert.notEqual(state.sent[0].clientId, state.sent[1].clientId);
  assert.deepEqual(errors, []);
});

test('a note published on another device blocks a stale composer and preserves its draft', async t => {
  const { page, state, errors } = await setup(t, { empty: true });
  await page.getByRole('button', { name: 'Share your testimony', exact: true }).click();
  const story = 'Keep this draft even when another device publishes first.';
  await page.getByRole('textbox', { name: 'Your testimony', exact: true }).fill(story);
  state.nextPublishAt = Date.now() + 86400000;
  state.posts.push({ _id: '777777777777777777777777', title: 'Published from another device', body: 'An active note from another device.', author: owner,
    style: 'olive', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), feedExpiresAt: new Date(state.nextPublishAt).toISOString() });
  await page.getByRole('button', { name: 'Share', exact: true }).click();
  await page.getByRole('dialog').getByRole('alert').waitFor();
  await page.getByText('Share again when your note disappears.', { exact: true }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Share', exact: true }).isDisabled(), true);
  assert.equal(await page.getByRole('textbox', { name: 'Your testimony', exact: true }).inputValue(), story);
  await page.keyboard.press('Escape');
  assert.equal(JSON.parse(await page.evaluate(A => localStorage.getItem(`taspe7_testimony_draft_v1:${A}:new`), A)).body, story);
  assert.deepEqual(errors, []);
});

test('idle Friends page makes no periodic social requests; manual refresh fetches changes', async t => {
  const { page, state, errors } = await setup(t, { expiresSoon: true });
  const reads = state.socialReads.length;
  const feedReads = state.socialReads.filter(path => path.endsWith('/testimonies')).length;
  await page.clock.fastForward(5 * 60000);
  assert.equal(state.socialReads.length, reads);
  const removed = state.posts.find(item => item._id === '333333333333333333333333');
  state.posts = state.posts.filter(item => item !== removed);
  await page.getByRole('button', { name: 'Refresh testimonies', exact: true }).click();
  await page.getByRole('heading', { name: removed.title, exact: true }).waitFor({ state: 'hidden' });
  assert.equal(state.socialReads.filter(path => path.endsWith('/testimonies')).length, feedReads + 1);
  assert.deepEqual(errors, []);
});

test('idle visitor profile does not poll notes or friendship status', async t => {
  const { page, state, errors } = await setup(t);
  await page.goto(`${base}/normal_UserProfile/?user=${B}`);
  await page.getByRole('button', { name: 'Remove friend', exact: true }).waitFor();
  await page.clock.install();
  const reads = state.socialReads.length;
  await page.clock.fastForward(5 * 60000);
  assert.equal(state.socialReads.length, reads);
  assert.deepEqual(errors, []);
});

test('hidden pages skip refreshes and returning fetches the latest notes and friendships', async t => {
  const { page, state, errors } = await setup(t);
  const reads = state.socialReads.length;
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('taspe7:friends-push'));
    window.dispatchEvent(new Event('taspe7:testimonies-changed'));
  });
  assert.equal(state.socialReads.length, reads);
  const removed = state.posts.find(item => item._id === '333333333333333333333333');
  state.posts = state.posts.filter(item => item !== removed);
  const finished = Promise.all(['friends', 'friend-requests', 'testimonies'].map(name => page.waitForResponse(response => new URL(response.url()).pathname.endsWith(`/users/${name}`) && response.request().method() === 'GET').then(response => response.finished())));
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await finished;
  await page.getByRole('heading', { name: removed.title, exact: true }).waitFor({ state: 'hidden' });
  assert.equal(state.socialReads.length, reads + 3);
  assert.deepEqual(errors, []);
});

test('only the opened note shows a heart, which reacts from its padded area and persists', async t => {
  const { page, state, errors } = await setup(t, { friendPhoto: true });
  const note = page.getByRole('button', { name: 'Read testimony: Peace in the middle of it all', exact: true });
  const card = note.locator('..');
  assert.equal(await card.getByRole('button', { name: 'Love this note', exact: true }).count(), 0);
  await note.click();
  const reader = page.getByRole('dialog', { name: 'Testimony', exact: true });
  await reader.waitFor();
  let heart = reader.getByRole('button', { name: 'Love this note', exact: true });
  const bounds = await reader.getByTestId('expanded-testimony-note').boundingBox(), button = await heart.boundingBox();
  assert.ok(button.width <= 34 && button.height <= 34);
  assert.ok(button.x < bounds.x + 20 && button.y > bounds.y + bounds.height / 2);
  assert.equal(await heart.innerText(), '', 'the reaction displays only the heart icon');
  const reads = state.socialReads.length;
  await page.screenshot({ path: resolve(output, 'love-fixed-desktop.png'), animations: 'disabled' });
  const saved = page.waitForResponse(response => response.url().endsWith('/love') && response.request().method() === 'PUT').then(response => response.finished());
  await heart.click({ position: { x: 3, y: 3 } });
  await reader.getByRole('status', { name: '1 love', exact: true }).waitFor();
  assert.equal(await reader.isVisible(), true);
  assert.equal(state.socialReads.length, reads);
  await saved;
  assert.equal(state.loveRequests.length, 1);
  assert.equal(state.loveNotifications.length, 1);
  await page.reload({ waitUntil: 'domcontentloaded' });
  assert.equal(await card.getByRole('button', { name: 'Remove love', exact: true }).count(), 0);
  await note.click();
  heart = reader.getByRole('button', { name: 'Remove love', exact: true });
  assert.equal(await heart.getAttribute('aria-pressed'), 'true');
  const removed = page.waitForResponse(response => response.url().endsWith('/love') && response.request().method() === 'DELETE').then(response => response.finished());
  await heart.click();
  await reader.getByRole('status', { name: '1 love', exact: true }).waitFor({ state: 'hidden' });
  await removed;
  assert.equal(state.loveRequests.at(-1).method, 'DELETE');
  await reader.getByRole('button', { name: 'Love this note', exact: true }).click({ position: { x: 3, y: 3 } });
  await reader.getByRole('status', { name: '1 love', exact: true }).waitFor();
  assert.equal(await reader.isVisible(), true);
  assert.deepEqual(errors, []);
});

test('normal taps still open notes and owners cannot react to themselves', async t => {
  const { page, state, errors } = await setup(t);
  const note = page.getByRole('button', { name: 'Read testimony: Peace in the middle of it all', exact: true });
  await note.click();
  await page.getByRole('dialog', { name: 'Testimony', exact: true }).waitFor();
  await page.keyboard.press('Escape');
  const own = page.getByRole('button', { name: 'Read testimony: A prayer, quietly answered', exact: true });
  assert.equal(await own.locator('..').getByRole('button', { name: 'Love this note', exact: true }).count(), 0);
  assert.equal(state.loveRequests.length, 0);
  assert.deepEqual(errors, []);
});

test('iPhone opened-note heart supports touch, keyboard activation, and retry after a failed save', async t => {
  const { page, state, errors } = await setup(t, { mobile: true, failFirstLove: true });
  const note = page.getByRole('button', { name: 'Read testimony: Peace in the middle of it all', exact: true });
  assert.equal(await note.locator('..').getByRole('button', { name: 'Love this note', exact: true }).count(), 0);
  await note.tap();
  const card = page.getByRole('dialog', { name: 'Testimony', exact: true });
  const heart = card.getByRole('button', { name: 'Love this note', exact: true });
  await page.screenshot({ path: resolve(output, 'love-fixed-mobile.png'), animations: 'disabled' });
  await heart.tap({ position: { x: 3, y: 3 } });
  await page.getByText('Could not save your reaction. Please try again.', { exact: true }).waitFor();
  assert.equal(await card.getByRole('status', { name: '1 love', exact: true }).count(), 0);
  assert.equal(await card.isVisible(), true);
  await heart.tap();
  await card.getByRole('status', { name: '1 love', exact: true }).waitFor();
  const unlike = card.getByRole('button', { name: 'Remove love', exact: true });
  await unlike.focus();
  const removed = page.waitForResponse(response => response.url().endsWith('/love') && response.request().method() === 'DELETE').then(response => response.finished());
  await page.keyboard.press('Space');
  await card.getByRole('status', { name: '1 love', exact: true }).waitFor({ state: 'hidden' });
  await removed;
  assert.equal(state.loveRequests.length, 3);
  assert.deepEqual(errors, []);
});

for (const [path, authorId] of [['/friends/', A], ['/normal_UserProfile/', A], [`/normal_UserProfile/?user=${B}`, B]]) {
  test(`touch entry points keep note and loved-by focus borderless on ${path}`, async t => {
    const { page, state } = await setup(t, { mobile: true });
    const item = state.posts.find(note => note.author._id === authorId);
    if (path !== '/friends/') await page.goto(base + path);
    await page.waitForLoadState('networkidle');
    await page.getByRole('button', { name: `Read testimony: ${item.title}`, exact: true }).tap();
    const dialog = page.getByRole('dialog', { name: 'Testimony', exact: true });
    await page.waitForFunction(() => document.activeElement?.hasAttribute('data-note-surface'));
    assert.equal(await dialog.getByTestId('expanded-testimony-note').evaluate(el => getComputedStyle(el).outlineStyle), 'none', path);
    if (authorId === A) {
      const trigger = dialog.getByRole('button', { name: 'See who loved this note' });
      await trigger.focus();
      assert.equal(await trigger.evaluate(el => getComputedStyle(el).outlineStyle), 'none', path);
      await trigger.tap();
      const sheet = dialog.getByRole('region', { name: 'People who loved your note' });
      await sheet.waitFor();
      assert.equal(await sheet.evaluate(el => getComputedStyle(el).outlineStyle), 'none', path);
    }
  });
}

test('profile note rail scrolls older notes and hands an outward touch swipe to Friends', async t => {
  const { page, state } = await setup(t, { mobileChrome: true });
  const own = state.posts.find(note => note.author._id === A);
  for (let i = 0; i < 8; i++) state.posts.push({ ...own, _id: i.toString(16).padStart(24, '0') });
  state.notesVersions[A]++;
  await page.goto(base + '/normal_UserProfile/');
  const rail = page.locator('[data-page-swipe="at-edge"]');
  await page.locator('[data-page-swipe="at-edge"][data-loaded-notes="9"]').waitFor();
  await rail.locator('[data-profile-note]').first().waitFor();
  await rail.scrollIntoViewIfNeeded();
  const bounds = await rail.boundingBox();
  const y = bounds.y + bounds.height / 2;
  const client = await page.context().newCDPSession(page);
  const drag = async (from, to) => {
    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: from, y }] });
    for (let step = 1; step <= 8; step++) {
      await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: from + (to - from) * step / 8, y }] });
    }
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  const settled = rail.evaluate(el => new Promise(resolve => el.addEventListener('scrollend', resolve, { once: true })));
  await drag(320, 60);
  await page.waitForFunction(() => document.querySelector('[data-page-swipe="at-edge"]').scrollLeft > 5);
  assert.equal(new URL(page.url()).pathname, '/normal_UserProfile/');
  await settled;
  await rail.evaluate(el => el.scrollTo({ left: 0, behavior: 'instant' }));
  assert.ok(await rail.evaluate(el => el.scrollLeft <= 1));
  await drag(60, 330);
  await page.waitForURL(base + '/friends/');
});

test('an author push refreshes counts and tapping it can open an archived note', async t => {
  const { page, state, errors } = await setup(t);
  const own = state.posts.find(item => item.author._id === A);
  own.loveCount = 1;
  await page.evaluate(A => window.dispatchEvent(new CustomEvent('taspe7:testimony-push', { detail: { authorId: A, title: 'Youssef loved your note' } })), A);
  await page.getByText('Youssef loved your note', { exact: true }).waitFor();
  assert.equal(await page.getByRole('status', { name: '1 love', exact: true }).count(), 0);
  own.createdAt = new Date(Date.now() - 4 * 86400000).toISOString();
  own.feedExpiresAt = new Date(Date.now() - 3 * 86400000).toISOString();
  await page.goto(`${base}/friends/?note=${own._id}`);
  const dialog = page.getByRole('dialog', { name: 'Testimony', exact: true });
  await dialog.waitFor();
  await dialog.getByText(own.body, { exact: true }).waitFor();
  const lovedBy = dialog.getByRole('button', { name: 'See who loved this note' });
  const note = dialog.getByTestId('expanded-testimony-note');
  await page.waitForFunction(() => document.activeElement?.hasAttribute('data-note-surface'));
  assert.equal(await note.evaluate(el => getComputedStyle(el).outlineStyle), 'none');
  await lovedBy.click();
  const sheet = dialog.getByRole('region', { name: 'People who loved your note' });
  await sheet.waitFor();
  await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'People who loved your note');
  assert.equal(await sheet.evaluate(el => getComputedStyle(el).outlineStyle), 'none');
  await dialog.getByRole('button', { name: 'Close loved by list' }).click({ position: { x: 5, y: 5 } });
  await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'See who loved this note');
  assert.equal(await lovedBy.evaluate(el => getComputedStyle(el).outlineStyle), 'none');
  await page.keyboard.press('Escape');
  await page.evaluate(id => {
    const event = new CustomEvent('taspe7:open-testimony', { detail: { href: `/friends/?note=${id}` }, cancelable: true });
    window.dispatchEvent(event);
  }, own._id);
  await dialog.waitFor();
  assert.deepEqual(errors, []);
});

test('authors see reactor names and photos on their opened profile note, with pagination and profile links', async t => {
  const { page, state, errors } = await setup(t, { mobile: true, friendPhoto: true });
  state.posts.find(item => item.author._id === A).loveCount = 21;
  state.posts.find(item => item.author._id === A).loveVersion = 21;
  state.reactorUsers = [{ ...friend, profilePhoto: 'https://avatars.example.test/friend.png' }, ...Array.from({ length: 20 }, (_, i) => ({ _id: (i + 1).toString(16).padStart(24, '0'), Name: `Friend ${i + 1}`, username: `friend${i + 1}`, profilePhoto: null }))];
  await page.waitForLoadState('networkidle');
  await page.goto(`${base}/normal_UserProfile/`);
  await page.getByRole('button', { name: 'Read testimony: A prayer, quietly answered', exact: true }).click();
  const reader = page.getByRole('dialog', { name: 'Testimony', exact: true });
  const who = reader.getByRole('button', { name: 'See who loved this note', exact: true });
  await who.getByText('Loved by', { exact: true }).waitFor();
  await who.getByText('+17', { exact: true }).waitFor();
  assert.equal(await who.locator('[class*="lovePreviewAvatar"]').count(), 4);
  assert.equal(await who.locator('svg').count(), 0, 'own notes use avatars instead of a heart');
  assert.ok(state.reactorReads <= 1, 'prefetch only the opened own note, once');
  await who.getByRole('img', { name: 'Youssef', exact: true }).click();
  const list = reader.getByRole('region', { name: 'People who loved your note', exact: true });
  await list.getByRole('link', { name: 'Visit Youssef profile', exact: true }).waitFor();
  await list.getByRole('img', { name: 'Youssef', exact: true }).waitFor();
  assert.equal(await list.getByRole('link').count(), 20);
  await list.getByRole('button', { name: 'Show more', exact: true }).click();
  await list.getByRole('link', { name: 'Visit Friend 20 profile', exact: true }).waitFor();
  assert.equal(await list.getByRole('link').count(), 21);
  assert.equal(state.reactorReads, 2, 'one first page and one requested pagination page');
  assert.equal(await list.evaluate(element => element.scrollWidth <= element.clientWidth), true);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  await page.screenshot({ path: resolve(output, 'note-reactors-mobile.png'), animations: 'disabled' });
  await list.getByRole('button', { name: 'Close loved by list', exact: true }).click();
  await reader.getByLabel('Testimony text', { exact: true }).waitFor();
  await who.getByText('+17', { exact: true }).click();
  assert.equal(await list.getByRole('link').count(), 21, 'cached pages appear immediately on reopening');
  assert.equal(await list.getByRole('status').count(), 0);
  assert.equal(state.reactorReads, 2, 'reopening does not recheck the server');
  await page.keyboard.press('Escape');
  state.failReactors = true;
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: 'Read testimony: A prayer, quietly answered', exact: true }).click();
  await who.click();
  assert.equal(await list.getByRole('link').count(), 20, 'first page survives a reload');
  assert.equal(await list.getByRole('status').count(), 0);
  assert.equal(state.reactorReads, 2, 'fresh device cache also avoids requests after reload');
  await list.getByRole('link', { name: 'Visit Youssef profile', exact: true }).click();
  await page.getByRole('heading', { name: 'Youssef', exact: true }).waitFor();
  assert.equal(await page.getByRole('dialog', { name: 'Testimony', exact: true }).count(), 0);
  assert.deepEqual(errors, []);
});

for (const editing of [false, true]) {
  test(`five-minute note editing window expires automatically in the ${editing ? 'editor' : 'reader'}`, async t => {
    const { page, state } = await setup(t);
    await page.waitForLoadState('networkidle');
    const now = Date.now();
    await page.clock.install({ time: new Date(now) });
    await page.clock.pauseAt(new Date(now + 500));
    state.posts.find(item => item.author._id === A).createdAt = new Date(now - 290000).toISOString();
    await page.goto(`${base}/normal_UserProfile/`);
    await page.getByRole('button', { name: 'Read testimony: A prayer, quietly answered', exact: true }).click();
    const reader = page.getByRole('dialog', { name: 'Testimony', exact: true });
    await reader.getByRole('button', { name: 'Note options', exact: true }).click();
    await reader.getByRole('menuitem', { name: 'Edit', exact: true }).waitFor();
    if (editing) await reader.getByRole('menuitem', { name: 'Edit', exact: true }).click();
    await page.clock.runFor(10001);
    if (editing) {
      await page.getByText('The 5-minute editing window has ended.', { exact: true }).waitFor();
      assert.equal(await page.getByRole('button', { name: 'Save changes', exact: true }).isDisabled(), true);
    } else {
      const options = reader.getByRole('button', { name: 'Note options', exact: true });
      if (await options.getAttribute('aria-expanded') === 'false') await options.click();
      assert.equal(await reader.getByRole('menuitem', { name: 'Edit', exact: true }).count(), 0);
      assert.equal(await reader.getByRole('menuitem', { name: 'Delete', exact: true }).isVisible(), true);
    }
  });
}

test('own note loved-by sheet opens with swipe up and dismisses without replacing the note', async t => {
  const { page, state, errors } = await setup(t, { mobile: true });
  const own = state.posts.find(item => item.author._id === A);
  own.loveCount = 21; own.loveVersion = 21;
  state.reactorUsers = [friend, ...Array.from({ length: 20 }, (_, i) => ({ _id: (i + 1).toString(16).padStart(24, '0'), Name: `Friend ${i + 1}`, username: `friend${i + 1}` }))];
  await page.waitForLoadState('networkidle');
  await page.goto(`${base}/normal_UserProfile/`);
  await page.getByRole('button', { name: 'Read testimony: A prayer, quietly answered', exact: true }).click();
  const reader = page.getByRole('dialog', { name: 'Testimony', exact: true });
  const note = reader.getByTestId('expanded-testimony-note');
  await note.evaluate(element => { window.__sheetNote = element; });
  const gesture = async (target, from, to) => target.evaluate((element, { from, to }) => {
    for (const [type, y] of [['touchstart', from], ['touchmove', to], ['touchend', to]]) {
      const event = new Event(type, { bubbles: true });
      const touch = { clientX: 150, clientY: y };
      Object.defineProperties(event, { touches: { value: type !== 'touchend' ? [touch] : [] }, changedTouches: { value: [touch] } });
      element.dispatchEvent(event);
    }
  }, { from, to });
  const initialBox = await note.boundingBox();
  const lowerY = initialBox.y + initialBox.height * .85;
  const upperY = initialBox.y + initialBox.height * .25;
  const text = reader.getByLabel('Testimony text', { exact: true });
  await gesture(text, upperY, upperY - 100);
  assert.equal(await reader.locator('[data-reactor-sheet]').isVisible(), false, 'upper-half gestures must not open the sheet');
  const touch = async (type, y) => text.evaluate((element, { type, y }) => {
    const event = new Event(type, { bubbles: true, cancelable: true });
    const point = { clientX: 150, clientY: y };
    Object.defineProperties(event, { touches: { value: type === 'touchend' || type === 'touchcancel' ? [] : [point] }, changedTouches: { value: [point] } });
    element.dispatchEvent(event);
  }, { type, y });
  await touch('touchstart', lowerY);
  await touch('touchmove', lowerY - 20);
  const preview = await reader.locator('[data-reactor-sheet]').evaluate(element => ({ height: element.offsetHeight, y: new DOMMatrix(getComputedStyle(element).transform).m42 }));
  assert.ok(Math.abs(preview.y - (preview.height - 20)) < 1, 'opening sheet follows the finger before release');
  await touch('touchcancel', lowerY - 20);
  await reader.locator('[data-reactor-sheet]').waitFor({ state: 'hidden' });
  const limit = await note.evaluate(element => Math.min(100, element.clientHeight * .25));
  await touch('touchstart', lowerY);
  await touch('touchmove', lowerY - limit);
  const capped = await reader.locator('[data-reactor-sheet]').evaluate(element => element.offsetHeight - new DOMMatrix(getComputedStyle(element).transform).m42);
  assert.ok(Math.abs(capped - limit) < 1, 'sheet follows the finger to the preview threshold');
  await touch('touchend', lowerY - limit);
  await reader.locator('[data-reactor-sheet]').waitFor({ state: 'hidden' });
  await gesture(text, lowerY, lowerY - limit - 40);
  const list = reader.getByRole('region', { name: 'People who loved your note', exact: true });
  await list.waitFor();
  const sheetBox = await reader.locator('[data-reactor-sheet]').boundingBox();
  assert.equal(await list.evaluate(el => getComputedStyle(el).outlineStyle), 'none');
  const noteBox = await note.boundingBox();
  assert.ok(sheetBox.height < noteBox.height * .7, 'list occupies only the lower portion of the note');
  assert.equal(await note.evaluate(element => window.__sheetNote === element), true);
  // The sheet follows the finger before release, and cancelled gestures snap back.
  await list.evaluate(element => {
    for (const [type, y] of [['touchstart', 250], ['touchmove', 270]]) {
      const event = new Event(type, { bubbles: true, cancelable: true });
      const touch = { clientX: 150, clientY: y };
      Object.defineProperties(event, { touches: { value: [touch] }, changedTouches: { value: [touch] } });
      element.dispatchEvent(event);
    }
  });
  assert.equal(await reader.locator('[data-reactor-sheet]').evaluate(element => element.style.transform), 'translate3d(0px, 20px, 0px)');
  await list.dispatchEvent('touchcancel');
  assert.equal(await reader.locator('[data-reactor-sheet]').evaluate(element => element.style.transform), 'translate3d(0px, 0px, 0px)');
  assert.equal(await list.isVisible(), true);
  const scroller = list.locator('[data-reactor-scroll]');
  await list.getByText('@youssef', { exact: true }).waitFor();
  await scroller.evaluate(element => { element.scrollTop = 30; });
  await gesture(scroller, 250, 350);
  assert.equal(await list.isVisible(), true, 'a list-scroll gesture must not dismiss the sheet');
  await scroller.evaluate(element => { element.scrollTop = 0; });
  await gesture(list, 250, 350);
  await list.waitFor({ state: 'detached' });
  await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'See who loved this note');
  assert.equal(await reader.getByRole('button', { name: 'See who loved this note' }).evaluate(el => getComputedStyle(el).outlineStyle), 'none');
  await reader.getByRole('button', { name: 'See who loved this note', exact: true }).click();
  await list.waitFor();
  await page.keyboard.press('Escape');
  await list.waitFor({ state: 'detached' });
  assert.equal(await reader.isVisible(), true);
  await reader.getByRole('button', { name: 'See who loved this note', exact: true }).click();
  await list.waitFor();
  const scrim = reader.getByRole('button', { name: 'Close loved by list', exact: true }).first();
  await scrim.click({ position: { x: 10, y: 10 } });
  await list.waitFor({ state: 'detached' });
  assert.equal(await reader.isVisible(), true);
  assert.deepEqual(errors, []);
});

test('loved-by sheet preserves native touch scrolling inside its users list', async t => {
  const { page, state, errors } = await setup(t);
  const own = state.posts.find(item => item.author._id === A);
  own.loveCount = 21; own.loveVersion = 21;
  state.reactorUsers = Array.from({ length: 21 }, (_, i) => ({ _id: (i + 1).toString(16).padStart(24, '0'), Name: `Friend ${i + 1}`, username: `friend${i + 1}` }));
  await page.waitForLoadState('networkidle');
  await page.goto(`${base}/normal_UserProfile/`);
  await page.getByRole('button', { name: 'Read testimony: A prayer, quietly answered', exact: true }).click();
  const reader = page.getByRole('dialog', { name: 'Testimony', exact: true });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true });
  const note = reader.getByTestId('expanded-testimony-note');
  await note.scrollIntoViewIfNeeded();
  const noteBox = await note.boundingBox();
  const startX = noteBox.x + noteBox.width / 2, startY = noteBox.y + noteBox.height * .8;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: startX, y: startY }] });
  for (let i = 1; i <= 8; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: startX, y: startY - 60 * i / 8 }] });
    await page.evaluate(() => new Promise(requestAnimationFrame));
  }
  assert.equal(await reader.locator('[data-sheet-open]').getAttribute('data-sheet-open'), 'false', 'opening drag stays interactive until release');
  assert.equal(await reader.locator('[data-reactor-sheet]').isVisible(), true, 'native opening drag reveals the sheet before release');
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await reader.locator('[data-reactor-sheet]').waitFor({ state: 'hidden' });
  await reader.getByRole('button', { name: 'See who loved this note', exact: true }).click();
  await reader.getByRole('region', { name: 'People who loved your note', exact: true }).waitFor();
  const scroller = reader.locator('[data-reactor-scroll]');
  await scroller.getByRole('link').first().waitFor();
  await reader.locator('[data-reactor-sheet]').evaluate(element => Promise.all(element.getAnimations().map(animation => animation.finished)));
  const box = await scroller.boundingBox();
  const x = box.x + box.width / 2, y = box.y + box.height * .8;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  for (let i = 1; i <= 8; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - box.height * .6 * i / 8 }] });
    await page.evaluate(() => new Promise(requestAnimationFrame));
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForFunction(() => document.querySelector('[data-reactor-scroll]')?.scrollTop > 0);
  assert.equal(await reader.locator('[data-reactor-sheet]').isVisible(), true);
  assert.deepEqual(errors, []);
});

test('reaction list handles empty notes and retry; friends cannot open another author reaction list', async t => {
  const { page, state, errors } = await setup(t);
  const own = state.posts.find(item => item.author._id === A);
  own.loveCount = 1; own.loveVersion = 1;
  state.failReactors = true;
  await page.goto(`${base}/normal_UserProfile/`);
  await page.getByRole('button', { name: 'Read testimony: A prayer, quietly answered', exact: true }).click();
  const reader = page.getByRole('dialog', { name: 'Testimony', exact: true });
  await reader.getByRole('button', { name: 'See who loved this note', exact: true }).click();
  await reader.getByRole('button', { name: 'Retry reactions', exact: true }).waitFor();
  state.failReactors = false;
  own.loveCount = 0; own.loveVersion = 2;
  await reader.getByRole('button', { name: 'Retry reactions', exact: true }).click();
  await reader.getByText('No loves yet.', { exact: true }).waitFor();
  await page.keyboard.press('Escape');
  const reads = state.reactorReads;
  await page.goto(`${base}/normal_UserProfile/?user=${B}`);
  await page.getByRole('button', { name: 'Read testimony: Peace in the middle of it all', exact: true }).click();
  await reader.getByRole('button', { name: 'Love this note', exact: true }).waitFor();
  assert.equal(await reader.getByRole('button', { name: 'See who loved this note', exact: true }).count(), 0);
  assert.equal(state.reactorReads, reads);
  assert.deepEqual(errors, []);
});

test('reaction cache quietly refreshes on live changes, batches bursts and stays idle when closed', async t => {
  const { page, state, errors } = await setup(t);
  page.setDefaultTimeout(10000);
  const own = state.posts.find(item => item.author._id === A);
  own.loveCount = 1; own.loveVersion = 1; state.reactorUsers = [friend];
  const warmed = page.waitForResponse(response => /\/loves$/.test(new URL(response.url()).pathname));
  await page.reload({ waitUntil: 'domcontentloaded' });
  await warmed;
  await page.getByRole('button', { name: 'Read testimony: A prayer, quietly answered', exact: true }).click();
  const reader = page.getByRole('dialog', { name: 'Testimony', exact: true });
  const who = reader.getByRole('button', { name: 'See who loved this note', exact: true });
  await who.click();
  const list = reader.getByRole('region', { name: 'People who loved your note', exact: true });
  await list.getByRole('link', { name: 'Visit Youssef profile', exact: true }).waitFor();
  const reads = state.reactorReads;
  const socialReads = state.socialReads.length;
  const nextFriend = { _id: 'cccccccccccccccccccccccc', Name: 'Mina', username: 'mina', profilePhoto: null };
  state.reactorUsers.push(nextFriend); own.loveCount = 2; own.loveVersion = 3;
  let finishRefresh;
  const refreshGate = new Promise(resolve => { finishRefresh = resolve; });
  t.after(() => finishRefresh());
  await page.route('**/testimonies/*/loves', async route => { await refreshGate; await route.fallback(); });
  const fetched = page.waitForRequest(request => /\/loves$/.test(new URL(request.url()).pathname));
  state.publishNote({ id: own._id, authorId: A, action: 'reaction', loveVersion: 2, loveCount: 1 });
  state.publishNote({ id: own._id, authorId: A, action: 'reaction', loveVersion: 3, loveCount: 2 });
  await fetched;
  assert.equal(await list.getByRole('link', { name: 'Visit Youssef profile', exact: true }).isVisible(), true);
  assert.equal(await list.getByRole('status').count(), 0, 'keep saved names visible without a loading screen');
  finishRefresh();
  await list.getByRole('link', { name: 'Visit Mina profile', exact: true }).waitFor();
  assert.equal(state.reactorReads, reads + 1, 'burst uses one identities request');
  assert.equal(state.socialReads.length, socialReads, 'count event needs no profile or feed sync');
  await list.getByRole('button', { name: 'Back to note', exact: true }).click();
  state.reactorUsers = [nextFriend]; own.loveCount = 1; own.loveVersion = 4;
  state.publishNote({ id: own._id, authorId: A, action: 'reaction', loveVersion: 4, loveCount: 1 });
  await page.waitForFunction(() => document.querySelector('[aria-label="See who loved this note"]')?.textContent === '1');
  // Let any debounced work run: a closed list should make no identities request.
  await page.waitForTimeout(350);
  assert.equal(state.reactorReads, reads + 1);
  await who.click();
  await page.waitForFunction(() => document.querySelectorAll('[aria-label="People who loved your note"] a').length === 1);
  await list.getByRole('link', { name: 'Visit Mina profile', exact: true }).waitFor();
  assert.equal(state.reactorReads, reads + 2);
  assert.deepEqual(errors, []);
});

async function waitForSavedProfile(page, id, title) {
  await page.waitForFunction(async ({ key, title }) => {
    const db = await new Promise((resolve, reject) => { const open = indexedDB.open('taspe7_app'); open.onsuccess = () => resolve(open.result); open.onerror = () => reject(open.error); });
    try {
      if (!db.objectStoreNames.contains('profile_testimony_cache')) return false;
      const saved = await new Promise((resolve, reject) => { const read = db.transaction('profile_testimony_cache').objectStore('profile_testimony_cache').get(key); read.onsuccess = () => resolve(read.result); read.onerror = () => reject(read.error); });
      return saved?.ready && (title ? saved.items.some(item => item.title === title) : !saved.items.length);
    } finally { db.close(); }
  }, { key: `${A}:${id}`, title }, { timeout: 10000 });
}

for (const mobile of [false, true]) test(`profile notes restore from localForage before sync and download only changed content (${mobile ? 'Safari' : 'Chromium'})`, async t => {
  const { page, state, errors } = await setup(t, { mobile, startPath: '/normal_UserProfile/' });
  page.setDefaultTimeout(10000);
  const own = state.posts.find(item => item.author._id === A);
  await page.getByRole('button', { name: `Read testimony: ${own.title}`, exact: true }).waitFor();
  await waitForSavedProfile(page, A, own.title);
  await page.waitForLoadState('networkidle');
  assert.equal(state.profileBodyReads, 1);
  const checks = state.profileChecks;
  const navigation = page.getByRole('navigation', { name: 'Primary navigation' });
  await navigation.getByRole('link', { name: 'Friends', exact: true }).click();
  await page.waitForURL('**/friends/');
  await navigation.getByRole('link', { name: 'Profile', exact: true }).click();
  await page.waitForURL('**/normal_UserProfile/');
  await page.getByRole('button', { name: `Read testimony: ${own.title}`, exact: true }).waitFor();
  assert.equal(state.profileBodyReads, 1);
  assert.equal(state.profileChecks, checks, 'same-session visits use the shared cache without checking again');
  await page.waitForLoadState('networkidle');
  let release;
  const gate = new Promise(resolve => { release = resolve; }); t.after(() => release());
  await page.route('**/testimonies/profile/**', async route => {
    if (new URL(route.request().url()).searchParams.has('notesVersion')) await gate;
    await route.fallback();
  });
  const checking = page.waitForRequest(request => request.url().includes(`/profile/${A}?notesVersion=`));
  await page.reload({ waitUntil: 'domcontentloaded' }); await checking;
  await page.getByRole('button', { name: `Read testimony: ${own.title}`, exact: true }).waitFor();
  assert.equal(await page.getByRole('status', { name: 'Loading testimonies' }).count(), 0, 'disk cache renders before the held API check finishes');
  const versionChecked = page.waitForResponse(response => response.url().includes(`/profile/${A}?notesVersion=`));
  release();
  await (await versionChecked).finished();
  assert.equal(state.profileBodyReads, 1);
  assert.equal(state.profileBatchReads.length, 0);
  await page.waitForLoadState('networkidle');
  // A missed event while the app was killed: only this edited note is downloaded.
  own.title = 'An edited archived reflection'; own.body = 'An updated story that should replace the saved note.';
  own.contentVersion = ++state.notesVersions[A]; own.updatedAt = new Date().toISOString();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: `Read testimony: ${own.title}`, exact: true }).waitFor();
  assert.deepEqual(state.profileBatchReads, [[own._id]]);
  assert.equal(state.profileBodyReads, 1);
  await waitForSavedProfile(page, A, own.title);
  await page.waitForLoadState('networkidle');
  state.posts = state.posts.filter(item => item.author._id !== A); state.notesVersions[A]++;
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: `Read testimony: ${own.title}`, exact: true }).waitFor({ state: 'hidden' });
  await waitForSavedProfile(page, A);
  await page.waitForLoadState('networkidle');
  assert.equal(state.profileBatchReads.length, 1, 'deletions require no body download');
  await page.evaluate(async () => {
    const db = await new Promise(resolve => { const open = indexedDB.open('taspe7_app'); open.onsuccess = () => resolve(open.result); });
    try { await new Promise((resolve, reject) => { const tx = db.transaction('profile_testimony_cache', 'readwrite'); tx.objectStore('profile_testimony_cache').clear(); tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); }); }
    finally { db.close(); }
  });
  const cold = page.waitForResponse(response => new URL(response.url()).pathname.endsWith(`/profile/${A}`) && !new URL(response.url()).searchParams.has('notesVersion'));
  await page.reload({ waitUntil: 'domcontentloaded' }); await cold;
  await waitForSavedProfile(page, A);
  assert.equal(state.profileBodyReads, 2, 'clearing device storage downloads the collection again, even when it is empty');
  assert.deepEqual(errors, []);
});

test('profile cached notes handle live edits and deletion without downloading the profile again', async t => {
  const { page, state, errors } = await setup(t);
  page.setDefaultTimeout(10000);
  await page.goto(`${base}/normal_UserProfile/?user=${B}`);
  const item = state.posts.find(item => item.author._id === B);
  await page.getByRole('heading', { name: item.title, exact: true }).waitFor();
  const reads = state.profileBodyReads, checks = state.profileChecks, noteReads = state.noteReads.length;
  item.title = 'A live edit to a saved highlight'; item.body = 'The edited body arrives through the existing note request.';
  item.contentVersion = ++state.notesVersions[B]; item.updatedAt = new Date().toISOString();
  state.publishNote({ id: item._id, authorId: B, action: 'updated', notesVersion: state.notesVersions[B] });
  await page.getByRole('heading', { name: item.title, exact: true }).waitFor();
  assert.equal(state.noteReads.length, noteReads + 1, 'feed and profile share the same note read');
  assert.equal(state.profileBodyReads, reads); assert.equal(state.profileChecks, checks);
  state.posts = state.posts.filter(note => note._id !== item._id);
  state.publishNote({ id: item._id, authorId: B, action: 'deleted', notesVersion: ++state.notesVersions[B] });
  await page.getByRole('heading', { name: item.title, exact: true }).waitFor({ state: 'hidden' });
  assert.equal(state.noteReads.length, noteReads + 1);
  assert.equal(state.profileBodyReads, reads); assert.equal(state.profileChecks, checks);
  assert.deepEqual(errors, []);
});

for (const mobile of [false, true]) test(`friend profile uses temporary 12-note cursor pages (${mobile ? 'Safari' : 'Chromium'})`, async t => {
  const { page, state, errors } = await setup(t, { mobile });
  page.setDefaultTimeout(10000);
  const template = state.posts.find(item => item.author._id === B);
  state.posts = [...state.posts.filter(item => item.author._id !== B), ...Array.from({ length: 25 }, (_, i) => ({ ...template,
    _id: (0x900 + i).toString(16).padStart(24, '0'), title: `Friend archive ${i + 1}`, body: `An older saved testimony ${i + 1}.`,
    createdAt: new Date(Date.now() - (i + 1) * 86400000).toISOString(), feedExpiresAt: new Date(Date.now() - i * 86400000).toISOString(),
  }))];
  const firstResponse = page.waitForResponse(response => new URL(response.url()).pathname.endsWith(`/profile/${B}`));
  await page.goto(`${base}/normal_UserProfile/?user=${B}`);
  const first = await (await firstResponse).json();
  assert.equal(first.manifest, undefined);
  const rail = page.getByRole('region', { name: 'Profile testimony highlights' }).getByTestId('testimony-cards');
  const cards = rail.getByRole('article');
  const scrollToEnd = () => rail.evaluate(element => element.scrollTo({ left: element.scrollWidth, behavior: 'instant' }));
  await rail.getByRole('button', { name: 'Read testimony: Friend archive 1', exact: true }).waitFor();
  assert.equal(await rail.getAttribute('data-loaded-notes'), '12');
  assert.ok(await cards.count() <= 12, 'only nearby cards are mounted');
  assert.equal(state.profileBodyReads, 1);
  assert.equal(state.profileBatchReads.length, 0);
  await page.getByRole('button', { name: 'More', exact: true }).click();
  await page.locator('[data-loaded-notes="24"]').waitFor();
  await scrollToEnd();
  await rail.getByRole('button', { name: 'Read testimony: Friend archive 24', exact: true }).waitFor();
  assert.equal(await rail.getAttribute('data-loaded-notes'), '24');
  assert.ok(await cards.count() <= 12, 'only nearby cards are mounted');
  await page.getByRole('button', { name: 'More', exact: true }).click();
  await page.locator('[data-loaded-notes="25"]').waitFor();
  await scrollToEnd();
  await rail.getByRole('button', { name: 'Read testimony: Friend archive 25', exact: true }).waitFor();
  assert.equal(await rail.getAttribute('data-loaded-notes'), '25');
  assert.ok(await cards.count() <= 12, 'only nearby cards are mounted');
  assert.equal(await page.getByRole('button', { name: 'More', exact: true }).count(), 0);
  assert.equal(state.profileBodyReads, 3);
  assert.equal(state.profileBatchReads.length, 0, 'friends use cursor pages, not the owner’s index/batch flow');
  await page.getByRole('navigation', { name: 'Primary navigation' }).getByRole('link', { name: 'Profile', exact: true }).click();
  await page.waitForURL('**/normal_UserProfile/');
  await page.getByRole('button', { name: 'Read testimony: A prayer, quietly answered', exact: true }).waitFor();
  await waitForSavedProfile(page, A, 'A prayer, quietly answered');
  const reads = state.profileBodyReads;
  await page.goBack();
  await page.waitForURL(`**/normal_UserProfile/?user=${B}`);
  await rail.getByRole('button', { name: 'Read testimony: Friend archive 25', exact: true }).waitFor();
  assert.equal(await rail.getAttribute('data-loaded-notes'), '25');
  assert.ok(await cards.count() <= 12, 'only nearby cards are mounted');
  assert.equal(state.profileBodyReads, reads, 'same-session back navigation reuses every loaded page');
  const friendOnDisk = await page.evaluate(async ({ A, B }) => {
    const db = await new Promise(resolve => { const open = indexedDB.open('taspe7_app'); open.onsuccess = () => resolve(open.result); });
    try { return await new Promise(resolve => { const get = db.transaction('profile_testimony_cache').objectStore('profile_testimony_cache').get(`${A}:${B}`); get.onsuccess = () => resolve(Boolean(get.result)); }); }
    finally { db.close(); }
  }, { A, B });
  assert.equal(friendOnDisk, false);
  await page.waitForLoadState('networkidle');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await rail.getByRole('button', { name: 'Read testimony: Friend archive 1', exact: true }).waitFor();
  assert.equal(await rail.getAttribute('data-loaded-notes'), '12', 'restart begins with the first page, with no saved friend notes');
  assert.equal(state.profileBodyReads, reads + 1);
  assert.deepEqual(errors, []);
});

test('love appears immediately while saving is delayed and continues after closing and reopening the note', async t => {
  const { page, state, errors } = await setup(t, { mobile: true });
  let finishSave;
  state.loveGate = new Promise(resolve => { finishSave = resolve; });
  t.after(() => finishSave());
  const note = page.getByRole('button', { name: 'Read testimony: Peace in the middle of it all', exact: true });
  await note.tap();
  const reader = page.getByRole('dialog', { name: 'Testimony', exact: true });
  const saving = page.waitForRequest(request => request.url().endsWith('/love') && request.method() === 'PUT');
  const saved = page.waitForResponse(response => response.url().endsWith('/love') && response.request().method() === 'PUT').then(response => response.finished());
  await reader.getByRole('button', { name: 'Love this note', exact: true }).tap();
  await saving;
  const heart = reader.getByRole('button', { name: 'Remove love', exact: true });
  assert.equal(await heart.isEnabled(), true);
  assert.equal(await heart.getAttribute('aria-pressed'), 'true');
  assert.equal(state.posts[0].loved, false, 'the server has not saved yet');
  const refreshed = page.waitForResponse(response => new URL(response.url()).pathname.endsWith('/users/testimonies') && response.request().method() === 'GET').then(response => response.finished());
  await page.evaluate(() => window.dispatchEvent(new Event('taspe7:friends-push')));
  await refreshed;
  assert.equal(await heart.getAttribute('aria-pressed'), 'true', 'refreshing must not erase a pending reaction');
  await page.keyboard.press('Escape');
  await note.tap();
  assert.equal(await heart.getAttribute('aria-pressed'), 'true');
  finishSave();
  await saved;
  assert.equal(state.posts[0].loved, true);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await note.tap();
  await heart.waitFor();
  assert.equal(await heart.getAttribute('aria-pressed'), 'true');
  assert.deepEqual(errors, []);
});

test('live notes arrive off-page and entering Friends clears the nav dot while preserving unread pins', async t => {
  const { page, state, errors } = await setup(t, { empty: true, mobile: true, waitForSocket: true, startPath: '/normal_UserProfile/' });
  const item = { _id: '555555555555555555555555', author: friend, title: 'A new moment of faith', body: 'A note shared while I was on another page.', style: 'olive', loved: false, loveCount: 0,
    createdAt: new Date().toISOString(), feedExpiresAt: new Date(Date.now() + 86400000).toISOString() };
  state.posts.unshift(item);
  const arrived = page.waitForResponse(response => response.url().includes(`/testimonies/note/${item._id}`)).then(response => response.finished());
  state.publishNote({ id: item._id, authorId: B, action: 'created' });
  await arrived;
  await page.getByTestId('friends-notes-badge').waitFor();
  await page.screenshot({ path: resolve(output, 'new-notes-nav-dot.png'), animations: 'disabled' });
  const reads = state.socialReads.filter(path => path.endsWith('/testimonies')).length;
  await page.getByRole('navigation', { name: 'Primary navigation' }).getByRole('link', { name: 'Friends', exact: true }).click();
  await page.getByRole('button', { name: `Read testimony: ${item.title}`, exact: true }).waitFor();
  assert.equal(state.socialReads.filter(path => path.endsWith('/testimonies')).length, reads, 'opening Friends must reuse the prepared feed');
  const read = async note => {
    await page.getByTestId('friends-notes-badge').waitFor({ state: 'hidden' });
    const card = page.locator('[data-unread]').filter({ has: page.getByRole('button', { name: `Read testimony: ${note.title}`, exact: true }) });
    await card.getByRole('button').click();
    const reader = page.getByRole('dialog', { name: 'Testimony', exact: true });
    await reader.waitFor();
    await page.waitForFunction(() => document.activeElement?.hasAttribute('data-note-surface'));
    await page.keyboard.press('Escape');
    await reader.waitFor({ state: 'hidden' });
    await card.waitFor({ state: 'hidden' });
  };
  await read(item);
  const incoming = { ...item, _id: '777777777777777777777777', title: 'Shared while viewing Friends' };
  state.posts.unshift(incoming);
  const inFeed = page.waitForResponse(response => response.url().includes(`/testimonies/note/${incoming._id}`)).then(response => response.finished());
  state.publishNote({ id: incoming._id, authorId: B, action: 'created' });
  await inFeed;
  await page.getByRole('button', { name: `Read testimony: ${incoming.title}`, exact: true }).waitFor();
  await read(incoming);
  const navigation = page.getByRole('navigation', { name: 'Primary navigation' });
  await navigation.getByRole('link', { name: 'Profile', exact: true }).click();
  await page.waitForURL('**/normal_UserProfile/');
  assert.equal(await page.getByTestId('friends-notes-badge').count(), 0, 'leaving Friends must not restore the old dot');
  const later = { ...item, _id: '888888888888888888888888', title: 'Shared after leaving Friends' };
  state.posts.unshift(later);
  const offPage = page.waitForResponse(response => response.url().includes(`/testimonies/note/${later._id}`)).then(response => response.finished());
  state.publishNote({ id: later._id, authorId: B, action: 'created' });
  await offPage;
  await page.getByTestId('friends-notes-badge').waitFor();
  await navigation.getByRole('link', { name: 'Friends', exact: true }).click();
  await page.getByRole('button', { name: `Read testimony: ${later.title}`, exact: true }).waitFor();
  await read(later);
  state.posts = [];
  state.publishNote({ id: item._id, authorId: B, action: 'deleted' });
  await page.getByRole('button', { name: `Read testimony: ${item.title}`, exact: true }).waitFor({ state: 'hidden' });
  assert.deepEqual(errors, []);
});

for (const mobile of [false, true]) test(`a large Friends rail mounts only nearby notes and keeps later notes reachable (${mobile ? 'WebKit' : 'Chromium'})`, async t => {
  const { page, errors } = await setup(t, { empty: true, mobile, mobileChrome: !mobile, extraNotes: 100 });
  const rail = page.getByRole('region', { name: 'Friends highlights' }).getByTestId('testimony-cards');
  const cards = rail.locator('[data-rail-note]');
  await rail.locator('[data-rail-note]').first().waitFor();
  assert.equal(await rail.getAttribute('data-loaded-notes'), '100');
  const initial = await cards.count();
  assert.ok(initial <= 12);
  assert.ok(await cards.locator('img').count() <= initial);
  await rail.evaluate(node => node.scrollTo({ left: node.scrollWidth, behavior: 'instant' }));
  await rail.getByRole('button', { name: 'Read testimony: Feed note 99', exact: true }).click();
  await page.getByRole('dialog').waitFor();
  assert.ok(await cards.count() <= 12);
  assert.deepEqual(errors, []);
  t.diagnostic(`mounted ${initial} of 100 notes before scrolling`);
});

test('reconnecting catches missed notes and friendship revocation clears a prepared feed', async t => {
  const { page, state, errors } = await setup(t, { empty: true, mobile: true, waitForSocket: true, startPath: '/normal_UserProfile/' });
  const item = { _id: '666666666666666666666666', author: friend, title: 'Shared while disconnected', body: 'A new reflection that arrived during a lost connection.', style: 'olive', loved: false, loveCount: 0,
    createdAt: new Date().toISOString(), feedExpiresAt: new Date(Date.now() + 86400000).toISOString() };
  const sockets = [...state.sockets];
  await Promise.all(sockets.map(socket => socket.close()));
  state.posts.push(item);
  await page.getByTestId('friends-notes-badge').waitFor();
  await page.getByRole('navigation', { name: 'Primary navigation' }).getByRole('link', { name: 'Friends', exact: true }).click();
  await page.getByRole('button', { name: `Read testimony: ${item.title}`, exact: true }).waitFor();
  state.relationship = 'none';
  state.publishNote({ action: 'access' });
  await page.getByRole('button', { name: `Read testimony: ${item.title}`, exact: true }).waitFor({ state: 'hidden' });
  await page.getByTestId('friends-notes-badge').waitFor({ state: 'hidden' });
  assert.deepEqual(errors, []);
});

for (const mobile of [false, true]) test(`Friends downloaded notes survive API-offline reload and reconcile deletion (${mobile ? 'Safari' : 'Chromium'})`, async t => {
  const { page, state, errors } = await setup(t, { mobile });
  page.setDefaultTimeout(15000);
  const first = state.posts[0];
  const button = page.getByRole('button', { name: `Read testimony: ${first.title}`, exact: true });
  await button.waitFor();
  const saved = async () => page.evaluate(async userId => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('taspe7_app');
      request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error);
    });
    try {
      if (!db.objectStoreNames.contains('friends_note_cache')) return null;
      return await new Promise((resolve, reject) => {
        const request = db.transaction('friends_note_cache').objectStore('friends_note_cache').get(userId);
        request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error);
      });
    } finally { db.close(); }
  }, A);
  for (let i = 0; i < 100 && !(await saved())?.items?.some(item => item._id === first._id); i++) await page.waitForTimeout(50);
  assert.ok((await saved()).items.some(item => item._id === first._id));
  // Complete unrelated startup reads before destroying the document in WebKit.
  await page.waitForLoadState('networkidle');
  let offline = true;
  await page.route('**/api/users/testimonies**', route => offline ? route.abort('internetdisconnected') : route.fallback());
  await page.reload({ waitUntil: 'domcontentloaded' });
  await button.waitFor();
  await button.click();
  await page.getByTestId('expanded-testimony-note').waitFor();
  assert.ok((await page.getByTestId('expanded-testimony-note').textContent()).includes(first.body));
  // The remote deletion happens while this reader is still offline.
  state.posts = state.posts.filter(item => item._id !== first._id);
  offline = false;
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await button.waitFor({ state: 'hidden' });
  await page.getByTestId('expanded-testimony-note').waitFor({ state: 'hidden' });
  for (let i = 0; i < 100 && (await saved())?.items?.some(item => item._id === first._id); i++) await page.waitForTimeout(50);
  assert.equal((await saved()).items.some(item => item._id === first._id), false);
  assert.deepEqual(errors, []);
});

test('warm mobile tab returns preserve the note rail and the unread pin', async t => {
  const { page } = await setup(t, { mobile: true });
  const rail = page.getByRole('region', { name: 'Friends highlights' }).getByTestId('testimony-cards');
  await page.setViewportSize({width:320,height:700});
  const left = await rail.evaluate(el => {
    el.scrollTo({left:el.scrollWidth,behavior:'instant'});
    return el.scrollLeft;
  });
  assert.ok(left > 0);
  const nav = page.getByRole('navigation',{name:'Primary navigation'});
  await nav.getByRole('link',{name:'Profile',exact:true}).click();
  await page.waitForURL(url=>url.pathname.includes('normal_UserProfile'));
  await nav.getByRole('link',{name:'Friends',exact:true}).click();
  await rail.waitFor();
  assert.ok(Math.abs(await rail.evaluate(el=>el.scrollLeft)-left)<2);
  assert.ok(await rail.locator('[data-unread]').count()>0);
});
