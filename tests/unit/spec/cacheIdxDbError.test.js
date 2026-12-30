/* global describe, it, beforeEach, afterEach */
import { assert } from 'chai';
import * as sinon from 'sinon';
import cache from '../../../www/js/lib/cache.js';

describe('cache.idxDB open.onerror guards', function () {
    let hadAssetsCache;
    let originalAssetsCache;
    let originalIndexedDB;
    let hadWindowIndexedDB;
    let originalWindowIndexedDB;

    beforeEach(function () {
        hadAssetsCache = Object.prototype.hasOwnProperty.call(globalThis, 'assetsCache');
        originalAssetsCache = globalThis.assetsCache;
        originalIndexedDB = globalThis.indexedDB;
        hadWindowIndexedDB = globalThis.window && Object.prototype.hasOwnProperty.call(globalThis.window, 'indexedDB');
        originalWindowIndexedDB = globalThis.window ? globalThis.window.indexedDB : undefined;
    });

    afterEach(function () {
        sinon.restore();
        if (hadAssetsCache) {
            globalThis.assetsCache = originalAssetsCache;
        } else {
            delete globalThis.assetsCache;
        }
        if (originalIndexedDB === undefined) {
            delete globalThis.indexedDB;
        } else {
            globalThis.indexedDB = originalIndexedDB;
        }
        if (globalThis.window) {
            if (hadWindowIndexedDB) {
                globalThis.window.indexedDB = originalWindowIndexedDB;
            } else {
                delete globalThis.window.indexedDB;
            }
        }
    });

    function setupFailingIndexedDB (openError) {
        const req = {};
        const mockIDB = {
            open: function () {
                queueMicrotask(function () {
                    req.error = openError;
                    if (typeof req.onerror === 'function') {
                        req.onerror();
                    }
                });
                return req;
            }
        };
        globalThis.indexedDB = mockIDB;
        if (globalThis.window) {
            globalThis.window.indexedDB = mockIDB;
        }
    }

    it('invokes callback with false when assetsCache is undefined and indexedDB.open fails', async function () {
        delete globalThis.assetsCache;
        const consoleErrorStub = sinon.stub(console, 'error');
        setupFailingIndexedDB({ message: 'Backing store failed' });

        const result = await new Promise(function (resolve) {
            cache.idxDB('zimFiles', resolve);
        });
        assert.strictEqual(result, false);
        sinon.assert.calledOnce(consoleErrorStub);
        assert.match(consoleErrorStub.firstCall.args[0], /Backing store failed/);
    });

    it('handles null open.error without throwing TypeError and still resolves callback with false', async function () {
        delete globalThis.assetsCache;
        const consoleErrorStub = sinon.stub(console, 'error');
        setupFailingIndexedDB(null);

        const result = await new Promise(function (resolve) {
            cache.idxDB('zimFiles', resolve);
        });
        assert.strictEqual(result, false);
        sinon.assert.calledOnce(consoleErrorStub);
    });

    it('suppresses console.error when assetsCache.capability is test and resolves with false', async function () {
        globalThis.assetsCache = { capability: 'test' };
        const consoleErrorStub = sinon.stub(console, 'error');
        setupFailingIndexedDB({ message: 'Expected file protocol error' });

        const result = await new Promise(function (resolve) {
            cache.idxDB('zimFiles', resolve);
        });
        assert.strictEqual(result, false);
        sinon.assert.notCalled(consoleErrorStub);
    });
});
