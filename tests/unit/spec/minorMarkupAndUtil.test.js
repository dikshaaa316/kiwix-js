/* global describe, it, beforeEach, afterEach */
import { assert } from 'chai';
import { readFileSync } from 'node:fs';
import { Script, createContext } from 'node:vm';
import { JSDOM } from 'jsdom';
import util from '../../../www/js/lib/util.js';

describe('Minor markup, utility, and frame fixes', function () {
    let originalDocument;
    let originalWindow;
    let originalGetComputedStyle;
    let dom;

    beforeEach(function () {
        originalDocument = globalThis.document;
        originalWindow = globalThis.window;
        originalGetComputedStyle = globalThis.getComputedStyle;
    });

    afterEach(function () {
        if (dom) {
            dom.window.close();
            dom = null;
        }
        globalThis.document = originalDocument;
        globalThis.window = originalWindow;
        globalThis.getComputedStyle = originalGetComputedStyle;
    });

    it('util.readFloatFrom4Bytes respects TypedArray byteOffset', function () {
        const buffer = new ArrayBuffer(12);
        new DataView(buffer).setFloat32(4, 3.5, true);
        const view = new Uint8Array(buffer, 4, 4);
        assert.strictEqual(util.readFloatFrom4Bytes(view, 0, true), 3.5);
    });

    it('util.PromiseQueue keeps processing after a synchronous throw', async function () {
        const queue = util.PromiseQueue;
        const first = queue.enqueue(function () {
            throw new Error('sync boom');
        });
        let rejected = false;
        try {
            await first;
        } catch (err) {
            rejected = err.message === 'sync boom';
        }
        assert.isTrue(rejected);
        const secondResult = await queue.enqueue(function () {
            return Promise.resolve('recovered');
        });
        assert.strictEqual(secondResult, 'recovered');
    });

    it('service-worker contsructResponse sets UTF-8 byte Content-Length', function () {
        const swSource = readFileSync(new URL('../../../service-worker.js', import.meta.url), 'utf8');
        const match = swSource.match(/function contsructResponse \([\s\S]*?^\}/m);
        assert.isNotNull(match);
        const ctx = createContext({ Headers, Response, TextEncoder });
        new Script(match[0]).runInContext(ctx);
        const payload = 'é€😀'; // 3 UTF-16 code units, 9 UTF-8 bytes
        const resp = ctx.contsructResponse(payload, 'text/plain; charset=utf-8');
        assert.strictEqual(resp.headers.get('Content-Length'), '9');
    });

    it('www/index.html and www/topFrame.html markup fixes hold', function () {
        const indexHtml = readFileSync(new URL('../../../www/index.html', import.meta.url), 'utf8');
        const indexDom = new JSDOM(indexHtml);
        try {
            const langOptions = indexDom.window.document.querySelectorAll('#languageSelector option');
            assert.strictEqual(langOptions.length, 5);
            const folderSelect = indexDom.window.document.getElementById('folderSelect');
            assert.isFalse(folderSelect.hasAttribute('data-i18n'));
            assert.isTrue(!!folderSelect.querySelector('span[data-i18n="configure-btn-folderselect"]'));
            assert.notMatch(indexHtml, /<option[^>]*>[^<]*<\/a>/);
        } finally {
            indexDom.window.close();
        }
        const topFrame = readFileSync(new URL('../../../www/topFrame.html', import.meta.url), 'utf8');
        assert.include(topFrame, 'window.addEventListener("message", function(event)');
        assert.notInclude(topFrame, 'encodeURI(urlNoScheme)');
    });

    it('uiUtil handles unset article height, missing ToC targets, and replay_iframe clicks', async function () {
        dom = new JSDOM(`<!DOCTYPE html><html><body>
            <header id="top" style="height:40px"></header>
            <article><iframe id="articleContent"></iframe></article>
            <footer id="footer" style="height:20px"></footer>
            <div id="activeContent" style="display: none;"><div id="alertBoxHeader"></div></div>
            <div id="dropup"></div>
            <ul id="ToCList"></ul>
        </body></html>`, { url: 'http://localhost/' });
        globalThis.document = dom.window.document;
        globalThis.window = dom.window;
        globalThis.getComputedStyle = dom.window.getComputedStyle;
        const uiUtil = (await import('../../../www/js/lib/uiUtil.js?minor-bug-24-test')).default;

        uiUtil.hideSlidingUIElements();
        const container = dom.window.document.getElementById('articleContent');
        assert.isFalse(container.style.height.includes('NaN'));

        // Missing sectionEle in ToC click should not throw
        const innerDoc = container.contentDocument;
        innerDoc.body.innerHTML = '<h2 id="sec1">Section 1</h2>';
        uiUtil.setUpTOC();
        const targetEl = innerDoc.getElementById('sec1');
        targetEl.parentNode.removeChild(targetEl);
        const tocLink = dom.window.document.querySelector('#ToCList a');
        assert.isNotNull(tocLink);
        assert.doesNotThrow(() => tocLink.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true })));

        // Clicking inside nested #replay_iframe closes ToC
        innerDoc.body.innerHTML = '<iframe id="replay_iframe"></iframe>';
        const tocList = dom.window.document.getElementById('ToCList');
        const replayIframe = innerDoc.getElementById('replay_iframe');
        replayIframe.contentDocument.body.innerHTML = '<p>inside replay</p>';
        dom.window.document.dispatchEvent(new dom.window.Event('DOMContentLoaded'));
        container.dispatchEvent(new dom.window.Event('load'));
        tocList.style.display = 'block';
        replayIframe.contentDocument.body.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
        assert.strictEqual(tocList.style.display, 'none');
    });
});
