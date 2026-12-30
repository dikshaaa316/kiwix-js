/* global describe, it */
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { Script, createContext } from 'node:vm';

const swSource = readFileSync(new URL('../../../service-worker.js', import.meta.url), 'utf8');

describe('Service Worker fetch response and Zimit guards', function () {
    function loadServiceWorker (options) {
        const listeners = {};
        const selfObj = {
            registration: { scope: 'https://example.com/' },
            clients: {
                get: async () => null,
                matchAll: options.matchAll || (async () => [])
            },
            importScripts: function () {
                if (!options.replayWorker) {
                    throw new Error('ReplayWorker unavailable');
                }
            },
            sw: options.replayWorker
                ? Object.assign({
                    staticPrefix: '/static/',
                    collections: {
                        listAll: async () => null,
                        root: 'site',
                        colls: { site: {} }
                    },
                    handleFetch: options.replayHandleFetch || (() => Promise.resolve(new Response('replay', { status: 200 })))
                }, options.replayWorker)
                : undefined,
            addEventListener: function (type, handler) {
                listeners[type] = handler;
            }
        };
        const ctx = createContext({
            self: selfObj,
            Request: Request,
            Response: Response,
            Headers: Headers,
            URL: URL,
            caches: {
                open: async () => ({
                    match: async () => undefined,
                    put: async () => undefined
                }),
                keys: async () => []
            },
            fetch: options.fetch || (() => Promise.reject(new Error('Network offline'))),
            MessageChannel: options.MessageChannel || globalThis.MessageChannel,
            console: { log: () => {}, debug: () => {}, warn: () => {}, error: () => {} }
        });
        new Script(swSource).runInContext(ctx);
        return { ctx: ctx, selfObj: selfObj, listeners: listeners };
    }

    it('returns a 503 Response instead of undefined when offline network fetch fails', async function () {
        const { listeners } = loadServiceWorker({});
        let respondedWith;
        listeners.fetch({
            request: new Request('https://example.com/missing-asset.css'),
            respondWith: function (promise) { respondedWith = promise; }
        });
        const response = await respondedWith;
        assert.ok(response instanceof Response);
        assert.equal(response.status, 503);
    });

    it('returns a 500 Response instead of raw MessagePort data when app.js replies with an invalid action', async function () {
        function MockChannel () {
            this.port1 = { onmessage: null };
            this.port2 = { _port1: this.port1 };
        }
        const { listeners } = loadServiceWorker({
            MessageChannel: MockChannel,
            matchAll: async () => [{
                frameType: 'top-level',
                postMessage: function (msg, ports) {
                    queueMicrotask(function () {
                        ports[0]._port1.onmessage({ data: { action: 'unexpectedError', detail: 'bad' } });
                    });
                }
            }]
        });
        let respondedWith;
        listeners.fetch({
            request: new Request('https://example.com/wiki.zim/A/Article.html'),
            respondWith: function (promise) { respondedWith = promise; }
        });
        const response = await respondedWith;
        assert.ok(response instanceof Response);
        assert.equal(response.status, 500);
    });

    it('rejects fetchUrlFromZIM immediately and responds with 500 when no top-level client exists', async function () {
        const { listeners } = loadServiceWorker({
            matchAll: async () => [{ frameType: 'nested', postMessage: () => {} }]
        });
        let respondedWith;
        listeners.fetch({
            request: new Request('https://example.com/wiki.zim/A/Article.html'),
            respondWith: function (promise) { respondedWith = promise; }
        });
        const response = await respondedWith;
        assert.ok(response instanceof Response);
        assert.equal(response.status, 500);
    });

    it('rejects fetchUrlFromZIM instead of hanging when clients.matchAll fails', async function () {
        const { ctx } = loadServiceWorker({
            matchAll: async () => { throw new Error('clients failure'); }
        });
        await assert.rejects(
            ctx.fetchUrlFromZIM(new URL('https://example.com/wiki.zim/A/Article.html'), null, { clientId: '' }),
            /clients failure/
        );
    });

    it('falls back to self.sw.handleFetch for /A/static/ requests when self.sw.staticData is missing', async function () {
        const fallbackResponse = new Response('from replay handleFetch', { status: 200 });
        const { ctx, ctx: { zimitResolver } } = loadServiceWorker({
            replayWorker: { staticData: undefined },
            replayHandleFetch: () => Promise.resolve(fallbackResponse)
        });
        await ctx.replayCollectionsReloaded;
        const result = await zimitResolver({
            request: new Request('https://example.com/site.zim/A/static/wombat.js')
        });
        assert.equal(result, fallbackResponse);
    });
});
