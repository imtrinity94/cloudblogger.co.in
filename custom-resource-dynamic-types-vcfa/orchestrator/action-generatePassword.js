var length = lengthChars ? Math.floor(lengthChars) : 20;
if (length < 12) {
    length = 12;
}
var upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
var lower = "abcdefghijkmnopqrstuvwxyz";
var digits = "23456789";
var symbols = "!#%+-=?@^_";
var all = upper + lower + digits + symbols;

function pick(chars) {
    return chars.charAt(Math.floor(Math.random() * chars.length));
}

var chars = [pick(upper), pick(lower), pick(digits), pick(symbols)];
while (chars.length < length) {
    chars.push(pick(all));
}
for (var i = chars.length - 1; i > 0; i--) {
    var j = Math.floor(Math.random() * (i + 1));
    var tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
}
return chars.join("");
