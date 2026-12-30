/* global describe, it */
import { readFileSync } from 'node:fs';
import { Script, createContext } from 'node:vm';
import * as sinon from 'sinon';
import uiUtil from '../../../www/js/lib/uiUtil.js?zimit-window-open-test';

const appSource = readFileSync(new URL('../../../www/js/app.js', import.meta.url), 'utf8');
const fnMatch = appSource.match(/^function handleClickOnReplayLink \([\s\S]*?^\}/m);

describe('handleClickOnReplayLink window.open targets', function () {
    function runReplayClick (options) {
        const openStub = sinon.stub().returns({});
        const dirEntry = {
            title: options.title || 'Shared Title',
            url: options.entryUrl || 'C/-/site/doc.pdf',
            getMimetype: () => options.mimetype || 'application/pdf',
            getTitleOrUrl: () => options.title || 'Shared Title',
            isRedirect: () => false
        };
        const ctx = createContext({
            window: {
                location: { href: 'http://localhost/www/index.html' },
                open: openStub
            },
            document: { location: { href: 'http://localhost/www/index.html', protocol: 'http:' } },
            selectedArchive: {
                file: { name: 'zimit.zim' },
                zimitPseudoContentNamespace: 'C/',
                zimitPrefix: '-/',
                zimType: 'zimit2',
                getDirEntryByPath: async () => dirEntry
            },
            params: { appType: 'HTML5', zimType: 'zimit2', windowOpener: options.windowOpener },
            appstate: {},
            uiUtil: Object.assign({}, uiUtil, { spinnerDisplay: sinon.stub() }),
            console: console
        });
        new Script(fnMatch[0]).runInContext(ctx);
        const anchor = {
            hostname: 'site',
            pathname: '/doc',
            search: '',
            protocol: 'http:',
            href: 'http://localhost/zimit.zim/C/-/site/doc',
            ownerDocument: { location: { hostname: 'localhost', pathname: '/www/index.html' } }
        };
        const ev = {
            ctrlKey: !!options.ctrlKey,
            metaKey: false,
            button: 0,
            preventDefault: sinon.stub(),
            stopPropagation: sinon.stub()
        };
        return ctx.handleClickOnReplayLink(ev, anchor).then(() => openStub);
    }

    it('uses _blank and undefined features when params.windowOpener is unset for PDF links', async function () {
        const openStub = await runReplayClick({ windowOpener: undefined });
        sinon.assert.calledOnceWithExactly(openStub, 'http://localhost/zimit.zim/C/-/site/doc', '_blank', undefined);
    });

    it('uses _blank and undefined features on Ctrl-click when params.windowOpener is unset', async function () {
        const openStub = await runReplayClick({
            windowOpener: undefined,
            mimetype: 'text/html',
            entryUrl: 'C/-/site/article.html',
            ctrlKey: true
        });
        sinon.assert.calledOnceWithExactly(openStub, 'http://localhost/zimit.zim/C/-/site/doc', '_blank', undefined);
    });

    it('preserves named popup features when params.windowOpener is set to window', async function () {
        const openStub = await runReplayClick({
            windowOpener: 'window',
            mimetype: 'text/html',
            entryUrl: 'C/-/site/article.html',
            ctrlKey: true,
            title: 'Page Title'
        });
        sinon.assert.calledOnceWithExactly(
            openStub,
            'http://localhost/zimit.zim/C/-/site/doc',
            'Page%20Title',
            'toolbar=0,location=0,menubar=0,width=800,height=600,resizable=1,scrollbars=1'
        );
    });
});
