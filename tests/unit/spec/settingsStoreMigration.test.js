/* global describe, it, beforeEach, afterEach */
import { assert } from 'chai';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

describe('Cookie-to-localStorage migration in settingsStore', function () {
    let originalDocument;
    let originalLocalStorage;
    let originalWindow;
    let originalParams;
    let dom;

    beforeEach(function () {
        originalDocument = globalThis.document;
        originalLocalStorage = globalThis.localStorage;
        originalWindow = globalThis.window;
        originalParams = globalThis.params;
    });

    afterEach(function () {
        if (dom) {
            dom.window.close();
            dom = null;
        }
        globalThis.document = originalDocument;
        globalThis.localStorage = originalLocalStorage;
        globalThis.window = originalWindow;
        globalThis.params = originalParams;
    });

    it('migrates legacy cookies to localStorage and cleans deprecated keys', async function () {
        dom = new JSDOM('<!DOCTYPE html><html><body></body></html>', { url: 'http://localhost/' });
        globalThis.window = dom.window;
        globalThis.document = dom.window.document;
        globalThis.localStorage = dom.window.localStorage;
        globalThis.params = { storeType: 'cookie', keyPrefix: 'kiwixjs-' };

        dom.window.document.cookie = 'contentInjectionMode=serviceworker';
        dom.window.document.cookie = 'appTheme=dark_invert';
        dom.window.document.cookie = 'useCache=true';
        dom.window.localStorage.setItem('kiwixjs-lastContentInjectionMode', 'jquery');

        const settingsStore = (await import('../../../www/js/lib/settingsStore.js?cookie-migration-1')).default;
        const storeType = settingsStore.getBestAvailableStorageAPI();

        assert.strictEqual(storeType, 'local_storage');
        assert.strictEqual(dom.window.localStorage.getItem('kiwixjs-contentInjectionMode'), 'serviceworker');
        assert.strictEqual(dom.window.localStorage.getItem('kiwixjs-appTheme'), 'dark_invert');
        assert.isNull(dom.window.localStorage.getItem('kiwixjs-lastContentInjectionMode'));
        assert.notInclude(dom.window.document.cookie, 'contentInjectionMode=');
        assert.notInclude(dom.window.document.cookie, 'appTheme=');
        assert.notInclude(dom.window.document.cookie, 'useCache=');
    });

    it('reads from document.cookie even if params.storeType was already local_storage', async function () {
        dom = new JSDOM('<!DOCTYPE html><html><body></body></html>', { url: 'http://localhost/' });
        globalThis.window = dom.window;
        globalThis.document = dom.window.document;
        globalThis.localStorage = dom.window.localStorage;
        globalThis.params = { storeType: 'local_storage', keyPrefix: 'kiwixjs-' };

        dom.window.document.cookie = 'appTheme=dark_mwInvert';
        const settingsStore = (await import('../../../www/js/lib/settingsStore.js?cookie-migration-2')).default;
        const storeType = settingsStore.getBestAvailableStorageAPI();

        assert.strictEqual(storeType, 'local_storage');
        assert.strictEqual(dom.window.localStorage.getItem('kiwixjs-appTheme'), 'dark_mwInvert');
        assert.notInclude(dom.window.document.cookie, 'appTheme=');
    });

    it('is invoked by app.js during startup initialization', function () {
        const appSource = readFileSync(new URL('../../../www/js/app.js', import.meta.url), 'utf8');
        const migrationCallIdx = appSource.indexOf('settingsStore.getBestAvailableStorageAPI()');
        const firstSetItemIdx = appSource.indexOf('settingsStore.setItem(');
        assert.isAbove(migrationCallIdx, -1);
        assert.isBelow(migrationCallIdx, firstSetItemIdx);
    });
});
