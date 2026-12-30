/* global describe, it */
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { Script, createContext } from 'node:vm';
import * as sinon from 'sinon';

const swSource = readFileSync(new URL('../../../service-worker.js', import.meta.url), 'utf8');

describe('Service Worker install precache error propagation', function () {
    function runInstall (fetchImpl) {
        const listeners = {};
        const putStub = sinon.stub().resolves();
        const errorStub = sinon.stub();
        const ctx = createContext({
            self: {
                registration: { scope: 'https://example.com/' },
                importScripts: function () { throw new Error('no replay worker'); },
                addEventListener: function (type, handler) {
                    listeners[type] = handler;
                }
            },
            Request: function (url, opts) {
                return new Request(new URL(url, 'https://example.com/').href, opts);
            },
            Response: Response,
            Headers: Headers,
            URL: URL,
            caches: {
                open: async function () {
                    return { put: putStub };
                }
            },
            fetch: fetchImpl,
            console: { log: function () {}, debug: function () {}, warn: function () {}, error: errorStub }
        });
        new Script(swSource).runInContext(ctx);
        let waitUntilPromise;
        listeners.install({
            waitUntil: function (p) { waitUntilPromise = p; }
        });
        return {
            waitUntilPromise: waitUntilPromise,
            putStub: putStub,
            errorStub: errorStub
        };
    }

    it('rejects event.waitUntil when a precached file returns 404', async function () {
        const { waitUntilPromise, errorStub } = runInstall(function (req) {
            if (/www\/index\.html/.test(req.url)) {
                return Promise.resolve({ ok: false, status: 404 });
            }
            return Promise.resolve({ ok: true, status: 200 });
        });
        await assert.rejects(waitUntilPromise, /Could not fetch/);
        sinon.assert.calledOnce(errorStub);
    });

    it('rejects event.waitUntil when fetch fails with a network error', async function () {
        const { waitUntilPromise, errorStub } = runInstall(function () {
            return Promise.reject(new Error('Network down'));
        });
        await assert.rejects(waitUntilPromise, /Network down/);
        sinon.assert.called(errorStub);
    });

    it('resolves event.waitUntil when all precached files succeed', async function () {
        const { waitUntilPromise, putStub, errorStub } = runInstall(function () {
            return Promise.resolve({ ok: true, status: 200 });
        });
        await waitUntilPromise;
        sinon.assert.notCalled(errorStub);
        assert.ok(putStub.callCount > 0);
    });
});
