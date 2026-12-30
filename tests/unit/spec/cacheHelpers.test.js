/* global describe, it, beforeEach, afterEach, params */
import { assert } from 'chai';
import * as sinon from 'sinon';
import cache from '../../../www/js/lib/cache.js';
import uiUtil from '../../../www/js/lib/uiUtil.js';

describe('Broken cache.js helper fixes', function () {
    let originalAssetsCache;
    let originalCaches;
    let originalAssetsCacheParam;

    beforeEach(function () {
        originalAssetsCache = globalThis.assetsCache;
        originalCaches = globalThis.caches;
        originalAssetsCacheParam = params.assetsCache;
        params.assetsCache = false;
        globalThis.assetsCache = new Map();
        globalThis.assetsCache.capability = 'memory';
    });

    afterEach(function () {
        sinon.restore();
        globalThis.assetsCache = originalAssetsCache;
        globalThis.caches = originalCaches;
        params.assetsCache = originalAssetsCacheParam;
    });

    it('getItemFromCacheOrZIM calls uiUtil.spinnerDisplay for CSS assets', async function () {
        const spinnerStub = sinon.stub(uiUtil, 'spinnerDisplay');
        const archive = {
            getDirEntryByPath: async () => ({
                url: 'C/style.css',
                getMimetype: () => 'text/css'
            }),
            readUtf8File: (dirEntry, cb) => cb(dirEntry, 'body { color: #000; }')
        };

        const content = await cache.getItemFromCacheOrZIM(archive, 'wiki.zim/C/style.css');
        assert.strictEqual(content, 'body { color: #000; }');
        sinon.assert.calledWithExactly(spinnerStub, true, 'Getting style.css...');
    });

    it('clear counts CacheAPI entries via count().count rather than number[1]', async function () {
        globalThis.assetsCache.capability = 'cacheAPI';
        globalThis.caches = {
            open: async () => ({
                keys: async () => ['a', 'b', 'c']
            }),
            delete: async () => true
        };

        const deletedCount = await new Promise(resolve => {
            cache.clear('all', resolve);
        });
        assert.strictEqual(deletedCount, 3);
    });

    it('replaceAssetRefsWithUri awaits getItemFromCacheOrZIM Promise instead of passing a callback as dirEntry', async function () {
        sinon.stub(uiUtil, 'spinnerDisplay');
        const archive = {
            getDirEntryByPath: async () => ({
                url: 'C/style.css',
                isAsset: true,
                getMimetype: () => 'text/css'
            }),
            readUtf8File: (dirEntry, cb) => cb(dirEntry, 'h1{}')
        };

        const html = '<link rel="stylesheet" href="C/style.css">';
        const result = await new Promise(resolve => {
            cache.replaceAssetRefsWithUri(html, 'link', 'href', 'wiki.zim', archive, resolve);
        });
        assert.strictEqual(result, '<style>h1{}</style>');
    });
});
