/* global describe, it, beforeEach, afterEach */
import { assert } from 'chai';
import { readFileSync } from 'node:fs';
import { Script, createContext } from 'node:vm';
import * as sinon from 'sinon';
import '../js/init.js';
import abstractFilesystemAccess from '../../../www/js/lib/abstractFilesystemAccess.js';
import cache from '../../../www/js/lib/cache.js';
import settingsStore from '../../../www/js/lib/settingsStore.js';

const appSource = readFileSync(new URL('../../../www/js/app.js', import.meta.url), 'utf8');

describe('FSA picker cancellation, permission enforcement, single-file persistence, and selectFired recovery', function () {
    let originalShowOpenFilePicker;
    let addedOption = false;

    beforeEach(function () {
        originalShowOpenFilePicker = window.showOpenFilePicker;
        if (typeof globalThis.Option === 'undefined') {
            globalThis.Option = window.Option;
            addedOption = true;
        }
        document.body.innerHTML = '<div id="chooseArchiveFromLocalStorage"><select id="archiveList"></select></div>' +
            '<span id="numberOfFilesCount"></span><span id="fileCountDisplay"></span>';
    });

    afterEach(function () {
        sinon.restore();
        window.showOpenFilePicker = originalShowOpenFilePicker;
        if (addedOption) {
            delete globalThis.Option;
            addedOption = false;
        }
    });

    it('getSelectedZimFromCache rejects when requestPermission returns denied instead of granted', async function () {
        const deniedHandle = {
            kind: 'file',
            queryPermission: async () => 'prompt',
            requestPermission: async () => 'denied',
            getFile: sinon.stub().rejects(new Error('should not call getFile when permission denied'))
        };
        sinon.stub(cache, 'idxDB').withArgs('zimFiles').callsArgWith(1, deniedHandle);

        let rejected = null;
        try {
            await abstractFilesystemAccess.getSelectedZimFromCache('wiki.zim');
        } catch (err) {
            rejected = err;
        }
        assert.isNotNull(rejected);
        assert.include(rejected.message, 'Permission denied');
        sinon.assert.notCalled(deniedHandle.getFile);
    });

    it('selectFileFromPickerViaFileSystemApi persists previousZimFileName and zimFilenames', async function () {
        const setItem = sinon.stub(settingsStore, 'setItem');
        sinon.stub(cache, 'idxDB').callsFake((_key, _val, cb) => cb());
        const fileObj = new File(['abc'], 'single.zim');
        window.showOpenFilePicker = async () => [{
            name: 'single.zim',
            getFile: async () => fileObj
        }];

        const files = await abstractFilesystemAccess.selectFileFromPickerViaFileSystemApi();
        assert.deepEqual(files, [fileObj]);
        sinon.assert.calledWithExactly(setItem, 'zimFilenames', 'single.zim', Infinity);
        sinon.assert.calledWithExactly(setItem, 'previousZimFileName', 'single.zim', Infinity);
    });

    it('setLocalArchiveFromFileList resets selectFired on empty or non-.zim file lists', function () {
        const fnMatch = appSource.match(/^function setLocalArchiveFromFileList \([\s\S]*?^\}/m);
        assert.isNotNull(fnMatch);
        const alertStub = sinon.stub();
        const ctx = createContext({
            selectFired: true,
            uiUtil: { systemAlert: alertStub },
            translateUI: { t: () => null },
            zimArchiveLoader: { loadArchiveFromFiles: sinon.stub() }
        });
        new Script(fnMatch[0]).runInContext(ctx);

        ctx.setLocalArchiveFromFileList([]);
        assert.isFalse(ctx.selectFired);

        ctx.selectFired = true;
        ctx.setLocalArchiveFromFileList([{ name: 'readme.txt' }]);
        assert.isFalse(ctx.selectFired);
        sinon.assert.calledOnce(alertStub);
    });

    it('FSA folderSelect and archiveFiles click handlers catch AbortError without unhandled rejections', async function () {
        const fnMatch = appSource.match(/^function displayFileSelect \([\s\S]*?^\}/m);
        assert.isNotNull(fnMatch);
        const listeners = {};
        const makeEl = (id) => ({
            style: {},
            value: null,
            addEventListener: (evt, fn) => { listeners[id + ':' + evt] = fn; }
        });
        const alertStub = sinon.stub();
        const refreshContainer = makeEl('refreshArchiveButtonContainer');
        const repickInst = makeEl('repickFolderInstruction');

        const ctx = createContext({
            params: { isFileSystemApiSupported: true, isWebkitDirApiSupported: false },
            isFirefoxOsDeviceStorageAvailable: false,
            isMobileDevice: false,
            folderSelect: makeEl('folderSelect'),
            archiveFiles: makeEl('archiveFiles'),
            document: {
                getElementById: (id) => {
                    if (id === 'refreshArchiveButtonContainer') return refreshContainer;
                    if (id === 'repickFolderInstruction') return repickInst;
                    return makeEl(id);
                }
            },
            abstractFilesystemAccess: {
                selectDirectoryFromPickerViaFileSystemApi: async () => {
                    throw new DOMException('User cancelled', 'AbortError');
                },
                selectFileFromPickerViaFileSystemApi: async () => {
                    throw new DOMException('User cancelled', 'AbortError');
                }
            },
            uiUtil: { systemAlert: alertStub },
            translateUI: { t: () => null },
            useLegacyFilePicker: () => {},
            setLocalArchiveFromFileList: () => {},
            console: console
        });
        new Script(fnMatch[0] + '\ndisplayFileSelect();').runInContext(ctx);

        await listeners['folderSelect:click']({ preventDefault: () => {} });
        await listeners['archiveFiles:click']({ preventDefault: () => {} });
        sinon.assert.notCalled(alertStub);
    });
});
