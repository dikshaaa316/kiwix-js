/* global describe, it, beforeEach, afterEach, params */
import { assert } from 'chai';
import * as sinon from 'sinon';
import '../js/init.js';
import abstractFilesystemAccess from '../../../www/js/lib/abstractFilesystemAccess.js';
import cache from '../../../www/js/lib/cache.js';
import settingsStore from '../../../www/js/lib/settingsStore.js';

describe('Drag-and-drop validates .zim extensions before mutating saved state', function () {
    let originalIsFsApi;
    let addedOption = false;

    beforeEach(function () {
        originalIsFsApi = params.isFileSystemApiSupported;
        if (typeof globalThis.Option === 'undefined') {
            globalThis.Option = window.Option;
            addedOption = true;
        }
        document.body.innerHTML = '<div id="chooseArchiveFromLocalStorage" style="display: none"><select id="archiveList"><option value="saved.zim">saved.zim</option></select></div>' +
            '<span id="numberOfFilesCount"></span><span id="fileCountDisplay"></span>';
    });

    afterEach(function () {
        sinon.restore();
        params.isFileSystemApiSupported = originalIsFsApi;
        if (addedOption) {
            delete globalThis.Option;
            addedOption = false;
        }
    });

    it('does not overwrite cache, dropdown, or zimFilenames when a non-ZIM file is dropped via File System API', async function () {
        params.isFileSystemApiSupported = true;
        const idxStub = sinon.stub(cache, 'idxDB');
        const setItemStub = sinon.stub(settingsStore, 'setItem');
        const event = {
            dataTransfer: {
                items: [{
                    getAsFileSystemHandle: async () => ({ kind: 'file', name: 'notes.txt' })
                }]
            }
        };

        const loadZim = await abstractFilesystemAccess.handleFolderOrFileDropViaFileSystemAPI(event);
        assert.isTrue(loadZim);
        sinon.assert.notCalled(idxStub);
        sinon.assert.notCalled(setItemStub);
        const options = Array.from(document.getElementById('archiveList').options, o => o.value);
        assert.deepEqual(options, ['saved.zim']);
    });

    it('does not store non-ZIM entries when dropping a directory via File System API', async function () {
        params.isFileSystemApiSupported = true;
        sinon.stub(cache, 'idxDB');
        const setItemStub = sinon.stub(settingsStore, 'setItem');
        const entries = [
            { kind: 'file', name: 'wiki.zim' },
            { kind: 'file', name: 'README.md' },
            { kind: 'directory', name: 'subdir' }
        ];
        const event = {
            dataTransfer: {
                items: [{
                    getAsFileSystemHandle: async () => ({
                        kind: 'directory',
                        values: () => entries.values()
                    })
                }]
            }
        };

        const loadZim = await abstractFilesystemAccess.handleFolderOrFileDropViaFileSystemAPI(event);
        assert.isFalse(loadZim);
        sinon.assert.calledWithExactly(setItemStub, 'zimFilenames', 'wiki.zim', Infinity);
    });

    it('does not overwrite dropdown or zimFilenames when a non-ZIM file is dropped via WebKit', async function () {
        const setItemStub = sinon.stub(settingsStore, 'setItem');
        const dropped = new File(['hello'], 'notes.txt');
        const event = {
            dataTransfer: {
                items: [{
                    webkitGetAsEntry: () => ({
                        isFile: true,
                        isDirectory: false,
                        name: 'notes.txt',
                        file: cb => cb(dropped)
                    })
                }]
            }
        };

        const res = await abstractFilesystemAccess.handleFolderOrFileDropViaWebkit(event);
        assert.isTrue(res.loadZim);
        assert.deepEqual(res.files, [dropped]);
        sinon.assert.notCalled(setItemStub);
        const options = Array.from(document.getElementById('archiveList').options, o => o.value);
        assert.deepEqual(options, ['saved.zim']);
    });
});
