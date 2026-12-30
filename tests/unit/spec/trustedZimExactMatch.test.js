/* global describe, it */
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { Script, createContext } from 'node:vm';

const appSource = readFileSync(new URL('../../../www/js/app.js', import.meta.url), 'utf8');
const getMatch = appSource.match(/^function getTrustedZimFiles \([\s\S]*?^\}/m);
const isMatch = appSource.match(/^function isTrustedZimFile \([\s\S]*?^\}/m);
const addMatch = appSource.match(/^function addTrustedZimFile \([\s\S]*?^\}/m);
if (!getMatch || !isMatch || !addMatch) {
    throw new Error('Could not locate trustedZimFiles helpers in www/js/app.js');
}

describe('Exact trustedZimFiles membership matching', function () {
    function setupHarness (initialValue) {
        const stored = {};
        if (initialValue !== undefined) {
            stored.trustedZimFiles = initialValue;
        }
        const ctx = createContext({
            settingsStore: {
                getItem: function (key) {
                    return Object.prototype.hasOwnProperty.call(stored, key) ? stored[key] : null;
                },
                setItem: function (key, value) {
                    stored[key] = value;
                }
            },
            console: { debug: function () {} }
        });
        new Script(getMatch[0] + '\n' + isMatch[0] + '\n' + addMatch[0]).runInContext(ctx);
        return { ctx: ctx, stored: stored };
    }

    it('rejects substrings of trusted archive filenames (prevents source verification bypass)', function () {
        const { ctx } = setupHarness('wikipedia_en_all_2024-01.zim|');
        assert.equal(ctx.isTrustedZimFile('wikipedia_en_all_2024-01.zim'), true);
        assert.equal(ctx.isTrustedZimFile('en_all_2024-01.zim'), false);
        assert.equal(ctx.isTrustedZimFile('2024-01.zim'), false);
        assert.equal(ctx.isTrustedZimFile('.zim'), false);
        assert.equal(ctx.isTrustedZimFile(''), false);
    });

    it('supports both legacy pipe-delimited entries and JSON array storage without duplicating entries', function () {
        const { ctx, stored } = setupHarness('trusted_a.zim|trusted_b.zim|');
        assert.equal(ctx.isTrustedZimFile('trusted_a.zim'), true);
        assert.equal(ctx.isTrustedZimFile('trusted_b.zim'), true);
        assert.equal(ctx.isTrustedZimFile('trusted'), false);

        ctx.addTrustedZimFile('trusted_a.zim');
        assert.equal(stored.trustedZimFiles, 'trusted_a.zim|trusted_b.zim|');

        ctx.addTrustedZimFile('trusted_c.zim');
        assert.equal(ctx.isTrustedZimFile('trusted_c.zim'), true);
        assert.equal(ctx.isTrustedZimFile('c.zim'), false);
    });

    it('does not split filenames containing "|" when added and resists uninitialized null storage', function () {
        const { ctx } = setupHarness();
        assert.equal(ctx.isTrustedZimFile('null'), false);
        assert.equal(ctx.isTrustedZimFile('anything.zim'), false);

        ctx.addTrustedZimFile('evil|bypass.zim');
        assert.equal(ctx.isTrustedZimFile('evil|bypass.zim'), true);
        assert.equal(ctx.isTrustedZimFile('evil'), false);
        assert.equal(ctx.isTrustedZimFile('bypass.zim'), false);
    });

    it('removes all .includes() checks on trustedZimFiles in app.js', function () {
        assert.doesNotMatch(appSource, /trustedZimFiles['"]?\)?\.includes/);
    });
});
