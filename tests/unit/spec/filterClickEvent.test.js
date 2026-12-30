/* global describe, it */
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { Script, createContext } from 'node:vm';
import * as sinon from 'sinon';

const appSource = readFileSync(new URL('../../../www/js/app.js', import.meta.url), 'utf8');
const fnMatch = appSource.match(/^function filterClickEvent \([\s\S]*?^\};/m);
if (!fnMatch) {
    throw new Error('Could not locate filterClickEvent in www/js/app.js');
}

describe('filterClickEvent click handling and null guards', function () {
    function runFilterClick (options) {
        const removePopovers = sinon.stub();
        const warnAndOpen = sinon.stub();
        const spinnerDisplay = sinon.stub();
        const showSlidingUIElements = sinon.stub();
        const handleClickOnReplayLink = sinon.stub();
        const openStub = sinon.stub();
        const closestAnchorEnclosingElement = sinon.stub().returns(
            Object.prototype.hasOwnProperty.call(options, 'clickedAnchor') ? options.clickedAnchor : null
        );
        const ctx = createContext({
            params: Object.assign({
                contentInjectionMode: 'serviceworker',
                openExternalLinksInNewTabs: false
            }, options.params),
            appstate: Object.assign({ isReplayWorkerAvailable: false }, options.appstate),
            selectedArchive: Object.assign({ zimType: 'open' }, options.selectedArchive),
            articleWindow: { location: { href: 'http://localhost/A/Home', protocol: 'http:' } },
            uiUtil: {
                closestAnchorEnclosingElement: closestAnchorEnclosingElement,
                warnAndOpenExternalLinkInNewTab: warnAndOpen,
                spinnerDisplay: spinnerDisplay,
                showSlidingUIElements: showSlidingUIElements
            },
            popovers: { removeKiwixPopoverDivs: removePopovers },
            translateUI: { t: function () { return ''; } },
            handleClickOnReplayLink: handleClickOnReplayLink,
            window: { open: openStub },
            setTimeout: function () { return 0; },
            console: { debug: function () {} }
        });
        new Script(fnMatch[0]).runInContext(ctx);
        const event = Object.assign({
            target: { ownerDocument: { id: 'doc' } },
            preventDefault: sinon.stub(),
            stopPropagation: sinon.stub()
        }, options.event);
        ctx.filterClickEvent(event);
        return {
            removePopovers: removePopovers,
            warnAndOpen: warnAndOpen,
            spinnerDisplay: spinnerDisplay,
            showSlidingUIElements: showSlidingUIElements,
            handleClickOnReplayLink: handleClickOnReplayLink,
            openStub: openStub,
            event: event
        };
    }

    it('does not throw when clicking outside an anchor while openExternalLinksInNewTabs is false', function () {
        const res = runFilterClick({
            clickedAnchor: null,
            params: { openExternalLinksInNewTabs: false }
        });
        sinon.assert.calledOnce(res.removePopovers);
        sinon.assert.notCalled(res.warnAndOpen);
    });

    it('still routes Zimit replay links when openExternalLinksInNewTabs is false', function () {
        const anchor = {
            href: 'http://localhost/C/-/site/page',
            hash: '',
            getAttribute: function () { return 'https://site/page'; }
        };
        const res = runFilterClick({
            clickedAnchor: anchor,
            params: { openExternalLinksInNewTabs: false },
            appstate: { isReplayWorkerAvailable: true },
            selectedArchive: { zimType: 'zimit2' }
        });
        sinon.assert.calledOnceWithExactly(res.handleClickOnReplayLink, res.event, anchor);
    });

    it('still opens sandboxed PDF links in a new tab when openExternalLinksInNewTabs is false', function () {
        const anchor = {
            href: 'http://localhost/A/file.pdf',
            protocol: 'http:',
            getAttribute: function () { return 'file.pdf'; }
        };
        const res = runFilterClick({
            clickedAnchor: anchor,
            params: { openExternalLinksInNewTabs: false }
        });
        sinon.assert.calledOnceWithExactly(res.openStub, 'http://localhost/A/file.pdf', '_blank');
        sinon.assert.notCalled(res.warnAndOpen);
    });

    it('does not hijack external http links when openExternalLinksInNewTabs is false', function () {
        const anchor = {
            href: 'https://example.com/',
            protocol: 'https:',
            getAttribute: function () { return 'https://example.com/'; }
        };
        const res = runFilterClick({
            clickedAnchor: anchor,
            params: { openExternalLinksInNewTabs: false }
        });
        sinon.assert.notCalled(res.warnAndOpen);
        sinon.assert.notCalled(res.openStub);
    });

    it('opens external links via warnAndOpenExternalLinkInNewTab when newcontainer is set even if openExternalLinksInNewTabs is false', function () {
        const anchor = {
            newcontainer: true,
            href: 'https://example.com/',
            protocol: 'https:',
            getAttribute: function () { return 'https://example.com/'; }
        };
        const res = runFilterClick({
            clickedAnchor: anchor,
            params: { openExternalLinksInNewTabs: false }
        });
        sinon.assert.calledOnceWithExactly(res.warnAndOpen, res.event, anchor);
    });

    it('does not throw when clicking an internal ZIM anchor whose href attribute is missing', function () {
        const anchor = {
            href: 'http://localhost/A/Page',
            protocol: 'http:',
            getAttribute: function () { return null; }
        };
        assert.doesNotThrow(function () {
            runFilterClick({
                clickedAnchor: anchor,
                params: { openExternalLinksInNewTabs: true }
            });
        });
    });
});
