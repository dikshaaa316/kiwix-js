/* global describe, it */
import { assert } from 'chai';
import utf8 from '../../../www/js/lib/utf8.js';

describe('utf8.parse bounds and zero-termination guards', function () {
    it('decodes valid 1-, 2-, 3-, and 4-byte UTF-8 sequences', function () {
        const bytes = new TextEncoder().encode('Aé€😀');
        assert.strictEqual(utf8.parse(bytes), 'Aé€😀');
    });

    it('stops at 0x00 in zeroTerminated mode even if the byte before NUL starts a multi-byte sequence', function () {
        // 'a' + truncated 0xC3 + NUL + 'title'
        const bytes = new Uint8Array([0x61, 0xC3, 0x00, 0x74, 0x69, 0x74, 0x6C, 0x65, 0x00]);
        const parsed = utf8.parse(bytes, true);
        assert.strictEqual(parsed, 'a\uFFFD');
        assert.notInclude(parsed, 'title');
    });

    it('does not read past buffer end on truncated trailing multi-byte sequences', function () {
        assert.strictEqual(utf8.parse(new Uint8Array([0xF0, 0x9F])), '\uFFFD');
        assert.strictEqual(utf8.parse(new Uint8Array([0xC3])), '\uFFFD');
    });

    it('recovers cleanly on invalid continuation bytes without dropping subsequent ASCII', function () {
        const parsed = utf8.parse(new Uint8Array([0xE2, 0x41, 0x42]));
        assert.strictEqual(parsed, '\uFFFDAB');
    });
});
