/* eslint-disable @typescript-eslint/no-require-imports -- Node regression suite. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const context = {};
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../src/app/utils/aiResponseError.js'), 'utf8').replace('export function', 'function') + ';globalThis.read = readAiResponseError;', context);

vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../src/app/i18n/translations.ts'), 'utf8').replace('export const translations', 'globalThis.translations'), context);

test('only personal allowance failures show plan controls', () => {
    for (const data of [{ code: 'AI_DAILY_LIMIT' }, { code: 'AI_TOKEN_BUDGET' }, { quota: { remaining: 0 } }]) {
        assert.equal(context.read({ response: { status: 429, data } }).isLimit, true);
    }
    for (const code of ['AI_PROVIDER_BUSY', 'AI_PROVIDER_RATE_LIMIT', 'AI_PROVIDER_QUOTA_EXHAUSTED']) {
        assert.equal(context.read({ response: { status: 429, data: { code, quota: { remaining: 0 } } } }).isLimit, false);
    }
});

test('device connection, service connection, high demand and timeouts are distinguished', () => {
    const response = (code, status = 503) => ({ response: { status, data: { code, message: 'RAW_PROVIDER_ERROR', retryable: true, retryAfterSeconds: 90 } } });
    for (const [error, options, expected] of [
        [{ code: 'ERR_NETWORK' }, { offline: true }, 'aiErrorOffline'],
        [{ code: 'ERR_NETWORK' }, {}, 'aiErrorNetwork'],
        [{ code: 'ECONNABORTED' }, {}, 'aiErrorNoReply'],
        [response('AI_PROVIDER_DNS_ERROR'), {}, 'aiErrorServiceConnection'],
        [response('AI_PROVIDER_CONNECTION_ERROR'), {}, 'aiErrorServiceConnection'],
        [response('AI_PROVIDER_BUSY'), { offline: true }, 'aiErrorDemand'],
        [response('AI_PROVIDER_RATE_LIMIT'), {}, 'aiErrorDemand'],
        [response('AI_PROVIDER_QUOTA_EXHAUSTED'), {}, 'aiErrorServiceCapacity'],
        [response('AI_PROVIDER_TIMEOUT', 504), {}, 'aiErrorNoReply'],
        [response(undefined, 503), {}, 'aiErrorUnavailable'],
        [{ response: { status: 504, data: '<html>Gateway error</html>' } }, {}, 'aiErrorNoReply'],
        [{ code: 'AI_INVALID_API_RESPONSE' }, {}, 'aiErrorIncomplete'],
        [undefined, {}, 'aiErrorGeneral']
    ]) {
        assert.equal(context.read(error, options).messageKey, expected);
        const { ar, en } = context.translations;
        assert.match(ar[expected], /\p{Script=Arabic}/u);
        assert.doesNotMatch(en[expected], /\p{Script=Arabic}/u);
        assert.doesNotMatch(ar[expected] + en[expected], /RAW_PROVIDER_ERROR|90|\n/);
    }
});
