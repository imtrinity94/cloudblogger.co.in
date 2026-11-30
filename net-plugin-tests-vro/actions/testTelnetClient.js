// [LAB][testTelnetClient] End-to-end test of the Net plug-in TelnetClient class against lab-nettest01.
// Reads host, ports and accounts from config element LAB/NetTest/LAB_NetTestServer.
// Input debug (boolean): log the start of every case.
// Returns a JSON report: { class, run, summary, results: [ {id, method, case, expected, actual, status, ms} ] }
var TAG = "[LAB][testTelnetClient] ";
var RUN = "t" + new Date().getTime();
var R = [];

function short(v) {
    var s;
    if (v === null) { s = "null"; }
    else if (v === undefined) { s = "undefined"; }
    else if (v instanceof Array) { s = "[" + v.join(",") + "]"; }
    else { s = String(v); }
    s = s.replace(/\r/g, "\\r").replace(/\n/g, "\\n").replace(/\u001b/g, "\\e");
    return s.length > 300 ? s.substring(0, 300) + "...(" + s.length + " chars)" : s;
}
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
function newClient(term) {
    var c = new TelnetClient(term === undefined ? "VT100" : term);
    c.connectTimeout = 8000;
    return c;
}
// Read until the regex matches the accumulated text or maxMs passes (bounded loop)
function readUntil(c, re, maxMs) {
    var buf = "";
    var deadline = new Date().getTime() + maxMs;
    while (new Date().getTime() < deadline) {
        if (c.waitForData(200)) {
            buf += String(c.receiveAsString());
            if (re.test(buf)) { return { matched: true, text: buf }; }
        }
    }
    return { matched: false, text: buf };
}
var PROMPT = "NTPROMPT> ";
var PROMPT_RE = /NTPROMPT> $/;
// Log in and set a fixed prompt; returns the client
function shell(term) {
    var c = newClient(term);
    c.connect(HOST, PORT);
    if (!readUntil(c, /login: ?$/, 15000).matched) { throw TAG + "no login prompt"; }
    c.sendString(USER + "\r\n");
    if (!readUntil(c, /Password: ?$/, 10000).matched) { throw TAG + "no password prompt"; }
    c.sendString(PASS + "\r\n");
    if (!readUntil(c, /\$ $/, 15000).matched) { throw TAG + "no shell prompt after login"; }
    c.sendString("export PS1='" + PROMPT + "'\r\n");
    readUntil(c, PROMPT_RE, 5000);
    return c;
}
// Discard anything still pending (e.g. extra prompts) so the next read starts clean
function drain(c) { while (c.waitForData(150)) { c.receiveAsString(); } }
function cmd(c, line, maxMs) {
    drain(c);
    c.sendString(line + "\r\n");
    return readUntil(c, PROMPT_RE, maxMs || 10000);
}
function close(c) { tryCall(function () { return c.disconnect(); }); }

var HOST = cfgValue("host");
var PORT = cfgValue("telnetPort");
var PORT_TLS = cfgValue("telnetTlsPort");
var FTP_PORT = cfgValue("ftpPort");
var USER = cfgValue("testUsername");
var PASS = cfgValue("testPassword");

// ---------------- 1. Construction and before connect ----------------
rec("T01", "TelnetClient(terminal)", "constructor with VT100, xterm, ANSI, empty and null terminal", "objects created", function () {
    var out = [];
    var terms = ["VT100", "xterm", "ANSI", "", null];
    var ok = true;
    for (var i = 0; i < terms.length; i++) {
        var r = tryCall(function () { return new TelnetClient(terms[i]); });
        out.push(short(terms[i]) + ":" + (r.threw ? "THROWS " + r.error : "ok"));
        if (i < 3 && r.threw) { ok = false; }
    }
    var none = tryCall(function () { return new TelnetClient(); });
    out.push("no argument:" + (none.threw ? "THROWS " + none.error : "ok"));
    return { pass: ok, actual: out.join(" | ") };
});
rec("T02", "connectTimeout/timeout", "set then read back before connect", "values read back as set", function () {
    var c = new TelnetClient("VT100");
    c.connectTimeout = 4321; c.timeout = 9876;
    return { pass: c.connectTimeout == 4321 && c.timeout == 9876, actual: "connectTimeout=" + c.connectTimeout + " timeout=" + c.timeout + " isConnected=" + c.isConnected() + " isAvailable=" + c.isAvailable() };
});
rec("T02b", "tcpNoDelay/soLinger", "before connect, then after connect", "values read back after connect", function () {
    var c = newClient();
    var pre = tryCall(function () { c.tcpNoDelay = true; c.soLinger = 7; return "ok"; });
    c.connect(HOST, PORT);
    c.tcpNoDelay = true; c.soLinger = 7;
    var ok = c.tcpNoDelay == true && c.soLinger == 7;
    var a = "before connect: " + (pre.threw ? pre.error : pre.value) + " | after connect tcpNoDelay=" + c.tcpNoDelay + " soLinger=" + c.soLinger;
    close(c);
    return { pass: ok, actual: a };
});
rec("T03", "connect", "closed port 2323", "throws connection refused", function () {
    var r = tryCall(function () { return newClient().connect(HOST, 2323); });
    return { pass: r.threw, actual: r.threw ? r.error : "no error" };
});
rec("T04", "connect", "unresolvable host", "throws", function () {
    var r = tryCall(function () { return newClient().connect("no-such-host.invalid", 23); });
    return { pass: r.threw, actual: r.threw ? r.error : "no error" };
});
rec("T05", "connect / connectTimeout", "non-routable address, connectTimeout 3000 ms", "throws after about 3 s", function () {
    var c = new TelnetClient("VT100");
    c.connectTimeout = 3000;
    var t0 = new Date().getTime();
    var r = tryCall(function () { return c.connect("10.255.255.1", 23); });
    var ms = new Date().getTime() - t0;
    return { pass: r.threw && ms >= 2500 && ms < 6000, actual: (r.threw ? r.error : "no error") + " after " + ms + " ms" };
});
rec("T06", "sendString / waitForData / receiveAsString", "call before connect", "throw or return safely (no hang)", function () {
    var c = newClient();
    var a = tryCall(function () { return c.sendString("x"); });
    var b = tryCall(function () { return c.waitForData(500); });
    var d = tryCall(function () { return c.receiveAsString(); });
    return { pass: true, actual: "sendString: " + (a.threw ? a.error : short(a.value)) + " | waitForData: " + (b.threw ? b.error : b.value) + " | receiveAsString: " + (d.threw ? d.error : short(d.value)) };
});

// ---------------- 2. Login dialogue ----------------
var tc = newClient();
rec("T10", "connect / waitForData / receiveAsString", "connect to " + HOST + ":" + PORT + " and read the banner", "isConnected true; login prompt received", function () {
    var ret = tc.connect(HOST, PORT);
    var r = readUntil(tc, /login: ?$/, 15000);
    return { pass: tc.isConnected() && tc.isAvailable() && r.matched, actual: "return=" + short(ret) + " text=" + r.text };
});
rec("T11", "waitForData", "nothing pending, timeout 1000 ms", "false after about 1 s", function () {
    var t0 = new Date().getTime();
    var w = tc.waitForData(1000);
    var ms = new Date().getTime() - t0;
    return { pass: w === false && ms >= 900 && ms < 2500, actual: "return=" + w + " after " + ms + " ms" };
});
rec("T12", "receiveAsString", "nothing pending", "INFO: empty string or blocks until timeout", function () {
    var t0 = new Date().getTime();
    var r = tryCall(function () { return tc.receiveAsString(); });
    return { pass: null, actual: (r.threw ? r.error : "value=" + short(r.value)) + " after " + (new Date().getTime() - t0) + " ms" };
});
rec("T13", "sendString", "user name with CRLF", "Password prompt", function () {
    tc.sendString(USER + "\r\n");
    var r = readUntil(tc, /Password: ?$/, 10000);
    return { pass: r.matched, actual: r.text };
});
rec("T14", "sendString", "password with CRLF", "shell prompt", function () {
    tc.sendString(PASS + "\r\n");
    var r = readUntil(tc, /\$ $/, 15000);
    return { pass: r.matched, actual: "last 120 chars=" + r.text.substring(Math.max(0, r.text.length - 120)) };
});
rec("T15", "sendString + receiveAsString", "set a fixed prompt, run echo with shell arithmetic", "MARK42 in output", function () {
    tc.sendString("export PS1='" + PROMPT + "'\r\n");
    readUntil(tc, PROMPT_RE, 5000);
    var r = cmd(tc, "echo MARK$((6*7))");
    return { pass: r.matched && r.text.indexOf("MARK42") !== -1, actual: r.text };
});
rec("T16", "sendString", "line ending LF only", "INFO: does the command run without CR?", function () {
    drain(tc);
    tc.sendString("echo LFONLY\n");
    var r = readUntil(tc, PROMPT_RE, 5000);
    return { pass: null, actual: "matched=" + r.matched + " text=" + r.text };
});
rec("T17", "sendString", "line ending CR only", "INFO", function () {
    drain(tc);
    tc.sendString("echo CRONLY\r");
    var r = readUntil(tc, PROMPT_RE, 5000);
    return { pass: null, actual: "matched=" + r.matched + " text=" + r.text };
});
rec("T18", "sendString", "empty string and null", "no error; session still usable", function () {
    var a = tryCall(function () { return tc.sendString(""); });
    var b = tryCall(function () { return tc.sendString(null); });
    tc.sendString("\r\n");
    var r = cmd(tc, "echo STILLOK");
    return { pass: !a.threw && r.text.indexOf("STILLOK") !== -1, actual: "'' -> " + (a.threw ? a.error : "ok") + " | null -> " + (b.threw ? b.error : "ok") + " | follow-up=" + r.matched };
});
rec("T19", "receiveAsString", "large output: seq 1 20000", "all 20000 lines received", function () {
    var r = cmd(tc, "seq 1 20000", 30000);
    var m = r.text.match(/^\d+\r?$/mg) || [];
    var last = r.text.indexOf("\n20000") !== -1;
    return { pass: r.matched && last && m.length >= 20000, actual: "numberLines=" + m.length + " has20000=" + last + " chars=" + r.text.length };
});
rec("T20", "receiveAsString", "UTF-8 output (printf with octal bytes)", "INFO: decoded as UTF-8 or Latin-1", function () {
    var r = cmd(tc, "printf 'caf\\303\\251 \\342\\234\\223\\n'");
    return { pass: null, actual: "utf8=" + (r.text.indexOf("café ✓") !== -1) + " latin1=" + (r.text.indexOf("cafÃ©") !== -1) + " text=" + r.text };
});
rec("T21", "sendString", "UTF-8 input (non-ASCII characters typed)", "INFO: what arrives at the shell (od -c)", function () {
    var r = cmd(tc, "echo 'é' | od -An -tx1");
    return { pass: null, actual: r.text };
});
rec("T22", "sendBinary", "bytes for 'ls ftp' + CR LF", "listing contains hello.txt", function () {
    drain(tc);
    var bytes = [108, 115, 32, 102, 116, 112, 13, 10];
    var ret = tc.sendBinary(bytes);
    var r = readUntil(tc, PROMPT_RE, 10000);
    return { pass: r.text.indexOf("hello.txt") !== -1, actual: "return=" + short(ret) + " text=" + r.text };
});
rec("T23", "receiveAsBinary", "printf 'AB\\n' then read bytes", "array contains 65 and 66", function () {
    drain(tc);
    tc.sendString("printf 'AB\\n'; sleep 1\r\n");
    System.sleep(300);
    var all = [];
    var deadline = new Date().getTime() + 5000;
    while (new Date().getTime() < deadline) {
        if (tc.waitForData(300)) {
            var b = tc.receiveAsBinary();
            for (var i = 0; i < b.length; i++) { all.push(b[i]); }
            if (String.fromCharCode.apply(null, all).indexOf(PROMPT) !== -1) { break; }
        }
    }
    var s = all.join(",");
    var hasAB = (",".concat(s, ",")).indexOf(",65,66,") !== -1;
    return { pass: hasAB, actual: "bytes=" + all.length + " hasAB=" + hasAB + " first40=" + all.slice(0, 40).join(",") };
});
rec("T24", "receiveAsBinary", "byte values above 127 (printf '\\377\\200')", "INFO: signed (-1,-128) or unsigned (255,128), IAC 255 doubled or not", function () {
    drain(tc);
    tc.sendString("printf 'Q\\377\\200Z'; echo\r\n");
    var all = [];
    var deadline = new Date().getTime() + 5000;
    while (new Date().getTime() < deadline) {
        if (tc.waitForData(300)) {
            var b = tc.receiveAsBinary();
            for (var i = 0; i < b.length; i++) { all.push(b[i]); }
            if (String.fromCharCode.apply(null, all.map(function (x) { return x < 0 ? x + 256 : x; })).indexOf(PROMPT) !== -1) { break; }
        }
    }
    // the command echo contains 'Q\377'; the real output is the last 81 (Q) followed by a non-backslash byte
    var idx = -1;
    for (var j = 0; j < all.length - 1; j++) { if (all[j] === 81 && all[j + 1] !== 92) { idx = j; } }
    return { pass: null, actual: idx >= 0 ? "bytes after Q: " + all.slice(idx, idx + 6).join(",") + " (Z=90)" : "output not found; bytes=" + all.slice(0, 60).join(",") };
});
rec("T25", "sendBinary", "invalid values: 300, -1, 'a', null", "INFO: throws, truncates or ignores", function () {
    var out = [];
    var vals = [[300], [-1], ["a"], [null]];
    for (var i = 0; i < vals.length; i++) {
        var r = tryCall(function () { return tc.sendBinary(vals[i]); });
        out.push(short(vals[i]) + ":" + (r.threw ? "THROWS " + r.error : "ok"));
    }
    tc.sendString("\r\n");
    var follow = cmd(tc, "echo AFTERBIN");
    out.push("session usable=" + (follow.text.indexOf("AFTERBIN") !== -1));
    return { pass: null, actual: out.join(" | ") };
});
rec("T26", "sendBinary", "Ctrl-C (byte 3) interrupts 'sleep 30'", "prompt back within 5 s", function () {
    drain(tc);
    tc.sendString("sleep 30\r\n");
    System.sleep(1000);
    var t0 = new Date().getTime();
    tc.sendBinary([3]);
    var r = readUntil(tc, PROMPT_RE, 5000);
    return { pass: r.matched, actual: "prompt after " + (new Date().getTime() - t0) + " ms, matched=" + r.matched };
});
rec("T27", "sendBinary", "empty byte array", "no error", function () {
    var r = tryCall(function () { return tc.sendBinary([]); });
    return { pass: !r.threw, actual: r.threw ? r.error : "ok" };
});
rec("T28", "TelnetClient(terminal)", "terminal type reported to the server (VT100 session)", "TERM is vt100", function () {
    var r = cmd(tc, "echo TERM=$TERM");
    return { pass: /TERM=vt100/i.test(r.text), actual: r.text };
});
rec("T29", "receiveAsString", "ANSI escape sequences in output (printf ESC)", "INFO: escape bytes passed through", function () {
    var r = cmd(tc, "printf '\\033[1mBOLD\\033[0m\\n'");
    return { pass: null, actual: "hasEsc=" + (r.text.indexOf("\u001b[1m") !== -1) + " text=" + r.text };
});

// ---------------- 3. Remote close, disconnect, reuse ----------------
rec("T30", "isConnected / isAvailable", "after 'exit' (server closes the connection)", "INFO: isConnected after remote close", function () {
    tc.sendString("exit\r\n");
    System.sleep(1500);
    var w = tryCall(function () { return tc.waitForData(500); });
    var d = tryCall(function () { return tc.receiveAsString(); });
    var s = tryCall(function () { return tc.sendString("echo after\r\n"); });
    return { pass: null, actual: "isConnected=" + tc.isConnected() + " isAvailable=" + tc.isAvailable() + " waitForData=" + (w.threw ? w.error : w.value) + " receive=" + (d.threw ? d.error : short(d.value)) + " send=" + (s.threw ? s.error : "ok") };
});
rec("T31", "disconnect", "disconnect, then disconnect again", "isConnected false; no error the second time", function () {
    var a = tryCall(function () { return tc.disconnect(); });
    var b = tryCall(function () { return tc.disconnect(); });
    return { pass: tc.isConnected() === false && !b.threw, actual: "first: " + (a.threw ? a.error : "ok") + " second: " + (b.threw ? b.error : "ok") + " isConnected=" + tc.isConnected() };
});
rec("T32", "sendString / receiveAsString", "after disconnect", "throws", function () {
    var a = tryCall(function () { return tc.sendString("x\r\n"); });
    var b = tryCall(function () { return tc.receiveAsString(); });
    return { pass: a.threw, actual: "send: " + (a.threw ? a.error : "ok") + " | receive: " + (b.threw ? b.error : short(b.value)) };
});
rec("T33", "connect", "reconnect the same object after disconnect", "login prompt again", function () {
    var r = tryCall(function () { tc.connect(HOST, PORT); return readUntil(tc, /login: ?$/, 15000); });
    close(tc);
    return { pass: !r.threw && r.value.matched, actual: r.threw ? r.error : "matched=" + r.value.matched };
});
rec("T34", "TelnetClient(terminal)", "xterm session reports TERM=xterm", "TERM is xterm", function () {
    var c = shell("xterm");
    var r = cmd(c, "echo TERM=$TERM");
    close(c);
    return { pass: /TERM=xterm/.test(r.text), actual: r.text };
});
rec("T35", "TelnetClient(terminal)", "empty terminal name session", "INFO: TERM value", function () {
    var r = tryCall(function () { var c = shell(""); var x = cmd(c, "echo TERM=$TERM"); close(c); return x.text; });
    return { pass: null, actual: r.threw ? r.error : r.value };
});
rec("T36", "connect + receiveAsString (raw TCP)", "non-telnet service: FTP port " + FTP_PORT, "FTP banner '220' received as plain text", function () {
    var c = newClient();
    c.connect(HOST, FTP_PORT);
    var r = readUntil(c, /220 .*\r?\n/, 5000);
    c.sendString("QUIT\r\n");
    var q = readUntil(c, /221/, 5000);
    close(c);
    return { pass: r.matched && q.matched, actual: "banner=" + r.text + " quit=" + q.text };
});
rec("T37", "connect (two sessions)", "two telnet sessions at the same time", "both get a login prompt", function () {
    var a = newClient(); var b = newClient();
    a.connect(HOST, PORT); b.connect(HOST, PORT);
    var ra = readUntil(a, /login: ?$/, 15000); var rb = readUntil(b, /login: ?$/, 15000);
    close(a); close(b);
    return { pass: ra.matched && rb.matched, actual: "a=" + ra.matched + " b=" + rb.matched };
});

// ---------------- 4. SSL ----------------
rec("T40", "enableSSL", "enableSSL(true) to Telnet over TLS " + PORT_TLS + " (self-signed lab certificate)", "INFO: depends on the Orchestrator trust store", function () {
    var c = newClient();
    c.timeout = 10000;
    c.enableSSL(true);
    var r = tryCall(function () { c.connect(HOST, PORT_TLS); return readUntil(c, /login: ?$/, 10000); });
    close(c);
    return { pass: null, actual: r.threw ? r.error : "login prompt=" + r.value.matched + " text=" + short(r.value.text) };
});
rec("T41", "enableSSL", "enableSSL(true) to the plain port " + PORT, "fails", function () {
    var c = newClient();
    c.timeout = 5000;
    c.enableSSL(true);
    var r = tryCall(function () { c.connect(HOST, PORT); return readUntil(c, /login: ?$/, 5000).matched; });
    close(c);
    return { pass: r.threw || r.value === false, actual: r.threw ? r.error : "login prompt=" + r.value };
});
rec("T42", "connect", "plain client to the TLS port " + PORT_TLS, "no login prompt (TLS bytes or nothing)", function () {
    var c = newClient();
    c.timeout = 5000;
    var r = tryCall(function () { c.connect(HOST, PORT_TLS); return readUntil(c, /login: ?$/, 4000); });
    close(c);
    return { pass: r.threw || !r.value.matched, actual: r.threw ? r.error : "matched=" + r.value.matched + " text=" + short(r.value.text) };
});

// ---------------- 5. Timeout ----------------
rec("T50", "timeout", "timeout 1000 ms, then waitForData(5000) with nothing pending", "INFO: which one wins", function () {
    var c = newClient();
    c.connect(HOST, PORT);
    readUntil(c, /login: ?$/, 15000);
    c.timeout = 1000;
    var t0 = new Date().getTime();
    var r = tryCall(function () { return c.waitForData(5000); });
    var ms = new Date().getTime() - t0;
    close(c);
    return { pass: null, actual: (r.threw ? r.error : "return=" + r.value) + " after " + ms + " ms" };
});

// ---------------- 6. Failed login (last) ----------------
rec("T60", "sendString", "wrong password", "'Login incorrect' and a new login prompt", function () {
    var c = newClient();
    c.connect(HOST, PORT);
    readUntil(c, /login: ?$/, 15000);
    c.sendString(USER + "\r\n");
    readUntil(c, /Password: ?$/, 10000);
    c.sendString("wrong-password\r\n");
    var r = readUntil(c, /login: ?$/, 20000);
    close(c);
    return { pass: r.text.indexOf("Login incorrect") !== -1, actual: r.text };
});

var pass = 0, fail = 0, info = 0;
for (var k = 0; k < R.length; k++) { if (R[k].status === "PASS") { pass++; } else if (R[k].status === "FAIL") { fail++; } else { info++; } }
System.log(TAG + "run " + RUN + ": " + R.length + " cases, " + pass + " pass, " + fail + " fail, " + info + " info");
return JSON.stringify({ "class": "TelnetClient", run: RUN, server: HOST, summary: { total: R.length, pass: pass, fail: fail, info: info }, results: R });