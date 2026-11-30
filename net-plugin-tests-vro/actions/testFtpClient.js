// [LAB][testFtpClient] End-to-end test of the Net plug-in FTPClient class against lab-nettest01.
// Reads host, ports and accounts from config element LAB/NetTest/LAB_NetTestServer.
// Returns a JSON report: { class, run, summary, results: [ {id, method, case, expected, actual, status, ms} ] }
var TAG = "[LAB][testFtpClient] ";
var RUN = "t" + new Date().getTime();
var R = [];

function short(v) {
    var s;
    if (v === null) { s = "null"; }
    else if (v === undefined) { s = "undefined"; }
    else if (v instanceof Array) { s = "[" + v.join(", ") + "]"; }
    else { s = String(v); }
    s = s.replace(/\r/g, "\\r").replace(/\n/g, "\\n");
    return s.length > 300 ? s.substring(0, 300) + "...(" + s.length + " chars)" : s;
}
// fn returns {pass: true|false|null, actual: any}; pass null = INFO (behaviour recorded, no fixed expectation)
// input debug (boolean): log the start of every case
function rec(id, method, kase, expected, fn) {
    if (debug) { System.log(TAG + "start " + id); }
    var row = { id: id, method: method, "case": kase, expected: expected };
    var t0 = new Date().getTime();
    try {
        var r = fn();
        row.actual = short(r.actual);
        row.status = r.pass === null ? "INFO" : (r.pass ? "PASS" : "FAIL");
    } catch (e) {
        row.actual = "UNEXPECTED EXCEPTION: " + short(e);
        row.status = "FAIL";
    }
    row.ms = new Date().getTime() - t0;
    R.push(row);
}
function tryCall(f) {
    try { return { threw: false, value: f() }; } catch (e) { return { threw: true, error: String(e) }; }
}
function arrHas(arr, name) {
    if (!arr) { return false; }
    for (var i = 0; i < arr.length; i++) { if (String(arr[i]) === name || String(arr[i]).split("/").pop() === name) { return true; } }
    return false;
}
function cfgValue(key) {
    var cat = Server.getConfigurationElementCategoryWithPath("LAB/NetTest");
    if (!cat) { throw TAG + "config category LAB/NetTest not found"; }
    for (var i = 0; i < cat.configurationElements.length; i++) {
        if (cat.configurationElements[i].name === "LAB_NetTestServer") {
            var a = cat.configurationElements[i].getAttributeWithKey(key);
            return a ? a.value : null;
        }
    }
    throw TAG + "config element LAB_NetTestServer not found";
}
function newClient() {
    var c = new FTPClient();
    c.connectTimeout = 8000;
    c.timeout = 30000;
    return c;
}
function session(ssl, port) {
    var c = newClient();
    if (ssl) { c.enableSSL(true); }
    c.connect(HOST, port);
    if (!c.login(USER, PASS, null)) { throw TAG + "login failed on port " + port + " reply " + c.replyCode; }
    return c;
}

var HOST = cfgValue("host");
var PORT = cfgValue("ftpPort");
var PORT_IMPLICIT = cfgValue("ftpsImplicitPort");
var USER = cfgValue("testUsername");
var PASS = cfgValue("testPassword");
var UTF8_TEXT = "café ✓ 测试\n";
var UNICODE_NAME = "café-测试.txt";
var created = [];

// ---------------- 1. Before connect ----------------
rec("F01", "FTPClient()", "new client: attribute defaults before connect", "isConnected false, isAvailable false, attributes readable", function () {
    var c = new FTPClient();
    var st = tryCall(function () { return c.state; });
    var rc = tryCall(function () { return c.replyCode; });
    var cw = tryCall(function () { return c.cwd; });
    var out = tryCall(function () { return c.output; });
    var a = "isConnected=" + c.isConnected() + " isAvailable=" + c.isAvailable() + " state=" + (st.threw ? "THROWS " + st.error : st.value) +
        " replyCode=" + (rc.threw ? "THROWS" : rc.value) + " cwd=" + (cw.threw ? "THROWS " + cw.error : cw.value) + " output=" + (out.threw ? "THROWS" : out.value);
    return { pass: c.isConnected() === false && c.isAvailable() === false, actual: a };
});
rec("F02", "connectTimeout/timeout", "set then read back before connect", "values read back as set", function () {
    var c = new FTPClient();
    c.connectTimeout = 4321; c.timeout = 9876;
    var a = "connectTimeout=" + c.connectTimeout + " timeout=" + c.timeout;
    return { pass: c.connectTimeout == 4321 && c.timeout == 9876, actual: a };
});
rec("F02b", "tcpNoDelay/soLinger", "set before connect", "INFO: socket options need an open socket?", function () {
    var c = new FTPClient();
    var a = tryCall(function () { c.tcpNoDelay = true; return c.tcpNoDelay; });
    var b = tryCall(function () { c.soLinger = 7; return c.soLinger; });
    return { pass: null, actual: "tcpNoDelay: " + (a.threw ? a.error : a.value) + " | soLinger: " + (b.threw ? b.error : b.value) };
});
rec("F02c", "tcpNoDelay/soLinger", "set then read back after connect", "values read back as set", function () {
    var c = newClient();
    c.connect(HOST, PORT);
    c.tcpNoDelay = true; c.soLinger = 7;
    var a = "tcpNoDelay=" + c.tcpNoDelay + " soLinger=" + c.soLinger;
    var ok = c.tcpNoDelay == true && c.soLinger == 7;
    c.tcpNoDelay = false;
    a += " | after tcpNoDelay=false: " + c.tcpNoDelay;
    c.disconnect();
    return { pass: ok, actual: a };
});
rec("F03", "connect", "closed port (2121)", "throws connection refused quickly", function () {
    var c = newClient();
    var r = tryCall(function () { return c.connect(HOST, 2121); });
    return { pass: r.threw && c.isConnected() === false, actual: r.threw ? r.error : "no error, isConnected=" + c.isConnected() };
});
rec("F04", "connect", "unresolvable host name", "throws unknown host", function () {
    var c = newClient();
    var r = tryCall(function () { return c.connect("no-such-host.invalid", 21); });
    return { pass: r.threw, actual: r.threw ? r.error : "no error" };
});
rec("F05", "connect / connectTimeout", "non-routable address with connectTimeout 3000 ms", "throws after about 3 s", function () {
    var c = new FTPClient();
    c.connectTimeout = 3000;
    var t0 = new Date().getTime();
    var r = tryCall(function () { return c.connect("10.255.255.1", 21); });
    var ms = new Date().getTime() - t0;
    return { pass: r.threw && ms >= 2500 && ms < 6000, actual: (r.threw ? r.error : "no error") + " after " + ms + " ms" };
});
rec("F06", "listAll / getString", "call before connect", "throws (not connected)", function () {
    var c = newClient();
    var a = tryCall(function () { return c.listAll("/"); });
    var b = tryCall(function () { return c.getString("x"); });
    return { pass: a.threw && b.threw, actual: "listAll: " + (a.threw ? a.error : short(a.value)) + " | getString: " + (b.threw ? b.error : short(b.value)) };
});
rec("F07", "connect", "null host", "throws", function () {
    var c = newClient();
    var r = tryCall(function () { return c.connect(null, 21); });
    return { pass: r.threw, actual: r.threw ? r.error : "no error, isConnected=" + c.isConnected() };
});

// ---------------- 2. Plain session: connect, login, status ----------------
var ftp = newClient();
rec("F10", "connect / replyCode / output / state", "connect to " + HOST + ":" + PORT, "replyCode 220, banner in output, isConnected/isAvailable true", function () {
    var ret = ftp.connect(HOST, PORT);
    var a = "return=" + short(ret) + " replyCode=" + ftp.replyCode + " output=" + ftp.output + " isConnected=" + ftp.isConnected() + " isAvailable=" + ftp.isAvailable();
    return { pass: ftp.replyCode == 220 && String(ftp.output).indexOf("Lab Net test FTP ready") !== -1 && ftp.isConnected() && ftp.isAvailable(), actual: a };
});
rec("F11", "login", "wrong password", "returns false, replyCode 530", function () {
    var ok = ftp.login(USER, "wrong-password", null);
    return { pass: ok === false && ftp.replyCode == 530, actual: "return=" + ok + " replyCode=" + ftp.replyCode + " output=" + ftp.output };
});
rec("F12", "login", "correct password on the same connection after a failed login", "returns true, replyCode 230", function () {
    var ok = ftp.login(USER, PASS, null);
    return { pass: ok === true && ftp.replyCode == 230, actual: "return=" + ok + " replyCode=" + ftp.replyCode };
});
rec("F12b", "state", "read the state attribute after login", "INFO: is it a cached value or a live STAT call?", function () {
    ftp.executeCommand("NOOP", null);
    var before = ftp.replyCode;
    var st = ftp.state;
    var after = ftp.replyCode;
    return { pass: null, actual: "replyCode before=" + before + " after reading state=" + after + " state=" + short(st) };
});
rec("F13", "login", "login again while already logged in", "INFO: server/wrapper behaviour", function () {
    var r = tryCall(function () { return ftp.login(USER, PASS, "acct"); });
    return { pass: null, actual: r.threw ? r.error : "return=" + r.value + " replyCode=" + ftp.replyCode };
});
rec("F14", "cwd (get)", "read after login", "/home/" + USER, function () {
    return { pass: String(ftp.cwd) === "/home/" + USER, actual: ftp.cwd };
});
rec("F15", "getStatus", "STAT after login", "status text with server info", function () {
    var s = ftp.getStatus();
    return { pass: s !== null && String(s).length > 0, actual: s + " | replyCode=" + ftp.replyCode };
});

// ---------------- 3. Listing ----------------
rec("F20", "listAll", "relative path 'ftp'", "files + dirs incl. unicode and space names", function () {
    var l = ftp.listAll("ftp");
    var need = ["hello.txt", "empty.txt", "sub dir", "empty-dir", "upload", UNICODE_NAME, "large-5mb.txt", "binary.bin"];
    var miss = [];
    for (var i = 0; i < need.length; i++) { if (!arrHas(l, need[i])) { miss.push(need[i]); } }
    return { pass: miss.length === 0, actual: "count=" + (l ? l.length : "null") + " missing=[" + miss.join(", ") + "] list=" + short(l) };
});
rec("F21", "listFile", "'ftp' returns files only", "no directories in result", function () {
    var l = ftp.listFile("ftp");
    var hasDir = arrHas(l, "sub dir") || arrHas(l, "empty-dir");
    return { pass: l !== null && !hasDir && arrHas(l, "hello.txt"), actual: short(l) };
});
rec("F22", "listDir", "'ftp' returns directories only", "sub dir, empty-dir, upload, read-only-dir; no files", function () {
    var l = ftp.listDir("ftp");
    return { pass: l !== null && arrHas(l, "sub dir") && arrHas(l, "upload") && !arrHas(l, "hello.txt"), actual: short(l) };
});
rec("F23", "listAll", "absolute path /home/" + USER + "/ftp", "same entries as relative", function () {
    var a = ftp.listAll("/home/" + USER + "/ftp");
    var b = ftp.listAll("ftp");
    return { pass: a !== null && b !== null && a.length === b.length, actual: "abs=" + (a ? a.length : "null") + " rel=" + (b ? b.length : "null") + " first=" + (a && a.length ? a[0] : "") };
});
rec("F24", "listAll", "empty string and null path", "INFO: lists cwd or fails", function () {
    var a = tryCall(function () { return ftp.listAll(""); });
    var b = tryCall(function () { return ftp.listAll(null); });
    return { pass: null, actual: "'' -> " + (a.threw ? a.error : short(a.value)) + " | null -> " + (b.threw ? b.error : short(b.value)) };
});
rec("F25", "listAll", "empty directory ftp/empty-dir", "zero-length array", function () {
    var l = ftp.listAll("ftp/empty-dir");
    return { pass: l !== null && l.length === 0, actual: short(l) };
});
rec("F26", "listAll", "non-existent path", "INFO: empty array, null or error", function () {
    var r = tryCall(function () { return ftp.listAll("ftp/does-not-exist"); });
    return { pass: null, actual: (r.threw ? r.error : short(r.value)) + " replyCode=" + ftp.replyCode };
});
rec("F27", "listAll", "path with a space 'ftp/sub dir'", "contains file with spaces.txt and nested", function () {
    var l = ftp.listAll("ftp/sub dir");
    return { pass: arrHas(l, "file with spaces.txt") && arrHas(l, "nested"), actual: short(l) };
});
rec("F28", "listFile", "path that is a file 'ftp/hello.txt'", "INFO: single entry or empty", function () {
    var r = tryCall(function () { return ftp.listFile("ftp/hello.txt"); });
    return { pass: null, actual: r.threw ? r.error : short(r.value) };
});
rec("F29", "cwd (set)", "set cwd 'ftp' then list ''", "cwd /home/" + USER + "/ftp", function () {
    ftp.cwd = "ftp";
    var now = ftp.cwd;
    var l = tryCall(function () { return ftp.listFile(""); });
    return { pass: String(now) === "/home/" + USER + "/ftp", actual: "cwd=" + now + " listFile('')=" + (l.threw ? l.error : short(l.value)) };
});
rec("F30", "cwd (set)", "set cwd to a non-existent directory", "INFO: throws or cwd unchanged", function () {
    var r = tryCall(function () { ftp.cwd = "no-such-dir"; return ftp.cwd; });
    return { pass: null, actual: (r.threw ? r.error : "cwd now=" + r.value) + " replyCode=" + ftp.replyCode };
});
rec("F31", "cwd (set)", "set cwd with '..' back to home", "/home/" + USER, function () {
    ftp.cwd = "/home/" + USER + "/ftp";
    ftp.cwd = "..";
    return { pass: String(ftp.cwd) === "/home/" + USER, actual: ftp.cwd };
});

// ---------------- 4. getString ----------------
rec("F40", "getString", "small text file", "exact content", function () {
    var s = ftp.getString("ftp/hello.txt");
    return { pass: s === "Hello from the lab FTP server\nline 2\n", actual: s };
});
rec("F41", "getString", "zero-byte file", "empty string", function () {
    var s = ftp.getString("ftp/empty.txt");
    return { pass: s === "", actual: "value=" + short(s) + " type=" + typeof s };
});
rec("F42", "getString", "UTF-8 content", "decoded as UTF-8 (cafe-acute, check mark, CJK)", function () {
    var s = ftp.getString("ftp/utf8-content.txt");
    return { pass: s === UTF8_TEXT, actual: s + " length=" + (s ? s.length : "null") };
});
rec("F43", "getString", "CRLF line endings", "INFO: CRLF kept or converted", function () {
    var s = ftp.getString("ftp/crlf.txt");
    return { pass: null, actual: s + " length=" + (s ? s.length : "null") + (s && s.indexOf("\r") !== -1 ? " (CR kept)" : " (CR stripped)") };
});
rec("F44", "getString", "5 MB text file", "full content (7082489 chars)", function () {
    var s = ftp.getString("ftp/large-5mb.txt");
    return { pass: s !== null && s.length === 7082489, actual: "length=" + (s ? s.length : "null") };
});
rec("F45", "getString", "4 KB binary file", "INFO: string length vs 4096 bytes (binary is not safe as string)", function () {
    var s = ftp.getString("ftp/binary.bin");
    return { pass: null, actual: "length=" + (s ? s.length : "null") };
});
rec("F46", "getString", "non-existent remote file", "INFO: null, empty or error; replyCode 550", function () {
    var r = tryCall(function () { return ftp.getString("ftp/missing.txt"); });
    return { pass: null, actual: (r.threw ? r.error : "value=" + short(r.value)) + " replyCode=" + ftp.replyCode };
});
rec("F47", "getString", "file without read permission", "INFO: null, empty or error; replyCode 550", function () {
    var r = tryCall(function () { return ftp.getString("ftp/no-read.txt"); });
    return { pass: null, actual: (r.threw ? r.error : "value=" + short(r.value)) + " replyCode=" + ftp.replyCode };
});
rec("F48", "getString", "unicode file name", "content 'unicode name'", function () {
    var s = ftp.getString("ftp/" + UNICODE_NAME);
    return { pass: s === "unicode name\n", actual: s + " replyCode=" + ftp.replyCode };
});
rec("F49", "getString", "path with spaces", "content 'spaces in name'", function () {
    var s = ftp.getString("ftp/sub dir/file with spaces.txt");
    return { pass: s === "spaces in name\n", actual: s };
});
rec("F50", "getString", "a directory instead of a file", "INFO: error or null", function () {
    var r = tryCall(function () { return ftp.getString("ftp/sub dir"); });
    return { pass: null, actual: (r.threw ? r.error : "value=" + short(r.value)) + " replyCode=" + ftp.replyCode };
});

// ---------------- 5. putString ----------------
var up = "ftp/upload/" + RUN;
rec("F60", "putString", "new file, then read back", "same content", function () {
    var ret = ftp.putString("first content\n", up + "-a.txt");
    created.push(up + "-a.txt");
    var s = ftp.getString(up + "-a.txt");
    return { pass: s === "first content\n", actual: "return=" + ret + " readBack=" + s + " replyCode=" + ftp.replyCode };
});
var contentA = null;
rec("F61", "putString", "overwrite an existing file", "content replaced, not appended", function () {
    ftp.putString("second\n", up + "-a.txt");
    var s = ftp.getString(up + "-a.txt");
    contentA = s;
    return { pass: s === "second\n", actual: s };
});
rec("F61b", "executeCommand DELE + putString", "workaround: delete first, then putString", "content is only the new text", function () {
    ftp.putString("one\n", up + "-w.txt");
    created.push(up + "-w.txt");
    ftp.executeCommand("DELE", up + "-w.txt");
    ftp.putString("two\n", up + "-w.txt");
    var s = ftp.getString(up + "-w.txt");
    return { pass: s === "two\n", actual: s };
});
rec("F62", "putString", "empty string content", "zero-byte file (SIZE 0)", function () {
    var ret = ftp.putString("", up + "-empty.txt");
    created.push(up + "-empty.txt");
    var code = ftp.executeCommand("SIZE", up + "-empty.txt");
    return { pass: code == 213 && String(ftp.output).indexOf("213 0") !== -1, actual: "return=" + ret + " SIZE reply=" + code + " " + ftp.output };
});
rec("F63", "putString", "UTF-8 content round trip", "identical string after getString", function () {
    ftp.putString(UTF8_TEXT, up + "-utf8.txt");
    created.push(up + "-utf8.txt");
    var s = ftp.getString(up + "-utf8.txt");
    var code = ftp.executeCommand("SIZE", up + "-utf8.txt");
    return { pass: s === UTF8_TEXT, actual: "readBack=" + s + " SIZE=" + ftp.output + " (UTF-8 bytes expected 17)" };
});
rec("F64", "putString", "1 MB content round trip", "length 1048576 after read back", function () {
    var chunk = "0123456789abcdef";
    var big = "";
    for (var i = 0; i < 16; i++) { big += chunk; }      // 256
    var b2 = big; for (var j = 0; j < 12; j++) { b2 = b2 + b2; } // 256 * 4096 = 1 MB
    ftp.putString(b2, up + "-1mb.txt");
    created.push(up + "-1mb.txt");
    var s = ftp.getString(up + "-1mb.txt");
    return { pass: s !== null && s.length === 1048576, actual: "sent=" + b2.length + " readBack=" + (s ? s.length : "null") };
});
rec("F65", "putString", "content with CRLF", "INFO: CRLF kept or converted", function () {
    ftp.putString("a\r\nb\r\n", up + "-crlf.txt");
    created.push(up + "-crlf.txt");
    var s = ftp.getString(up + "-crlf.txt");
    ftp.executeCommand("SIZE", up + "-crlf.txt");
    return { pass: null, actual: "readBack=" + short(s) + " SIZE=" + ftp.output };
});
rec("F66", "putString", "target directory does not exist", "INFO: error or failure code 553", function () {
    var r = tryCall(function () { return ftp.putString("x", "ftp/no-dir/" + RUN + ".txt"); });
    return { pass: null, actual: (r.threw ? r.error : "return=" + r.value) + " replyCode=" + ftp.replyCode };
});
rec("F67", "putString", "read-only directory", "INFO: error or failure code 553", function () {
    var r = tryCall(function () { return ftp.putString("x", "ftp/read-only-dir/" + RUN + ".txt"); });
    return { pass: null, actual: (r.threw ? r.error : "return=" + r.value) + " replyCode=" + ftp.replyCode };
});
rec("F68", "putString", "file name with spaces and unicode", "round trip works", function () {
    var name = up + " spécial 测.txt";
    ftp.putString("named\n", name);
    created.push(name);
    var s = ftp.getString(name);
    var l = ftp.listFile("ftp/upload");
    return { pass: s === "named\n", actual: "readBack=" + s + " listed=" + arrHas(l, RUN + " spécial 测.txt") };
});
rec("F69", "putString", "null content", "INFO: error or empty file", function () {
    var r = tryCall(function () { return ftp.putString(null, up + "-null.txt"); });
    created.push(up + "-null.txt");
    return { pass: null, actual: (r.threw ? r.error : "return=" + r.value) + " replyCode=" + ftp.replyCode };
});

// ---------------- 6. executeCommand ----------------
rec("F70", "executeCommand", "PWD with null args", "257 and path in output", function () {
    var code = ftp.executeCommand("PWD", null);
    return { pass: code == 257 && String(ftp.output).indexOf("/home/" + USER) !== -1, actual: "return=" + code + " output=" + ftp.output };
});
rec("F71", "executeCommand", "SYST with empty args", "215", function () {
    var code = ftp.executeCommand("SYST", "");
    return { pass: code == 215, actual: "return=" + code + " output=" + ftp.output };
});
rec("F72", "executeCommand", "NOOP", "200", function () {
    var code = ftp.executeCommand("NOOP", null);
    return { pass: code == 200, actual: "return=" + code + " output=" + ftp.output };
});
rec("F73", "executeCommand", "FEAT (multi-line reply)", "211 with feature lines", function () {
    var code = ftp.executeCommand("FEAT", null);
    return { pass: code == 211 && String(ftp.output).indexOf("UTF8") !== -1, actual: "return=" + code + " output=" + ftp.output };
});
rec("F74", "executeCommand", "MKD new directory, then listDir", "257, directory listed", function () {
    var code = ftp.executeCommand("MKD", up + "-dir");
    var l = ftp.listDir("ftp/upload");
    return { pass: code == 257 && arrHas(l, RUN + "-dir"), actual: "return=" + code + " output=" + ftp.output };
});
rec("F75", "executeCommand", "MKD an existing directory", "550", function () {
    var code = ftp.executeCommand("MKD", up + "-dir");
    return { pass: code == 550, actual: "return=" + code + " output=" + ftp.output };
});
rec("F76", "executeCommand", "RNFR + RNTO rename", "350 then 250; new name readable", function () {
    var c1 = ftp.executeCommand("RNFR", up + "-a.txt");
    var c2 = ftp.executeCommand("RNTO", up + "-b.txt");
    created.push(up + "-b.txt");
    var s = ftp.getString(up + "-b.txt");
    return { pass: c1 == 350 && c2 == 250 && s === contentA, actual: "RNFR=" + c1 + " RNTO=" + c2 + " readBack=" + s };
});
rec("F77", "executeCommand", "SIZE and MDTM", "213 for both", function () {
    var c1 = ftp.executeCommand("SIZE", "ftp/hello.txt");
    var o1 = ftp.output;
    var c2 = ftp.executeCommand("MDTM", "ftp/hello.txt");
    return { pass: c1 == 213 && c2 == 213 && String(o1).indexOf("37") !== -1, actual: "SIZE=" + c1 + " " + o1 + " MDTM=" + c2 + " " + ftp.output };
});
rec("F78", "executeCommand", "SITE CHMOD", "200", function () {
    var code = ftp.executeCommand("SITE", "CHMOD 600 " + up + "-b.txt");
    return { pass: code == 200, actual: "return=" + code + " output=" + ftp.output };
});
rec("F79", "executeCommand", "DELE existing then DELE again", "250 then 550", function () {
    var c1 = ftp.executeCommand("DELE", up + "-b.txt");
    var c2 = ftp.executeCommand("DELE", up + "-b.txt");
    return { pass: c1 == 250 && c2 == 550, actual: "first=" + c1 + " second=" + c2 + " output=" + ftp.output };
});
rec("F80", "executeCommand", "RMD directory", "250", function () {
    var code = ftp.executeCommand("RMD", up + "-dir");
    return { pass: code == 250, actual: "return=" + code + " output=" + ftp.output };
});
rec("F81", "executeCommand", "unknown command XYZZ", "500", function () {
    var code = ftp.executeCommand("XYZZ", null);
    return { pass: code == 500, actual: "return=" + code + " output=" + ftp.output };
});
rec("F82", "executeCommand", "lower-case command 'pwd'", "257 (commands are case-insensitive)", function () {
    var code = ftp.executeCommand("pwd", null);
    return { pass: code == 257, actual: "return=" + code + " output=" + ftp.output };
});
rec("F83", "executeCommand + cwd", "raw CWD /tmp, then read cwd attribute", "INFO: does the cwd attribute follow a raw CWD?", function () {
    var code = ftp.executeCommand("CWD", "/tmp");
    var now = ftp.cwd;
    ftp.cwd = "/home/" + USER;
    return { pass: null, actual: "CWD=" + code + " cwd attribute=" + now + " (restored to /home/" + USER + ")" };
});
rec("F84", "executeCommand", "data command LIST sent raw (no data connection)", "INFO: 425 or similar", function () {
    var r = tryCall(function () { return ftp.executeCommand("LIST", null); });
    return { pass: null, actual: (r.threw ? r.error : "return=" + r.value) + " output=" + ftp.output + " isAvailable=" + ftp.isAvailable() };
});
rec("F85", "isAvailable / NOOP", "session still usable after raw LIST", "NOOP 200", function () {
    var r = tryCall(function () { return ftp.executeCommand("NOOP", null); });
    return { pass: !r.threw && r.value == 200, actual: r.threw ? r.error : "NOOP=" + r.value + " output=" + ftp.output };
});

// ---------------- 7. getFile / putFile (Orchestrator server file system) ----------------
var TMP = System.getTempDirectory();
rec("F90", "getFile", "remote hello.txt to System.getTempDirectory()", "file written, same content", function () {
    var local = TMP + "/" + RUN + "-get.txt";
    var ret = ftp.getFile("ftp/hello.txt", local);
    var fr = new FileReader(local);
    var content = null;
    if (fr.exists) { fr.open(); content = fr.readAll(); fr.close(); }
    return { pass: content === "Hello from the lab FTP server\nline 2\n", actual: "tmp=" + TMP + " return=" + ret + " exists=" + fr.exists + " content=" + short(content) };
});
rec("F91", "putFile", "local temp file to remote, then getString", "same content", function () {
    var local = TMP + "/" + RUN + "-get.txt";
    var ret = ftp.putFile(local, up + "-put.txt");
    created.push(up + "-put.txt");
    var s = ftp.getString(up + "-put.txt");
    return { pass: s === "Hello from the lab FTP server\nline 2\n", actual: "return=" + ret + " readBack=" + short(s) };
});
rec("F92", "getFile", "write into /var/run/vco (restricted from 9.1.1)", "blocked or error", function () {
    var r = tryCall(function () { return ftp.getFile("ftp/hello.txt", "/var/run/vco/" + RUN + ".txt"); });
    var fr = new FileReader("/var/run/vco/" + RUN + ".txt");
    var ex = fr.exists;
    var del = tryCall(function () { var f = new File("/var/run/vco/" + RUN + ".txt"); if (f.exists) { f.deleteFile(); } return new File("/var/run/vco/" + RUN + ".txt").exists; });
    return { pass: r.threw || !ex, actual: (r.threw ? r.error : "return=" + r.value) + " fileExists=" + ex + " cleanedUp=" + (del.threw ? del.error : !del.value) };
});
rec("F92b", "FileWriter (comparison)", "script FileWriter into /var/run/vco", "INFO: is the 9.1.1 restriction on scripts only?", function () {
    var path = "/var/run/vco/" + RUN + "-fw.txt";
    var r = tryCall(function () { var w = new FileWriter(path); w.open(); w.write("x"); w.close(); return new File(path).exists; });
    tryCall(function () { var f = new File(path); if (f.exists) { f.deleteFile(); } return true; });
    return { pass: null, actual: r.threw ? "blocked: " + r.error : "written=" + r.value };
});
rec("F93", "putFile", "local file does not exist", "throws or returns failure", function () {
    var r = tryCall(function () { return ftp.putFile(TMP + "/" + RUN + "-missing.txt", up + "-never.txt"); });
    return { pass: r.threw || r.value === null || r.value < 0 || r.value === false, actual: r.threw ? r.error : "return=" + r.value };
});
rec("F94", "getFile", "remote file does not exist", "INFO: error, failure code or empty local file", function () {
    var local = TMP + "/" + RUN + "-missing-remote.txt";
    var r = tryCall(function () { return ftp.getFile("ftp/missing.txt", local); });
    var fr = new FileReader(local);
    return { pass: null, actual: (r.threw ? r.error : "return=" + r.value) + " localExists=" + fr.exists + " replyCode=" + ftp.replyCode };
});
rec("F95", "getFile", "local path in a missing directory", "throws or failure", function () {
    var r = tryCall(function () { return ftp.getFile("ftp/hello.txt", TMP + "/no-dir-" + RUN + "/x.txt"); });
    return { pass: r.threw || r.value === null || r.value < 0 || r.value === false, actual: r.threw ? r.error : "return=" + r.value };
});
rec("F96", "getFile + putFile", "binary.bin round trip through the Orchestrator file system", "remote SIZE stays 4096", function () {
    var local = TMP + "/" + RUN + "-bin.bin";
    ftp.getFile("ftp/binary.bin", local);
    ftp.putFile(local, up + "-bin.bin");
    created.push(up + "-bin.bin");
    ftp.executeCommand("SIZE", up + "-bin.bin");
    return { pass: String(ftp.output).indexOf("213 4096") !== -1, actual: "SIZE=" + ftp.output };
});

rec("F97", "executeCommand TYPE I + getFile/putFile", "workaround: switch the server to binary before a binary round trip", "INFO: does a raw TYPE I keep binary.bin at 4096 bytes?", function () {
    var t = ftp.executeCommand("TYPE", "I");
    var local = TMP + "/" + RUN + "-bin2.bin";
    ftp.getFile("ftp/binary.bin", local);
    var localLen = new File(local).length;
    ftp.putFile(local, up + "-bin2.bin");
    created.push(up + "-bin2.bin");
    ftp.executeCommand("SIZE", up + "-bin2.bin");
    var size = ftp.output;
    ftp.executeCommand("TYPE", "A");
    return { pass: null, actual: "TYPE I reply=" + t + " local length=" + localLen + " remote SIZE=" + size };
});
rec("F98", "getFile", "local length of binary.bin in default mode", "INFO: bytes on the Orchestrator side vs 4096", function () {
    var local = TMP + "/" + RUN + "-bin3.bin";
    ftp.getFile("ftp/binary.bin", local);
    return { pass: null, actual: "local length=" + new File(local).length };
});
var tmpFiles = ["-get.txt", "-missing-remote.txt", "-bin.bin", "-bin2.bin", "-bin3.bin"];
rec("F99", "File.deleteFile (cleanup)", "remove the local temp files this run created", "all removed", function () {
    var left = 0;
    for (var i = 0; i < tmpFiles.length; i++) {
        var f = new File(TMP + "/" + RUN + tmpFiles[i]);
        if (f.exists) { f.deleteFile(); }
        if (new File(TMP + "/" + RUN + tmpFiles[i]).exists) { left++; }
    }
    return { pass: left === 0, actual: "left=" + left };
});

// ---------------- 8. Disconnect and reuse ----------------
rec("F100", "disconnect", "disconnect the session", "isConnected false", function () {
    var ret = ftp.disconnect();
    var st = tryCall(function () { return ftp.state; });
    return { pass: ftp.isConnected() === false, actual: "return=" + short(ret) + " isConnected=" + ftp.isConnected() + " isAvailable=" + ftp.isAvailable() + " state=" + (st.threw ? st.error : st.value) };
});
rec("F101", "disconnect", "disconnect twice", "no error", function () {
    var r = tryCall(function () { return ftp.disconnect(); });
    return { pass: !r.threw, actual: r.threw ? r.error : "ok" };
});
rec("F102", "getString / executeCommand", "call after disconnect", "throws", function () {
    var a = tryCall(function () { return ftp.getString("ftp/hello.txt"); });
    var b = tryCall(function () { return ftp.executeCommand("NOOP", null); });
    return { pass: a.threw && b.threw, actual: "getString: " + (a.threw ? a.error : short(a.value)) + " | NOOP: " + (b.threw ? b.error : b.value) };
});
rec("F103", "connect", "reconnect the same object after disconnect", "connect + login work again", function () {
    ftp.connect(HOST, PORT);
    var ok = ftp.login(USER, PASS, null);
    var s = ftp.getString("ftp/hello.txt");
    return { pass: ok && s === "Hello from the lab FTP server\nline 2\n", actual: "login=" + ok + " readBack ok=" + (s !== null) };
});
rec("F104", "connect", "connect again while already connected", "INFO", function () {
    var r = tryCall(function () { return ftp.connect(HOST, PORT); });
    return { pass: null, actual: (r.threw ? r.error : "no error") + " isConnected=" + ftp.isConnected() + " replyCode=" + ftp.replyCode };
});
tryCall(function () { return ftp.disconnect(); });

// ---------------- 9. Anonymous ----------------
rec("F110", "login", "anonymous user (read-only root /srv/ftp)", "login true, pub/readme.txt readable", function () {
    var c = newClient();
    c.connect(HOST, PORT);
    var ok = c.login("anonymous", "guest@vmw.lab", null);
    var l = c.listAll("pub");
    var s = c.getString("pub/readme.txt");
    c.disconnect();
    return { pass: ok && arrHas(l, "readme.txt") && s === "anonymous read-only file\n", actual: "login=" + ok + " list=" + short(l) + " content=" + short(s) };
});
rec("F111", "putString", "anonymous upload", "refused (550/553)", function () {
    var c = newClient();
    c.connect(HOST, PORT);
    c.login("ftp", "", null);
    var r = tryCall(function () { return c.putString("x", "pub/" + RUN + ".txt"); });
    var code = c.replyCode;
    c.disconnect();
    return { pass: code == 550 || code == 553, actual: (r.threw ? r.error : "return=" + r.value) + " replyCode=" + code };
});
rec("F112", "login", "empty user name", "returns false", function () {
    var c = newClient();
    c.connect(HOST, PORT);
    var r = tryCall(function () { return c.login("", "", null); });
    var code = c.replyCode;
    c.disconnect();
    return { pass: !r.threw && r.value === false, actual: (r.threw ? r.error : "return=" + r.value) + " replyCode=" + code };
});

// ---------------- 10. SSL / FTPS ----------------
rec("F120", "enableSSL", "enableSSL(true) before connect to port 21 (server supports AUTH TLS)", "INFO: explicit FTPS works or not", function () {
    var c = newClient();
    var ret = c.enableSSL(true);
    var r = tryCall(function () { c.connect(HOST, PORT); return c.login(USER, PASS, null); });
    var a = "enableSSL return=" + short(ret) + " connect/login: " + (r.threw ? r.error : r.value) + " replyCode=" + (r.threw ? "" : c.replyCode);
    if (!r.threw && r.value) {
        var s = tryCall(function () { return c.getString("ftp/hello.txt"); });
        var p = tryCall(function () { c.putString("tls\n", up + "-tls21.txt"); return c.getString(up + "-tls21.txt"); });
        created.push(up + "-tls21.txt");
        a += " getString=" + (s.threw ? s.error : short(s.value)) + " putString readBack=" + (p.threw ? p.error : short(p.value));
    }
    tryCall(function () { return c.disconnect(); });
    return { pass: null, actual: a };
});
rec("F121", "enableSSL", "enableSSL(true) to implicit FTPS port 990", "INFO: implicit FTPS works or not", function () {
    var c = newClient();
    c.timeout = 10000;
    c.enableSSL(true);
    var r = tryCall(function () { c.connect(HOST, PORT_IMPLICIT); return c.login(USER, PASS, null); });
    var a = "connect/login: " + (r.threw ? r.error : r.value) + " output=" + (r.threw ? "" : c.output);
    if (!r.threw && r.value) {
        var s = tryCall(function () { return c.listFile("ftp"); });
        var p = tryCall(function () { c.putString("tls990\n", up + "-tls990.txt"); return c.getString(up + "-tls990.txt"); });
        created.push(up + "-tls990.txt");
        a += " listFile=" + (s.threw ? s.error : (s.value ? s.value.length + " entries" : "null")) + " putString readBack=" + (p.threw ? p.error : short(p.value));
    }
    tryCall(function () { return c.disconnect(); });
    return { pass: null, actual: a };
});
rec("F122", "enableSSL", "plain client (no SSL) to implicit port 990", "fails within timeout", function () {
    var c = newClient();
    c.connectTimeout = 5000;
    c.timeout = 5000;
    var t0 = new Date().getTime();
    var r = tryCall(function () { c.connect(HOST, PORT_IMPLICIT); return c.login(USER, PASS, null); });
    var ms = new Date().getTime() - t0;
    tryCall(function () { return c.disconnect(); });
    return { pass: r.threw || r.value === false, actual: (r.threw ? r.error : "login=" + r.value) + " after " + ms + " ms" };
});
rec("F123", "enableSSL", "enableSSL(true) after connect", "INFO: throws, ignored or applied", function () {
    var c = newClient();
    c.connect(HOST, PORT);
    var r = tryCall(function () { return c.enableSSL(true); });
    var l = tryCall(function () { return c.login(USER, PASS, null); });
    tryCall(function () { return c.disconnect(); });
    return { pass: null, actual: "enableSSL: " + (r.threw ? r.error : "ok") + " login after: " + (l.threw ? l.error : l.value) };
});
rec("F124", "enableSSL", "enableSSL(false) after enableSSL(true), port 21", "plain session works", function () {
    var c = newClient();
    c.enableSSL(true);
    c.enableSSL(false);
    c.connect(HOST, PORT);
    var ok = c.login(USER, PASS, null);
    var s = c.getString("ftp/hello.txt");
    c.disconnect();
    return { pass: ok && s !== null, actual: "login=" + ok + " getString ok=" + (s !== null) };
});

function rebex(port) {
    var c = new FTPClient(); c.connectTimeout = 8000; c.timeout = 15000;
    c.enableSSL(true);
    var r = tryCall(function () { c.connect("test.rebex.net", port); var ok = c.login("demo", "password", null); var s = c.getString("readme.txt"); return "login=" + ok + " readme length=" + (s ? s.length : "null"); });
    tryCall(function () { return c.disconnect(); });
    return r.threw ? r.error : r.value;
}
rec("F125", "enableSSL", "public server with a trusted certificate: test.rebex.net:21 (explicit FTPS)", "INFO: separates certificate trust from client behaviour", function () {
    return { pass: null, actual: rebex(21) };
});
rec("F126", "enableSSL", "public server with a trusted certificate: test.rebex.net:990 (implicit FTPS)", "INFO", function () {
    return { pass: null, actual: rebex(990) };
});

rec("F127", "enableSSL + executeCommand PBSZ/PROT", "workaround: implicit FTPS on " + PORT_IMPLICIT + " with PBSZ 0 + PROT P sent by hand", "INFO: data channel works once PROT P is set (needs the server certificate in the Orchestrator trust store)", function () {
    var c = newClient();
    c.enableSSL(true);
    var r = tryCall(function () {
        c.connect(HOST, PORT_IMPLICIT);
        if (!c.login(USER, PASS, null)) { return "login failed"; }
        var before = c.listFile("ftp");
        var a = "before PROT P: listFile=" + (before ? before.length : "null") + " reply=" + c.replyCode;
        c.executeCommand("PBSZ", "0");
        var p = c.executeCommand("PROT", "P");
        var l = c.listFile("ftp");
        var name = up + "-prot.txt";
        c.putString("tls ok\n", name);
        created.push(name);
        a += " | PROT P=" + p + " listFile=" + (l ? l.length : "null") + " put/readBack=" + short(c.getString(name));
        return a;
    });
    tryCall(function () { return c.disconnect(); });
    return { pass: null, actual: r.threw ? r.error : r.value };
});

// ---------------- 11. Socket timeout ----------------
rec("F130", "timeout", "timeout 1 ms then download 5 MB", "INFO: socket timeout error or success", function () {
    var c = session(false, PORT);
    c.timeout = 1;
    var r = tryCall(function () { return c.getString("ftp/large-5mb.txt"); });
    tryCall(function () { return c.disconnect(); });
    return { pass: null, actual: r.threw ? r.error : "length=" + (r.value ? r.value.length : "null") };
});

// ---------------- Cleanup ----------------
var cleaned = 0;
var cl = tryCall(function () { return session(false, PORT); });
if (!cl.threw) {
    for (var x = 0; x < created.length; x++) {
        var d = tryCall(function () { return cl.value.executeCommand("DELE", created[x]); });
        if (!d.threw && d.value == 250) { cleaned++; }
    }
    tryCall(function () { return cl.value.disconnect(); });
}

var pass = 0, fail = 0, info = 0;
for (var k = 0; k < R.length; k++) { if (R[k].status === "PASS") { pass++; } else if (R[k].status === "FAIL") { fail++; } else { info++; } }
System.log(TAG + "run " + RUN + ": " + R.length + " cases, " + pass + " pass, " + fail + " fail, " + info + " info; cleaned " + cleaned + "/" + created.length + " remote files");
return JSON.stringify({ "class": "FTPClient", run: RUN, server: HOST, summary: { total: R.length, pass: pass, fail: fail, info: info, remoteFilesCleaned: cleaned + "/" + created.length }, results: R });