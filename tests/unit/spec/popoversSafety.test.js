/* global describe, it, beforeEach, afterEach, params */
import { assert } from 'chai';
import '../js/init.js';
import popovers from '../../../www/js/lib/popovers.js';

describe('Popover safety, redirect guard, image URI handling, and icon scoping', function () {
    let savedMode;
    let savedUseLibzim;
    let addedStyle = false;
    let addedParser = false;

    beforeEach(function () {
        if (typeof globalThis.getComputedStyle === 'undefined') {
            globalThis.getComputedStyle = window.getComputedStyle.bind(window);
            addedStyle = true;
        }
        if (typeof globalThis.DOMParser === 'undefined') {
            globalThis.DOMParser = window.DOMParser;
            addedParser = true;
        }
        savedMode = params.contentInjectionMode;
        savedUseLibzim = params.useLibzim;
        params.useLibzim = false;
    });

    afterEach(function () {
        params.contentInjectionMode = savedMode;
        params.useLibzim = savedUseLibzim;
        if (addedStyle) delete globalThis.getComputedStyle;
        if (addedParser) delete globalThis.DOMParser;
    });

    async function waitForPopover (href) {
        for (let i = 0; i < 100; i++) {
            const popover = document.querySelector(`.kiwixtooltip[data-href="${href}"]`);
            if (popover && popover.querySelector('#popcloseicon')) return popover;
            await new Promise(resolve => setTimeout(resolve, 20));
        }
        return null;
    }

    it('escapes plainText in Restricted (jquery) mode instead of parsing literal HTML markup', async function () {
        params.contentInjectionMode = 'jquery';
        const html = '<p>Expression 1 &lt; 2 and &lt;img src=x id="injected-xss"&gt; should remain plain text in the preview summary.</p>';
        const archive = {
            getDirEntryByPath: async () => ({ redirect: false, namespace: 'A', url: 'Test' }),
            readUtf8File: (entry, cb) => cb(entry, '<html><body>' + html + '</body></html>')
        };
        document.body.innerHTML = '<a id="src" href="Test">Test</a>';
        const link = document.getElementById('src');
        link.touched = true;
        await popovers.populateKiwixPopoverDiv({ target: link, type: 'mouseover', clientX: 10, clientY: 10 }, link, { baseUrl: 'A/' }, false, archive);
        const popover = await waitForPopover('Test');
        assert.isNotNull(popover);
        assert.isNull(popover.querySelector('#injected-xss'));
        assert.include(popover.textContent, '<img src=x id="injected-xss">');
    });

    it('does not invoke readUtf8File when resolveRedirect returns null', async function () {
        params.contentInjectionMode = 'serviceworker';
        let readCalls = 0;
        const archive = {
            getDirEntryByPath: async () => ({ redirect: true, namespace: 'A', url: 'BrokenRedirect' }),
            resolveRedirect: (entry, cb) => cb(null),
            readUtf8File: () => { readCalls++; }
        };
        document.body.innerHTML = '<a id="src" href="BrokenRedirect">Broken</a>';
        const link = document.getElementById('src');
        link.touched = true;
        await popovers.populateKiwixPopoverDiv({ target: link, type: 'mouseover', clientX: 10, clientY: 10 }, link, { baseUrl: 'A/' }, false, archive);
        await new Promise(resolve => setTimeout(resolve, 680));
        assert.strictEqual(readCalls, 0);
    });

    it('preserves data: URI images and ignores images with null src', async function () {
        params.contentInjectionMode = 'serviceworker';
        const dataUri = 'data:image/png;base64,AAAA';
        const html = `<img width="100"><img src="${dataUri}" width="100"><p>Paragraph with more than fifty characters of text so cleanUpLedeContent keeps it.</p>`;
        const archive = {
            getDirEntryByPath: async () => ({ redirect: false, namespace: 'A', url: 'ImgArticle' }),
            readUtf8File: (entry, cb) => cb(entry, '<html><body>' + html + '</body></html>')
        };
        document.body.innerHTML = '<a id="src" href="ImgArticle">Img</a>';
        const link = document.getElementById('src');
        link.touched = true;
        await popovers.populateKiwixPopoverDiv({ target: link, type: 'mouseover', clientX: 10, clientY: 10 }, link, { baseUrl: 'A/' }, false, archive);
        const popover = await waitForPopover('ImgArticle');
        assert.isNotNull(popover);
        const img = popover.querySelector('img:not(#popbreakouticon)');
        assert.strictEqual(img.getAttribute('src'), dataUri);
    });

    it('scopes close/breakout icon listeners to the current popover container', async function () {
        params.contentInjectionMode = 'serviceworker';
        const html = '<p>Paragraph with more than fifty characters of text so cleanUpLedeContent keeps it.</p>';
        const archive = {
            getDirEntryByPath: async () => ({ redirect: false, namespace: 'A', url: 'ScopedArticle' }),
            readUtf8File: (entry, cb) => cb(entry, '<html><body>' + html + '</body></html>')
        };
        document.body.innerHTML = '<div class="kiwixtooltip"><span id="popcloseicon">X</span><img id="popbreakouticon" /></div><a id="src" href="ScopedArticle">Link</a>';
        const link = document.getElementById('src');
        link.touched = true;
        await popovers.populateKiwixPopoverDiv({ target: link, type: 'mouseover', clientX: 10, clientY: 10 }, link, { baseUrl: 'A/' }, false, archive);
        const popover = await waitForPopover('ScopedArticle');
        assert.isNotNull(popover);
        const ownCloseIcon = popover.querySelector('#popcloseicon');
        ownCloseIcon.dispatchEvent(new window.MouseEvent('mousedown', { bubbles: true }));
        assert.strictEqual(popover.style.opacity, '0');
    });
});
