/* eslint-disable @typescript-eslint/no-require-imports -- Node browser test entry point. */
const { after, before, test } = require('node:test');
const assert = require('node:assert/strict');
const { setup, start, stop } = require('./helpers/swipe-browser.cjs');

before(() => start(['chromium']));
after(stop);

test('the Live Sessions dashboard shows totals and loads the next page of accounts', async t => {
    const { page, errors } = await setup(t, 'chromium', {
        href: '/ProgramerDashboard/live-sessions/',
        profile: { role: 'PROGRAMER' },
        beforeNavigate: async page => {
            const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
            await page.route('**/presentation/admin/policy', route =>
                route.fulfill({ headers, json: { allowanceMinutes: 10, resetHours: 24 } }));
            await page.route('**/presentation/admin/activity?*', route => {
                const number = Number(new URL(route.request().url()).searchParams.get('page'));
                return route.fulfill({ headers, json: {
                    windowDays: 30, roomsCreated: 28, creators: 21, joiners: 17, guestCreates: 1, guestJoins: 3,
                    page: number, totalPages: 2, people: [{
                        id: String(number), name: number === 1 ? 'Session Host' : 'Session Viewer',
                        username: number === 1 ? 'host' : 'viewer', created: number === 1 ? 2 : 0,
                        joined: number === 1 ? 0 : 3, lastActive: '2026-12-01T12:00:00Z',
                    }],
                } });
            });
        },
    });
    await page.getByRole('heading', { name: 'Session activity' }).waitFor();
    await page.getByRole('rowheader', { name: 'Session Host @host' }).waitFor();
    assert.match(await page.locator('dl').innerText(), /Accounts that joined\s+17/);
    await page.getByText(/3 viewer connections/).waitFor();
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await page.getByRole('rowheader', { name: 'Session Viewer @viewer' }).waitFor();
    await page.getByText('Page 2 of 2').waitFor();
    assert.deepEqual(errors, []);
});
