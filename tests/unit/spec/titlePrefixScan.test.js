/* global describe, it */
import { assert } from 'chai';
import '../js/init.js';
import zimArchive from '../../../www/js/lib/zimArchive.js';

describe('findDirEntriesWithPrefixCaseSensitive prefix boundary', function () {
    it('stops scanning once titles no longer start with the prefix even if they contain it later', async function () {
        const titles = ['apple', 'apricot', 'banana', 'cab', 'dab', 'eagle', 'far', 'gazelle'];
        const fakeArchive = Object.create(zimArchive.ZIMArchive.prototype);
        fakeArchive.file = {
            minorVersion: 1,
            articleCount: titles.length,
            entryCount: titles.length,
            dirEntryByTitleIndex: async (idx) => ({
                namespace: 'C',
                url: titles[idx] + '.html',
                title: titles[idx],
                getTitleOrUrl: () => titles[idx]
            })
        };
        fakeArchive.isReady = () => true;

        const search = { status: 'init', size: 25, found: 0, scanCount: 0 };
        const matched = [];

        await new Promise(resolve => {
            fakeArchive.findDirEntriesWithPrefixCaseSensitive('a', search, function (entries, countReport, interim) {
                if (interim) {
                    matched.push(...entries.map(e => e.getTitleOrUrl()));
                } else {
                    resolve();
                }
            });
        });

        assert.deepEqual(matched, ['apple', 'apricot']);
        // Scans 'apple', 'apricot', and stops immediately after seeing 'banana' (does not read 'cab', 'dab', ...)
        assert.strictEqual(search.scanCount, 3);
    });
});
