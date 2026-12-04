/* eslint-disable @typescript-eslint/no-require-imports -- Browser regression suite. */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { start, stop, setup } = require('./helpers/swipe-browser.cjs');
before(() => start()); after(stop);
const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET, POST, PUT, OPTIONS' };
const targetId = 'bbbbbbbbbbbbbbbbbbbbbbbb';

async function open(t, engine, { role = 'PROGRAMER', width = 390, pending = false, unlimited = false, stale = false, previewAvailable = true, href = '/ProgramerDashboard/ai-tokens/' } = {}) {
    const state = { posts: [], reads: [], searches: [], variant: 'legacy', variantWrites: [], capacity: { measuredAt: new Date().toISOString(), resetsAt: new Date(Date.now() + 3600000).toISOString(), models: [{
        id: 'gemini-3.1-flash-lite', enabled: true, configured: true, qualityApproved: true, limits: null,
        today: { attempts: 60, input: 60000, output: 5000, thinking: 12000, unmeasured: 3, rateLimited: 2, unavailable: 1,
            freeAttempts: 30, freeAnswers: 24, freeTokens: 40000, freeDeepAnswers: 4, freeDeepTokens: 10000 },
        recent: { attempts: 3, input: 3500, unmeasured: 0 }
    }] }, account: {
        user: { id: targetId, name: 'Youssef Shoukry', username: 'youssef' }, revision: 'a'.repeat(64), lastAdminResetAt: null,
        quota: { unit: 'tokens', plan: 'free', unlimited, limit: unlimited ? null : 20000, used: 8000,
            remaining: unlimited ? null : 12000, resetsAt: new Date(Date.now() + 3600000).toISOString(), pending }
    }, policy: { revision: 'b'.repeat(64), dailyTokenLimits: { free: 20000, plus: 22000, pro: 50000 } } };
    const fixture = await setup(t, engine, { href, platform: 'web', profile: { role }, contextOptions: { viewport: { width, height: 844 } }, beforeNavigate: async page => {
        // A cached role must not override the fresh account access check.
        await page.evaluate(() => localStorage.setItem('user_Taspe7_GlobalRole', 'PROGRAMER'));
        await page.route('**/ai/admin/**', async route => {
            const request = route.request();
            if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
            const url = new URL(request.url());
            if (url.pathname.endsWith('/response-variant')) {
                if (request.method() === 'PUT') {
                    state.variant = request.postDataJSON().variant;
                    state.variantWrites.push(state.variant);
                }
                return route.fulfill({ headers, json: { variant: state.variant, previewAvailable } });
            }
            if (request.method() === 'PUT' && url.pathname.includes('/capacity/')) {
                state.capacity.models[0].limits = request.postDataJSON();
                return route.fulfill({ headers, json: state.capacity });
            }
            if (['POST', 'PUT'].includes(request.method())) {
                const body = request.postDataJSON();
                state.posts.push({ path: url.pathname, body });
                assert.match(body.requestId, /^[a-f\d-]{36}$/i);
                assert.match(body.expectedRevision, /^[ab]{64}$/);
                if (url.pathname.endsWith('/reset')) {
                    if (stale) { stale = false; state.account.revision = 'b'.repeat(64); state.account.quota.used = 9000; state.account.quota.remaining = 11000;
                        return route.fulfill({ status: 409, headers, json: { message: 'This account’s usage changed. Refresh and review the reset again.' } }); }
                    state.account = { ...state.account, revision: 'b'.repeat(64), quota: { ...state.account.quota, used: 0, remaining: 20000 }, lastAdminResetAt: new Date().toISOString() };
                    return route.fulfill({ headers, json: state.account });
                }
                assert.equal(request.method(), 'PUT');
                assert.equal(url.pathname, '/api/ai/admin/policy/free-limit');
                assert.equal(body.expectedRevision, state.policy.revision);
                const revision = (state.policy.revision[0] === 'a' ? 'b' : 'a').repeat(64);
                state.policy = { revision, dailyTokenLimits: { ...state.policy.dailyTokenLimits, free: body.limit } };
                state.account.quota.limit = body.limit;
                state.account.quota.remaining = Math.max(0, body.limit - state.account.quota.used);
                return route.fulfill({ headers, json: state.policy });
            }
            state.reads.push(url.pathname);
            if (url.pathname.endsWith('/capacity')) return route.fulfill({ headers, json: state.capacity });
            if (url.pathname.endsWith('/policy')) return route.fulfill({ headers, json: state.policy });
            if (url.pathname.endsWith('/users')) {
                state.searches.push(url.searchParams.get('username'));
                return route.fulfill({ headers, json: { users: [state.account.user] } });
            }
            return route.fulfill({ headers, json: state.account });
        });
    } });
    return { ...fixture, state };
}
async function findUser(page) {
    await page.getByLabel('Username', { exact: true }).fill('@Youssef');
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await page.getByRole('button', { name: 'Youssef Shoukry @youssef' }).click();
    await page.getByRole('progressbar', { name: 'Account tokens remaining' }).waitFor();
}

for (const engine of ['chromium', 'webkit']) test(`${engine}: switch comparison versions and restore the saved choice`, async t => {
    const { page, state, errors } = await open(t, engine);
    const old = page.getByRole('radio', { name: /Old response/ });
    const preview = page.getByRole('radio', { name: /New source-checked response/ });
    await old.waitFor();
    assert.equal(await old.isChecked(), true);
    await preview.click();
    await page.getByText('Saved. Request a new explanation to compare.').waitFor();
    await page.reload();
    await preview.waitFor();
    assert.equal(await preview.isChecked(), true);
    await old.click();
    await page.getByText('Saved. Request a new explanation to compare.').waitFor();
    assert.deepEqual(state.variantWrites, ['preview', 'legacy']);
    assert.deepEqual(errors, []);
});

test('chromium: comparison shows when the source dataset is unavailable', async t => {
    const { page, state } = await open(t, 'chromium', { previewAvailable: false });
    await page.getByText('The new response requires the Bible source dataset on this server.').waitFor();
    assert.equal(await page.getByRole('radio', { name: /New source-checked response/ }).isDisabled(), true);
    assert.deepEqual(state.variantWrites, []);
});

for (const engine of ['chromium', 'webkit']) test(`${engine}: Gemini capacity estimates remaining after saving project quotas`, async t => {
    const { page, errors } = await open(t, engine, { width: 320 });
    const card = page.getByRole('article', { name: 'gemini-3.1-flash-lite' });
    await card.getByText('60 observed · quota unset').waitFor();
    await card.getByText(/50% of Wasla calls/).waitFor();
    await card.getByRole('button', { name: 'Enter Google quota' }).click();
    const editor = page.getByRole('dialog', { name: /Google quota for/ });
    await editor.getByLabel('Requests per day (RPD)', { exact: true }).fill('500');
    await editor.getByLabel('Requests per minute (RPM)', { exact: true }).fill('15');
    await editor.getByLabel('Input tokens per minute (TPM)', { exact: true }).fill('250000');
    await editor.getByRole('button', { name: 'Save quota estimates' }).click();
    await card.getByText('60 / 500 · 440 est. left').waitFor();
    await card.getByText('3,500 / 250,000 · 246,500 est. left').waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    assert.deepEqual(errors, []);
});

for (const engine of ['chromium', 'webkit']) {
    test(`${engine}: programmer can reset an account and change the shared Free allowance`, async t => {
        const { page, state, errors } = await open(t, engine, { width: 320 });
        await page.getByRole('heading', { name: 'Free plan allowance' }).waitFor();
        await page.getByLabel('Username', { exact: true }).fill('@Youssef');
        assert.equal(state.searches.length, 0, 'Typing does not make search requests');
        await page.getByRole('button', { name: 'Search', exact: true }).click();
        await page.getByRole('button', { name: 'Youssef Shoukry @youssef' }).click();
        const bar = page.getByRole('progressbar', { name: 'Account tokens remaining' });
        await bar.waitFor();
        assert.equal(await bar.getAttribute('aria-valuenow'), '12000');
        assert.deepEqual(state.searches, ['youssef']);
        await page.getByRole('button', { name: 'Reset allowance', exact: true }).click();
        assert.equal(state.posts.length, 0);
        await page.getByRole('button', { name: 'Cancel', exact: true }).click();
        assert.equal(state.posts.length, 0);
        await page.getByRole('button', { name: 'Reset allowance', exact: true }).click();
        await page.getByRole('button', { name: 'Confirm account reset', exact: true }).click();
        await page.waitForFunction(() => document.querySelector('[data-ai-admin-account] [role="progressbar"]')?.getAttribute('aria-valuenow') === '20000');
        assert.equal(state.posts.length, 1);
        assert.equal(state.posts[0].path, `/api/ai/admin/users/${targetId}/reset`);
        const field = page.getByLabel('Tokens per 24 hours', { exact: true });
        const review = page.getByRole('button', { name: 'Review change', exact: true });
        assert.equal(await field.inputValue(), '20000');
        await field.fill('0');
        assert.equal(await review.isDisabled(), true);
        const windowEnd = state.account.quota.resetsAt;
        state.account.quota.used = 2500;
        for (const [value, label, remaining] of [[14000, '14,000', '11500'], [17000, '17,000', '14500']]) {
            const previousPosts = state.posts.length;
            await field.fill(String(value));
            await review.click();
            assert.equal(state.posts.length, previousPosts);
            await page.getByRole('button', { name: 'Save Free allowance', exact: true }).click();
            await page.getByRole('status').filter({ hasText: `Free allowance saved at ${label} tokens per 24 hours.` }).waitFor();
            assert.equal(state.posts.length, previousPosts + 1);
            assert.equal(state.posts.at(-1).body.limit, value);
            await page.waitForFunction(expected => document.querySelector('[data-ai-admin-account] [role="progressbar"]')?.getAttribute('aria-valuenow') === expected, remaining);
            assert.equal(state.account.quota.used, 2500);
            assert.equal(state.account.quota.resetsAt, windowEnd);
        }
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
        assert.deepEqual(errors, []);
        if (process.env.AI_CONTROL_SCREENSHOT_DIR) await page.screenshot({ path: path.join(process.env.AI_CONTROL_SCREENSHOT_DIR, `ai-controls-${engine}.png`), fullPage: true });
    });

    test(`${engine}: normal accounts cannot open controls even with a cached programmer role`, async t => {
        const { page, state, errors } = await open(t, engine, { role: 'USER' });
        await page.getByRole('heading', { name: 'Private dashboard' }).waitFor();
        assert.equal(await page.getByLabel('Username', { exact: true }).count(), 0);
        assert.equal(state.reads.length, 0);
        assert.equal(state.posts.length, 0);
        assert.deepEqual(errors, []);
    });

    test(`${engine}: active answers disable resetting and stale confirmations require a fresh review`, async t => {
        const { page, state, errors } = await open(t, engine, { pending: true, stale: true });
        await findUser(page);
        assert.equal(await page.getByRole('button', { name: 'Reset allowance', exact: true }).isDisabled(), true);
        state.account.quota.pending = false;
        await page.getByRole('button', { name: 'Refresh usage', exact: true }).click();
        const reset = page.getByRole('button', { name: 'Reset allowance', exact: true });
        await page.waitForFunction(() => Array.from(document.querySelectorAll('button')).some(button => button.textContent === 'Reset allowance' && !button.disabled));
        await reset.click();
        await page.getByRole('button', { name: 'Confirm account reset', exact: true }).click();
        await page.getByRole('alert').filter({ hasText: 'usage changed' }).waitFor();
        assert.equal(await page.getByRole('button', { name: 'Confirm account reset' }).count(), 0);
        assert.equal(state.posts.length, 1);
        await page.waitForFunction(() => document.querySelector('[data-ai-admin-account] [role="progressbar"]')?.getAttribute('aria-valuenow') === '11000');
        await reset.click();
        await page.getByRole('button', { name: 'Confirm account reset', exact: true }).click();
        await page.waitForFunction(() => document.querySelector('[data-ai-admin-account] [role="progressbar"]')?.getAttribute('aria-valuenow') === '20000');
        assert.equal(state.posts.length, 2);
        assert.notEqual(state.posts[0].body.expectedRevision, state.posts[1].body.expectedRevision);
        assert.deepEqual(errors, []);
    });

    test(`${engine}: app control center links to AI token controls`, async t => {
        const { page, errors } = await open(t, engine, { href: '/ProgramerDashboard/' });
        await page.getByRole('link', { name: /AI token controls/ }).waitFor();
        assert.equal(await page.getByRole('link', { name: /AI token controls/ }).getAttribute('href'), '/ProgramerDashboard/ai-tokens/');
        assert.deepEqual(errors, []);
    });

    test(`${engine}: unlimited accounts show their status without a reset action`, async t => {
        const { page, state, errors } = await open(t, engine, { unlimited: true });
        await page.getByLabel('Username', { exact: true }).fill('youssef');
        await page.getByRole('button', { name: 'Search', exact: true }).click();
        await page.getByRole('button', { name: 'Youssef Shoukry @youssef' }).click();
        await page.getByText('This account has unlimited AI access. No reset is needed.').waitFor();
        assert.equal(await page.getByRole('button', { name: 'Reset allowance', exact: true }).isDisabled(), true);
        assert.equal(await page.getByRole('progressbar').count(), 0);
        assert.equal(state.posts.length, 0);
        assert.deepEqual(errors, []);
    });
}
