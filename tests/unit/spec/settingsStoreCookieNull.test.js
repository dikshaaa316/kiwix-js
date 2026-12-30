/* global describe, it, beforeEach, afterEach */
import { assert } from 'chai';
import { readFileSync } from 'node:fs';
import { Script, createContext } from 'node:vm';
import { JSDOM } from 'jsdom';

const appSource = readFileSync(new URL('../../../www/js/app.js', import.meta.url), 'utf8');
const verifyMatch = appSource.match(/^async function verifyLoadedArchive \([\s\S]*?^\}/m);

describe('Cookie storage empty-string round-trip and trustedZimFiles null guards', function () {
    let originalDocument;
    let originalWindow;
    let originalParams;
    let dom;

    beforeEach(function () {
        originalDocument = globalThis.document;
        originalWindow = globalThis.window;
        originalParams = globalThis.params;
    });

    afterEach(function () {
        if (dom) {
            dom.window.close();
            dom = null;
        }
        globalThis.document = originalDocument;
        globalThis.window = originalWindow;
        globalThis.params = originalParams;
    });

    it('returns empty string rather than null when an empty cookie key exists in cookie mode', async function () {
        dom = new JSDOM('<!DOCTYPE html><html><body></body></html>', { url: 'http://localhost/' });
        globalThis.window = dom.window;
        globalThis.document = dom.window.document;
        globalThis.params = { storeType: 'cookie', keyPrefix: 'kiwixjs-' };

        const settingsStore = (await import('../../../www/js/lib/settingsStore.js?cookie-empty-1')).default;
        assert.isNull(settingsStore.getItem('trustedZimFiles'));

        settingsStore.setItem('trustedZimFiles', '', Infinity);
        assert.strictEqual(settingsStore.getItem('trustedZimFiles'), '');

        settingsStore.setItem('trustedZimFiles', 'wiki.zim|', Infinity);
        assert.strictEqual(settingsStore.getItem('trustedZimFiles'), 'wiki.zim|');

        settingsStore.removeItem('trustedZimFiles');
        assert.isNull(settingsStore.getItem('trustedZimFiles'));
    });

    it('returns empty string when called detached in cookie mode with multiple cookies', async function () {
        dom = new JSDOM('<!DOCTYPE html><html><body></body></html>', { url: 'http://localhost/' });
        globalThis.window = dom.window;
        globalThis.document = dom.window.document;
        globalThis.params = { storeType: 'cookie', keyPrefix: 'kiwixjs-' };

        const settingsStore = (await import('../../../www/js/lib/settingsStore.js?cookie-empty-2')).default;
        const { getItem } = settingsStore;
        dom.window.document.cookie = 'trustedZimFiles=';
        dom.window.document.cookie = 'other=value';

        assert.strictEqual(getItem('trustedZimFiles'), '');
        assert.isNull(getItem('absentKey'));
    });

    it('guards every trustedZimFiles read in app.js against null when storage returns null', async function () {
        assert.ok(verifyMatch, 'Expected verifyLoadedArchive in app.js');
        dom = new JSDOM('<!DOCTYPE html><html><body><input id="serviceworkerModeRadio" type="radio"><input id="serviceworkerLocalModeRadio" type="radio"><input id="jQueryModeRadio" type="radio"></body></html>', { url: 'http://localhost/' });
        const stored = {};
        const ctx = createContext({
            document: dom.window.document,
            translateUI: { t: function () { return ''; } },
            uiUtil: { systemAlert: async function () { return true; } },
            params: { serviceWorkerLocal: false, contentInjectionMode: 'jquery' },
            settingsStore: {
                getItem: function (k) { return Object.prototype.hasOwnProperty.call(stored, k) ? stored[k] : null; },
                setItem: function (k, v) { stored[k] = v; }
            },
            console: { debug: function () {} }
        });
        new Script(verifyMatch[0]).runInContext(ctx);
        await ctx.verifyLoadedArchive({ file: { name: 'wiki.zim' } });
        assert.strictEqual(stored.trustedZimFiles, 'wiki.zim|');

        const unguardedReads = appSource.match(/settingsStore\.getItem\('trustedZimFiles'\)\.(?:includes|split)/g);
        assert.isNull(unguardedReads);
        assert.notInclude(appSource, "var trustedZimFiles = settingsStore.getItem('trustedZimFiles');");
    });
});
