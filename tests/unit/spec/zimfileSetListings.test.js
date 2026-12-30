/* global describe, it */
import { assert } from 'chai';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import '../js/init.js';
import zimfile from '../../../www/js/lib/zimfile.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

describe('ZIMFile.prototype.setListings race and error-recovery fixes', function () {
    it('populates legacy v0 articleCount and articlePtrPos before resolving setListings()', async function () {
        const testFolder = join(__dirname, '../../../tests/zims/legacy-ray-charles');
        const blobs = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l', 'm', 'n', 'o'].map(c => {
            const filename = 'wikipedia_en_ray_charles_2015-06.zima' + c;
            const blob = new Blob([readFileSync(join(testFolder, filename))]);
            blob.name = filename;
            return blob;
        });

        const zf = await zimfile.fromFileArray(blobs);
        assert.isNull(zf.articleCount);
        await zf.setListings([]);
        assert.strictEqual(zf.articleCount, 236);
        assert.strictEqual(zf.articlePtrPos, zf.titlePtrPos + 3 * 4);
    });

    it('continues processing earlier listings when a listing lookup rejects', async function () {
        const checkedUrls = [];
        const fakeZimFile = Object.create(
            Object.getPrototypeOf(await zimfile.fromFileArray([
                Object.assign(new Blob([readFileSync(join(__dirname, '../../../tests/zims/tonedear/tonedear.com_en_2024-09.zim'))]), {
                    name: 'tonedear.com_en_2024-09.zim'
                })
            ]))
        );
        fakeZimFile.minorVersion = 1;
        fakeZimFile.entryCount = 2;
        fakeZimFile.dirEntryByUrlIndex = async (idx) => {
            // URL index sorted lexicographically: 0 => 'broken/listing', 1 => 'titleOrdered/v1'
            const entry = idx === 0
                ? { namespace: 'X', url: 'broken/listing', cluster: 99, blob: 0 }
                : { namespace: 'X', url: 'titleOrdered/v1', cluster: 0, blob: 0 };
            checkedUrls.push(entry.url);
            return entry;
        };
        fakeZimFile.blob = async (cluster) => {
            if (cluster === 99) throw new Error('corrupt listing');
            return { ptr: 4096, size: 40 };
        };

        await fakeZimFile.setListings([
            { path: 'X/titleOrdered/v1', ptrName: 'articlePtrPos', countName: 'articleCount' },
            { path: 'X/broken/listing', ptrName: 'fullTextIndex', countName: 'fullTextIndexSize' }
        ]);

        assert.include(checkedUrls, 'broken/listing');
        assert.include(checkedUrls, 'titleOrdered/v1');
        assert.strictEqual(fakeZimFile.articlePtrPos, 4096);
        assert.strictEqual(fakeZimFile.articleCount, 10);
    });
});
