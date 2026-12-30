/* global describe, it */
import { assert } from 'chai';
import { readFileSync } from 'node:fs';
import { Script, createContext } from 'node:vm';
import { JSDOM } from 'jsdom';
import uiUtil from '../../../www/js/lib/uiUtil.js?restricted-srcset-media-test';

const appSource = readFileSync(new URL('../../../www/js/app.js', import.meta.url), 'utf8');

describe('Restricted mode srcset batching, media null/redirect handling, and download redirect resolution', function () {
    it('loadImagesJQuery waits for all srcset candidates before starting next image and decodes URLs without requiring a descriptor', async function () {
        const displayMatch = appSource.match(/^function displayArticleContentInIframe \([\s\S]*?^\}/m);
        const srcsetMatch = displayMatch[0].match(/function loadImagesJQuery \(\) \{[\s\S]*?^\s{4}\}/m);
        assert.isNotNull(srcsetMatch);

        const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
        try {
            const doc = dom.window.document;
            const img1 = doc.createElement('img');
            img1.setAttribute('data-kiwixurl', 'I/main1.png');
            img1.setAttribute('data-kiwixsrcset', 'I/first%201x.png, I/second.png 2x');
            const img2 = doc.createElement('img');
            img2.setAttribute('data-kiwixurl', 'I/main2.png');
            doc.body.appendChild(img1);
            doc.body.appendChild(img2);

            const lookedUp = [];
            let resolveFirstSrcset;
            const ctx = createContext({
                iframeArticleContent: { contentDocument: doc },
                appstate: { expectedArticleURLToBeDisplayed: 'C/page' },
                uiUtil: {
                    feedNodeWithDataURI: (node, attr, content, mime, cb) => {
                        node[attr] = 'data:' + mime + ';base64,ok';
                        cb();
                    },
                    getDataUriFromUint8Array: async () => 'data:image/png;base64,item'
                },
                selectedArchive: {
                    getDirEntryByPath: (path) => {
                        lookedUp.push(path);
                        if (path === 'I/first 1x.png') {
                            return new Promise(resolve => {
                                resolveFirstSrcset = () => resolve({ getMimetype: () => 'image/png' });
                            });
                        }
                        return Promise.resolve({ getMimetype: () => 'image/png' });
                    },
                    readBinaryFile: (entry, cb) => cb(entry, new Uint8Array([1]))
                },
                console: console
            });

            new Script(srcsetMatch[0] + '\nloadImagesJQuery();').runInContext(ctx);
            await new Promise(resolve => setTimeout(resolve, 20));
            // I/second.png resolved while I/first 1x.png is still pending; I/main2.png must NOT start early
            assert.deepEqual(lookedUp, ['I/main1.png', 'I/first 1x.png', 'I/second.png']);

            resolveFirstSrcset();
            await new Promise(resolve => setTimeout(resolve, 20));
            assert.include(lookedUp, 'I/main2.png');
            assert.strictEqual(img1.srcset, 'data:image/png;base64,item 2x, data:image/png;base64,item');
        } finally {
            dom.window.close();
        }
    });

    it('insertMediaBlobsJQuery skips missing dirEntries and follows redirects without throwing', async function () {
        const displayMatch = appSource.match(/^function displayArticleContentInIframe \([\s\S]*?^\}/m);
        const helperMatch = appSource.match(/^function resolveDirEntryRedirect \([\s\S]*?^\}/m);
        const mediaMatch = displayMatch[0].match(/function insertMediaBlobsJQuery \(\) \{[\s\S]*?^\s{4}\}/m);
        assert.isNotNull(mediaMatch);

        const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
        try {
            const doc = dom.window.document;
            const audio = doc.createElement('audio');
            audio.setAttribute('data-kiwixurl', 'C/missing.mp3');
            audio.load = () => {};
            const video = doc.createElement('video');
            video.setAttribute('data-kiwixurl', 'C/alias.mp4');
            let videoLoaded = false;
            video.load = () => { videoLoaded = true; };
            doc.body.appendChild(audio);
            doc.body.appendChild(video);

            const targetEntry = { isRedirect: () => false, getMimetype: () => 'video/mp4' };
            const ctx = createContext({
                iframeArticleContent: { contentDocument: doc },
                regexpZIMUrlWithNamespace: /^[./]*([-ABCIJMUVWX]\/.+)$/,
                selectedArchive: {
                    getDirEntryByPath: async (path) => {
                        if (path === 'C/missing.mp3') return null;
                        return { isRedirect: () => true, url: 'C/alias.mp4' };
                    },
                    resolveRedirect: (_entry, cb) => cb(targetEntry),
                    readBinaryFile: (entry, cb) => cb(entry, new Uint8Array([1, 2]))
                },
                uiUtil: uiUtil,
                URL: { createObjectURL: () => 'blob:http://localhost/video' },
                Blob: Blob,
                console: console
            });

            new Script(helperMatch[0] + '\n' + mediaMatch[0] + '\ninsertMediaBlobsJQuery();').runInContext(ctx);
            await new Promise(resolve => setTimeout(resolve, 20));
            assert.isTrue(videoLoaded);
            assert.strictEqual(video.src, 'blob:http://localhost/video');
        } finally {
            dom.window.close();
        }
    });

    it('goToArticle resolves redirects before reading binary files in download branch', async function () {
        const helperMatch = appSource.match(/^function resolveDirEntryRedirect \([\s\S]*?^\}/m);
        const goMatch = appSource.match(/^function goToArticle \([\s\S]*?^\}/m);
        const redirectEntry = { isRedirect: () => true, getMimetype: () => undefined, url: 'C/alias.pdf' };
        const targetEntry = { isRedirect: () => false, getMimetype: () => 'application/pdf', url: 'C/real.pdf' };
        let readTarget = null;
        let downloadedMime = null;

        const ctx = createContext({
            uiUtil: {
                spinnerDisplay: () => {},
                displayFileDownloadAlert: (_path, _dl, mimetype) => { downloadedMime = mimetype; }
            },
            translateUI: { t: () => null },
            util: { escapeHtml: s => s },
            htmlRedirectHops: 2,
            selectedArchive: {
                getDirEntryByPath: async () => redirectEntry,
                resolveRedirect: (_entry, cb) => cb(targetEntry),
                readBinaryFile: (entry, cb) => {
                    readTarget = entry;
                    cb(entry, new Uint8Array([5]));
                }
            }
        });
        new Script(helperMatch[0] + '\n' + goMatch[0]).runInContext(ctx);
        ctx.goToArticle('C/alias.pdf', true, 'application/pdf');
        await new Promise(resolve => setTimeout(resolve, 20));
        assert.strictEqual(readTarget, targetEntry);
        assert.strictEqual(downloadedMime, 'application/pdf');
    });
});
