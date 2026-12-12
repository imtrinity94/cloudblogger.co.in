/**
 * com.sandbox.terraform/encodeBase64Utf8
 * @param {string} text
 */
var chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
var input = (text === null || text === undefined) ? "" : "" + text;
var bytes = [];
for (var i = 0; i < input.length; i++) {
    var code = input.charCodeAt(i);
    if (code >= 0xD800 && code <= 0xDBFF && i + 1 < input.length) {
        var low = input.charCodeAt(i + 1);
        if (low >= 0xDC00 && low <= 0xDFFF) {
            code = 0x10000 + ((code - 0xD800) << 10) + (low - 0xDC00);
            i++;
        }
    }
    if (code < 0x80) {
        bytes.push(code);
    } else if (code < 0x800) {
        bytes.push(0xC0 | (code >> 6), 0x80 | (code & 0x3F));
    } else if (code < 0x10000) {
        bytes.push(0xE0 | (code >> 12), 0x80 | ((code >> 6) & 0x3F), 0x80 | (code & 0x3F));
    } else {
        bytes.push(0xF0 | (code >> 18), 0x80 | ((code >> 12) & 0x3F), 0x80 | ((code >> 6) & 0x3F), 0x80 | (code & 0x3F));
    }
}
var out = [];
for (var j = 0; j < bytes.length; j += 3) {
    var b1 = bytes[j];
    var b2 = j + 1 < bytes.length ? bytes[j + 1] : 0;
    var b3 = j + 2 < bytes.length ? bytes[j + 2] : 0;
    var triple = (b1 << 16) | (b2 << 8) | b3;
    out.push(chars.charAt((triple >> 18) & 0x3F));
    out.push(chars.charAt((triple >> 12) & 0x3F));
    out.push(j + 1 < bytes.length ? chars.charAt((triple >> 6) & 0x3F) : "=");
    out.push(j + 2 < bytes.length ? chars.charAt(triple & 0x3F) : "=");
}
return out.join("");
