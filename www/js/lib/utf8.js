/**
 * utf8.js : UTF8 conversion functions
 * Original code from http://stackoverflow.com/users/553542/kadm , taken from
 * http://stackoverflow.com/questions/1240408/reading-bytes-from-a-javascript-string
 *
 * Copyright 2013-2014 Mossroy and contributors
 * Licence GPL v3:
 *
 * This file is part of Kiwix.
 *
 * Kiwix is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public Licence as published by
 * the Free Software Foundation, either version 3 of the Licence, or
 * (at your option) any later version.
 *
 * Kiwix is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public Licence for more details.
 *
 * You should have received a copy of the GNU General Public Licence
 * along with Kiwix (file LICENSE-GPLv3.txt).  If not, see <http://www.gnu.org/licenses/>
 */

'use strict';

var utf8 = {};

/**
 * Convert a String into a byte Array, with UTF8 encoding
 * @param {String} str
 * @returns {Array}
 */
utf8.toByteArray = function (str) {
    var byteArray = [];
    for (var i = 0; i < str.length; i++) {
        if (str.charCodeAt(i) <= 0x7F) {
            byteArray.push(str.charCodeAt(i));
        } else {
            var h = encodeURIComponent(str.charAt(i)).substr(1).split('%');
            for (var j = 0; j < h.length; j++) {
                byteArray.push(parseInt(h[j], 16));
            }
        }
    }
    return byteArray;
};

/**
 * Convert a byte Array into a String, with UTF8 encoding
 * @param {Array} data
 * @param {Boolean} zeroTerminated
 * @returns {String}
 */
utf8.parse = function (data, zeroTerminated) {
    var end = data.length;
    if (zeroTerminated) {
        for (var z = 0; z < end; z++) {
            if (data[z] === 0) {
                end = z;
                break;
            }
        }
    }

    var str = '';
    for (var idx = 0; idx < end;) {
        var u0 = data[idx++];
        if (!(u0 & 0x80)) {
            str += String.fromCharCode(u0);
            continue;
        }
        // Reject lone continuation bytes or invalid lead bytes >= 0xFE
        if ((u0 & 0xC0) === 0x80 || u0 >= 0xFE) {
            str += '\uFFFD';
            continue;
        }
        var seqLen = (u0 & 0xe0) === 0xc0 ? 2
            : (u0 & 0xf0) === 0xe0 ? 3
                : (u0 & 0xf8) === 0xf0 ? 4
                    : (u0 & 0xfc) === 0xf8 ? 5 : 6;
        // Never read past end (or consume a zero terminator in zeroTerminated mode)
        if (idx + seqLen - 1 > end) {
            str += '\uFFFD';
            break;
        }
        var valid = true;
        var cp = u0 & (seqLen === 2 ? 31 : seqLen === 3 ? 15 : seqLen === 4 ? 7 : seqLen === 5 ? 3 : 1);
        for (var k = 1; k < seqLen; k++) {
            var cont = data[idx];
            if ((cont & 0xC0) !== 0x80) {
                valid = false;
                break;
            }
            idx++;
            cp = (cp << 6) | (cont & 63);
        }
        if (!valid) {
            str += '\uFFFD';
            continue;
        }
        if (cp < 0x10000) {
            str += String.fromCharCode(cp);
        } else {
            var ch = cp - 0x10000;
            str += String.fromCharCode(0xD800 | (ch >> 10), 0xDC00 | (ch & 0x3FF));
        }
    }
    return str;
};

export default {
    toByteArray: utf8.toByteArray,
    parse: utf8.parse
};
