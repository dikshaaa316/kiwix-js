/* global describe, it */
import { assert } from 'chai';
import { readFileSync } from 'node:fs';
import { Script, createContext } from 'node:vm';

const appSource = readFileSync(new URL('../../../www/js/app.js', import.meta.url), 'utf8');

describe('app.js MessageChannel, btnHome, and zimit2 location history fixes', function () {
    it('btnHome handler guards null or inaccessible articleContentDoc', function () {
        const handlerMatch = appSource.match(/document\.getElementById\('btnHome'\)\.addEventListener\('click', function \(event\) \{[\s\S]*?^\}\);/m);
        assert.isNotNull(handlerMatch);
        let registeredHandler;
        const makeDoc = (articleEl) => ({
            getElementById: (id) => {
                if (id === 'articleContent') return articleEl;
                if (id === 'prefix' || id === 'articleListHeaderMessage' || id === 'articleList') {
                    return { value: '', focus: () => {}, firstChild: null, style: {} };
                }
                return { setAttribute: () => {}, style: {}, value: '' };
            }
        });
        const runClick = (articleEl) => {
            const ctx = createContext({
                document: {
                    ...makeDoc(articleEl),
                    getElementById: (id) => {
                        if (id === 'btnHome') return { addEventListener: (_evt, fn) => { registeredHandler = fn; } };
                        return makeDoc(articleEl).getElementById(id);
                    }
                },
                uiUtil: { toggleNavbar: () => {}, tabTransitionToSection: () => {}, spinnerDisplay: () => {} },
                params: { showUIAnimations: false, useHomeKeyToFocusSearchBar: false },
                selectedArchive: null,
                setTimeout: () => {},
                resizeIFrame: () => {},
                console: console
            });
            new Script(handlerMatch[0]).runInContext(ctx);
            assert.doesNotThrow(() => registeredHandler({ preventDefault: () => {} }));
        };
        runClick({ contentDocument: null });
        runClick({
            get contentDocument () {
                throw new Error('SecurityError');
            }
        });
    });

    it('handleMessageChannelByLibzim treats unknown-mimetype empty worker response as 404 (content: null)', async function () {
        const fnSource = appSource.match(/^function handleMessageChannelByLibzim \([\s\S]*?^\}/m)[0];
        const posted = [];
        const ctx = createContext({
            flagLandingPageRequest: () => {},
            selectedArchive: {
                callLibzimWorker: async () => ({ content: new Uint8Array(), mimetype: 'unknown', isRedirect: false })
            },
            appstate: {},
            articleLoader: () => {},
            console: console,
            Uint8Array: Uint8Array
        });
        new Script(fnSource).runInContext(ctx);

        ctx.handleMessageChannelByLibzim({
            data: { title: 'C/missing.html' },
            ports: [{ postMessage: msg => posted.push(msg) }]
        });
        await new Promise(resolve => setTimeout(resolve, 10));
        assert.deepEqual(posted, [{ action: 'giveContent', title: 'C/missing.html', content: null }]);
    });

    it('handleMessageChannelMessage handles null redirect target and undefined readBinaryFile content cleanly', async function () {
        const fnSource = appSource.match(/^function handleMessageChannelMessage \([\s\S]*?^\}/m)[0];
        const runCase = async (selectedArchive) => {
            const posted = [];
            const ctx = createContext({
                flagLandingPageRequest: () => {},
                appstate: { isReplayWorkerAvailable: false },
                params: { zimType: 'open' },
                selectedArchive: selectedArchive,
                uiUtil: {},
                translateUI: { t: () => null },
                console: console,
                Uint8Array: Uint8Array
            });
            new Script(fnSource).runInContext(ctx);
            ctx.handleMessageChannelMessage({
                data: { title: 'C/article.html', search: '' },
                ports: [{ postMessage: msg => posted.push(msg) }]
            });
            await new Promise(resolve => setTimeout(resolve, 10));
            return posted;
        };

        const redirectPosted = await runCase({
            zimType: 'open',
            getDirEntryByPath: async () => ({ isRedirect: () => true }),
            resolveRedirect: (entry, cb) => cb(null)
        });
        assert.deepEqual(redirectPosted, [{ action: 'giveContent', title: 'C/article.html', content: null, zimType: 'open' }]);

        const unreadablePosted = await runCase({
            zimType: 'open',
            getDirEntryByPath: async () => ({ isRedirect: () => false }),
            readBinaryFile: (entry, cb) => cb(undefined, undefined)
        });
        assert.strictEqual(unreadablePosted.length, 1);
        assert.strictEqual(unreadablePosted[0].action, 'giveContent');
        assert.instanceOf(unreadablePosted[0].content, Uint8Array);
        assert.strictEqual(unreadablePosted[0].content.length, 0);
    });

    it('getZimUrlFromLocation preserves decoded querystring for zimit2 archives', function () {
        const fnSource = appSource.match(/^function getZimUrlFromLocation \([\s\S]*?^\}/m)[0];
        const ctx = createContext({
            selectedArchive: { file: { name: 'site.zim' }, zimType: 'zimit2' }
        });
        new Script(fnSource).runInContext(ctx);
        const result = ctx.getZimUrlFromLocation(new URL('http://localhost/site.zim/C/-/site.example/search?q=hello%20world'));
        assert.strictEqual(result, 'C/-/site.example/search?q=hello world');
    });
});
