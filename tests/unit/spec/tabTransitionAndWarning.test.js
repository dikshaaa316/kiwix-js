/* global describe, it, beforeEach, afterEach */
import { assert } from 'chai';
import { JSDOM } from 'jsdom';

describe('tabTransitionToSection and displayActiveContentWarning fixes', function () {
    let originalDocument;
    let originalWindow;
    let dom;

    beforeEach(function () {
        originalDocument = globalThis.document;
        originalWindow = globalThis.window;
    });

    afterEach(function () {
        if (dom) {
            dom.window.close();
            dom = null;
        }
        globalThis.document = originalDocument;
        globalThis.window = originalWindow;
    });

    async function loadUiUtilWithDom () {
        dom = new JSDOM(`<!DOCTYPE html><html><body>
            <div id="configuration" style="display: none;"></div>
            <div id="about" style="display: none;"></div>
            <div id="library" style="display: none;"></div>
            <iframe id="articleContent" style="display: '';"></iframe>
            <div id="navigationButtons"></div>
            <form id="formArticleSearch"></form>
            <div id="welcomeText"></div>
            <div id="searchingArticles"></div>
            <div id="activeContent" style="display: none;" class="kiwix-alert">
                <button data-hide="alert"></button>
                <span data-i18n="alert-activecontentwarning-part1">You must </span>
                <a id="swModeLink" href="#contentInjectionModeDiv">switch to ServiceWorker mode</a>
                <a id="stop" href="#expertSettingsDiv">Permanently hide</a>
            </div>
            <div id="downloadAlert" style="display: '';" class="kiwix-alert"></div>
            <input id="serviceworkerModeRadio" type="radio" />
            <input id="hideActiveContentWarningCheck" type="checkbox" />
            <button id="btnHome"></button>
            <button id="btnConfigure"></button>
        </body></html>`, { url: 'http://localhost/' });
        globalThis.document = dom.window.document;
        globalThis.window = dom.window;
        return (await import('../../../www/js/lib/uiUtil.js?bug-17-test-' + Date.now() + Math.random())).default;
    }

    it('hides extra home UI controls and .kiwix-alert elements when transitioning to About without animations', async function () {
        const uiUtil = await loadUiUtilWithDom();
        uiUtil.tabTransitionToSection('about', false);

        assert.strictEqual(dom.window.document.getElementById('about').style.display, '');
        assert.strictEqual(dom.window.document.getElementById('navigationButtons').style.display, 'none');
        assert.strictEqual(dom.window.document.getElementById('formArticleSearch').style.display, 'none');
        assert.strictEqual(dom.window.document.getElementById('welcomeText').style.display, 'none');
        assert.strictEqual(dom.window.document.getElementById('searchingArticles').style.display, 'none');
        assert.strictEqual(dom.window.document.getElementById('downloadAlert').style.display, 'none');
    });

    it('displays mode context in displayActiveContentWarning without clobbering DOM listeners or ServiceWorker text', async function () {
        const uiUtil = await loadUiUtilWithDom();
        uiUtil.displayActiveContentWarning('ServiceWorkerLocal');
        const activeContent = dom.window.document.getElementById('activeContent');
        assert.include(activeContent.textContent, 'ServiceWorkerLocal');
        assert.include(activeContent.textContent, 'switch to ServiceWorker mode');

        // Subsequent call without mode clears the mode badge cleanly
        uiUtil.displayActiveContentWarning();
        assert.notInclude(activeContent.textContent, 'ServiceWorkerLocal');
    });
});
