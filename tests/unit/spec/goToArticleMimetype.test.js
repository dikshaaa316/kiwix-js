/* global describe, it */
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { Script, createContext } from 'node:vm';
import * as sinon from 'sinon';

const appSource = readFileSync(new URL('../../../www/js/app.js', import.meta.url), 'utf8');
const fnMatch = appSource.match(/^function goToArticle \([\s\S]*?^\}/m);
if (!fnMatch) {
    throw new Error('Could not locate goToArticle in www/js/app.js');
}

describe('goToArticle mimetype operator precedence', function () {
    function runGoToArticle (options) {
        const spinnerDisplay = sinon.stub();
        const systemAlert = sinon.stub();
        const displayFileDownloadAlert = sinon.stub();
        const readArticle = sinon.stub();
        const activeContent = { style: { display: 'block' } };
        const ctx = createContext({
            uiUtil: {
                spinnerDisplay: spinnerDisplay,
                systemAlert: systemAlert,
                displayFileDownloadAlert: displayFileDownloadAlert,
                isFileAccessError: function () { return false; },
                fileAccessErrorMessage: function () { return ''; }
            },
            selectedArchive: {
                getDirEntryByPath: function () { return Promise.resolve(options.dirEntry); },
                readBinaryFile: function (dirEntry, cb) { cb(dirEntry, new Uint8Array([1, 2, 3])); }
            },
            translateUI: { t: function () { return ''; } },
            util: { escapeHtml: function (s) { return String(s); } },
            document: { getElementById: function () { return activeContent; } },
            params: { isLandingPage: true },
            appstate: { landingPageRestored: true },
            htmlRedirectHops: 2,
            setLandingPageRequest: sinon.stub(),
            readArticle: readArticle
        });
        // Rewrite return-less goToArticle body to return the promise via wrapping getDirEntryByPath
        let capturedPromise;
        // Wrap getDirEntryByPath so we can await the whole promise chain deterministically
        ctx.selectedArchive.getDirEntryByPath = function () {
            const p = Promise.resolve(options.dirEntry);
            return {
                then: function (onFulfilled) {
                    capturedPromise = p.then(onFulfilled);
                    return {
                        catch: function (onRejected) {
                            capturedPromise = capturedPromise.catch(onRejected);
                            return capturedPromise;
                        }
                    };
                }
            };
        };
        new Script(fnMatch[0]).runInContext(ctx);
        ctx.goToArticle(options.path || 'A/Test', options.download, options.contentType, options.isLandingPage);
        return capturedPromise.then(function () {
            return {
                ctx: ctx,
                spinnerDisplay: spinnerDisplay,
                systemAlert: systemAlert,
                displayFileDownloadAlert: displayFileDownloadAlert,
                readArticle: readArticle
            };
        });
    }

    it('shows article-not-found instead of throwing TypeError when contentType is set and dirEntry is null', async function () {
        const res = await runGoToArticle({
            path: 'A/Missing.pdf',
            contentType: 'application/pdf',
            dirEntry: null
        });
        assert.equal(res.ctx.htmlRedirectHops, 0);
        sinon.assert.calledWithExactly(res.spinnerDisplay, false);
        sinon.assert.calledOnce(res.systemAlert);
        assert.match(res.systemAlert.firstCall.args[0], /A\/Missing\.pdf/);
        sinon.assert.notCalled(res.readArticle);
    });

    it('uses explicit contentType rather than overwriting it with dirEntry.getMimetype()', async function () {
        const dirEntry = {
            getMimetype: sinon.stub().returns('text/html')
        };
        const res = await runGoToArticle({
            path: 'C/doc.bin',
            contentType: 'application/pdf',
            dirEntry: dirEntry
        });
        sinon.assert.notCalled(dirEntry.getMimetype);
        sinon.assert.calledOnce(res.displayFileDownloadAlert);
        assert.equal(res.displayFileDownloadAlert.firstCall.args[2], 'application/pdf');
        sinon.assert.notCalled(res.readArticle);
    });

    it('falls back to dirEntry.getMimetype() when contentType is omitted', async function () {
        const dirEntry = {
            getMimetype: sinon.stub().returns('text/html')
        };
        const res = await runGoToArticle({
            path: 'A/Article',
            dirEntry: dirEntry
        });
        sinon.assert.calledOnce(dirEntry.getMimetype);
        sinon.assert.calledOnceWithExactly(res.readArticle, dirEntry);
    });
});
