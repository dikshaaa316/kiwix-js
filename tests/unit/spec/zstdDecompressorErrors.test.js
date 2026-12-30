/* global describe, it, afterEach */
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { Script, createContext } from 'node:vm';
import * as sinon from 'sinon';
import zstd from '../../../www/js/lib/zstddec_wrapper.js';

const zstdSource = readFileSync(new URL('../../../www/js/lib/zstddec_wrapper.js', import.meta.url), 'utf8');

function loadZstdWrapperInVm (zdStub) {
    const stripped = zstdSource
        .replace(/^import uiUtil from .*$/m, '')
        .replace(/^import ZDASM from .*$/m, '')
        .replace(/^import ZDWASM from .*$/m, '')
        .replace(/export default \{\s*Decompressor: Decompressor\s*\}/, 'this.__exported = { Decompressor: Decompressor };');
    const ctx = createContext({
        self: {},
        params: { decompressorAPI: {} },
        uiUtil: { reportAssemblerErrorToAPIStatusPanel: function () {} },
        ZDASM: function () { return Promise.resolve(zdStub); },
        ZDWASM: function () { return Promise.reject(new Error('skip wasm')); },
        Int8Array: Int8Array,
        Int32Array: Int32Array,
        ArrayBuffer: ArrayBuffer,
        Uint8Array: Uint8Array,
        Promise: Promise,
        RangeError: RangeError,
        Error: Error,
        setTimeout: setTimeout,
        console: { log: function () {}, debug: function () {}, warn: function () {}, error: function () {} }
    });
    new Script(stripped).runInContext(ctx);
    return ctx;
}

describe('ZSTD Decompressor error propagation, EOF termination, and busy reset', function () {
    afterEach(function () {
        sinon.restore();
    });

    it('rejects corrupt ZSTD data instead of resolving undefined, and resets busy for subsequent reads', async function () {
        sinon.stub(console, 'error');
        const corruptDec = new zstd.Decompressor(function () {
            return Promise.resolve(new Uint8Array([0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08]));
        });
        await assert.rejects(corruptDec.readSliceSingleThread(0, 8), /Failed to decompress/);

        const readerSpy = sinon.stub().rejects(new Error('Second read reached reader'));
        const nextDec = new zstd.Decompressor(readerSpy);
        await assert.rejects(nextDec.readSliceSingleThread(0, 4), /Second read reached reader/);
        sinon.assert.calledOnce(readerSpy);
    });

    it('rejects EOF / empty-chunk stream instead of looping forever, and resets busy', async function () {
        sinon.stub(console, 'error');
        let reads = 0;
        const eofDec = new zstd.Decompressor(function () {
            reads++;
            return Promise.resolve(new Uint8Array(0));
        });
        await assert.rejects(eofDec.readSliceSingleThread(0, 8), /Unexpected end of ZSTD compressed stream/);
        assert.equal(reads, 1);

        const nextReader = sinon.stub().resolves(new Uint8Array(0));
        const followUpDec = new zstd.Decompressor(nextReader);
        await assert.rejects(followUpDec.readSliceSingleThread(0, 8), /Unexpected end of ZSTD compressed stream/);
        sinon.assert.calledOnce(nextReader);
    });

    it('rejects invalid slice lengths without leaving the decompressor busy', async function () {
        sinon.stub(console, 'error');
        const reader = sinon.stub().resolves(new Uint8Array(0));
        const dec = new zstd.Decompressor(reader);
        await assert.rejects(dec.readSliceSingleThread(0, -4), RangeError);
        sinon.assert.notCalled(reader);

        const nextReader = sinon.stub().rejects(new Error('Reached after RangeError'));
        const dec2 = new zstd.Decompressor(nextReader);
        await assert.rejects(dec2.readSliceSingleThread(0, 4), /Reached after RangeError/);
        sinon.assert.calledOnce(nextReader);
    });

    it('resets busy when _ZSTD_initDStream reports an error and propagates reader errors cleanly', async function () {
        const heapBuf = new ArrayBuffer(1024);
        let initErr = 1;
        const zdStub = {
            cwrap: function () { return function () { return 'mock zstd err'; }; },
            _ZSTD_createDStream: function () { return 1; },
            _ZSTD_DStreamInSize: function () { return 64; },
            _ZSTD_DStreamOutSize: function () { return 64; },
            _malloc: function (n) {
                const ptr = zdStub._nextPtr;
                zdStub._nextPtr += n;
                return ptr;
            },
            _nextPtr: 16,
            HEAP8: new Int8Array(heapBuf),
            HEAPU8: new Uint8Array(heapBuf),
            HEAP32: new Int32Array(heapBuf),
            _ZSTD_initDStream: function () { return initErr; },
            _ZSTD_isError: function (code) { return code !== 0; },
            _ZSTD_decompressStream: function () {
                const outPosPtr = zdStub._outBuffer.ptr >> 2;
                const inPosPtr = zdStub._inBuffer.ptr >> 2;
                zdStub.HEAP32[inPosPtr + 2] = zdStub._inBuffer.size;
                zdStub.HEAP32[outPosPtr + 2] = 4;
                zdStub.HEAP8.set([10, 20, 30, 40], zdStub._outBuffer.dst);
                return 0;
            }
        };
        const ctx = loadZstdWrapperInVm(zdStub);
        await Promise.resolve();
        await Promise.resolve();

        const dec = new ctx.__exported.Decompressor(function () {
            return Promise.resolve(new Uint8Array([1, 2, 3, 4]));
        });
        await assert.rejects(dec.readSliceSingleThread(0, 4), /Failed to initialize ZSTD decompression/);

        initErr = 0;
        const out = await dec.readSliceSingleThread(0, 4);
        assert.deepEqual(Array.from(out), [10, 20, 30, 40]);
    });
});
