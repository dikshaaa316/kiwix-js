/* global describe, it, beforeEach, afterEach, params */
import { assert } from 'chai';
import * as sinon from 'sinon';
import uiUtil from '../../../www/js/lib/uiUtil.js';

describe('uiUtil safe percent-decoding guards', function () {
    let savedZimType;
    let savedHideWarning;
    let originalOpen;

    beforeEach(function () {
        savedZimType = params.zimType;
        savedHideWarning = params.hideExternalLinkWarning;
        originalOpen = window.open;
    });

    afterEach(function () {
        sinon.restore();
        params.zimType = savedZimType;
        params.hideExternalLinkWarning = savedHideWarning;
        window.open = originalOpen;
    });

    it('deriveZimUrlFromRelativeUrl does not throw on literal % or malformed %E0%A4 sequences and still decodes valid runs', function () {
        assert.strictEqual(
            uiUtil.deriveZimUrlFromRelativeUrl('chart_50%.png', 'C/article.html'),
            'C/chart_50%.png'
        );
        assert.strictEqual(
            uiUtil.deriveZimUrlFromRelativeUrl('caf%C3%A9%2050%.png', 'C/dir/article.html'),
            'C/dir/café 50%.png'
        );
        assert.strictEqual(
            uiUtil.deriveZimUrlFromRelativeUrl('bad_%E0%A4_name%20ok.html', 'A/index.html'),
            'A/bad_%E0%A4_name ok.html'
        );
    });

    it('warnAndOpenExternalLinkInNewTab handles literal % in zimit2 links without throwing URIError', function () {
        params.zimType = 'zimit2';
        params.hideExternalLinkWarning = true;
        const openStub = sinon.stub();
        window.open = openStub;

        const fakeAnchor = {
            href: 'https://example.com/search?q=100%&tag=a%20b',
            origin: 'https://example.com',
            target: '_blank'
        };
        assert.doesNotThrow(() => {
            uiUtil.warnAndOpenExternalLinkInNewTab(null, fakeAnchor);
        });
        sinon.assert.calledOnceWithExactly(openStub, 'https://example.com/search?q=100%&tag=a b', '_blank');
    });
});
