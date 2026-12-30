/* global describe, it, afterEach */
import { assert } from 'chai';
import * as sinon from 'sinon';
import '../js/init.js';
import zimArchive from '../../../www/js/lib/zimArchive.js';
import zimfile from '../../../www/js/lib/zimfile.js';

describe('ZIMArchive error propagation and full-text null entry guard', function () {
    afterEach(function () {
        sinon.restore();
    });

    it('invokes callbackError when setListings rejects instead of swallowing the error', async function () {
        const expectedErr = new Error('listing failure');
        sinon.stub(zimfile, 'fromFileArray').resolves({
            _files: [{ name: 'test.zim' }],
            setListings: async () => { throw expectedErr; }
        });

        const errReceived = await new Promise((resolve, reject) => {
            new zimArchive.ZIMArchive(
                [new Blob(['x'])],
                null,
                () => reject(new Error('Expected callbackError, not callbackReady')),
                resolve
            );
        });
        assert.strictEqual(errReceived, expectedErr);
    });

    it('_searchArchiveParts rejects when part 0 (.zimaa) fails while stopping normally on missing subsequent parts', async function () {
        const proto = zimArchive.ZIMArchive.prototype;
        const firstErr = new Error('permission denied');
        const failingStorage = {
            get: async () => { throw firstErr; }
        };
        let rejectedErr = null;
        try {
            await proto._searchArchiveParts(failingStorage, 'archive.zim');
        } catch (err) {
            rejectedErr = err;
        }
        assert.strictEqual(rejectedErr, firstErr);

        const partA = { name: 'archive.zimaa' };
        const endStorage = {
            get: async (name) => {
                if (name === 'archive.zimaa') return partA;
                throw new Error('NotFound');
            }
        };
        const foundParts = await proto._searchArchiveParts(endStorage, 'archive.zim');
        assert.deepEqual(foundParts, [partA]);
    });

    it('findDirEntriesFromFullTextSearch skips null entries returned by getDirEntryByPath', async function () {
        const archive = Object.create(zimArchive.ZIMArchive.prototype);
        archive.isReady = () => true;
        archive.file = { minorVersion: 1 };
        archive.getContentNamespace = () => 'C';
        archive.callLibzimWorker = async () => ({
            results: [
                { path: 'MissingArticle', snippet: 'missing snippet' },
                { path: 'FoundArticle', snippet: 'found snippet' }
            ]
        });
        archive.getDirEntryByPath = async (path) => {
            if (path === 'C/MissingArticle') return null;
            return { namespace: 'C', url: 'FoundArticle' };
        };

        const search = { prefix: 'test', scanCount: 0 };
        const entries = await archive.findDirEntriesFromFullTextSearch(search, []);
        assert.strictEqual(entries.length, 1);
        assert.strictEqual(entries[0].url, 'FoundArticle');
        assert.strictEqual(entries[0].snippet, 'found snippet');
    });
});
