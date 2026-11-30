// [LAB][testPop3Client] End-to-end test of the Net plug-in POP3Client and POP3Message classes against lab-nettest01.
// Reads host, ports and accounts from config element LAB/NetTest/LAB_NetTestServer.
// Deletion tests only touch a copy of message 1 that the test adds to INBOX through IMAP, so the seeded mail stays.
// Failed-login cases run last: Dovecot slows every later login from the same IP after failures.
// Returns a JSON report: { class, run, summary, results: [ {id, method, case, expected, actual, status, ms} ] }
var TAG = "[LAB][testPop3Client] ";
var RUN = "t" + new Date().getTime();
var R = [];

function short(v) {
    var s;
    if (v === null) { s = "null"; }
    else if (v === undefined) { s = "undefined"; }
    else if (v instanceof Array) { s = "[" + v.join(" | ") + "]"; }
    else { s = String(v); }
    s = s.replace(/\r/g, "\\r").replace(/\n/g, "\\n");
    return s.length > 300 ? s.substring(0, 300) + "...(" + s.length + " chars)" : s;
}
// input debug (boolean): log the start of every case, to find a case that hangs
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
function newClient() {
    var c = new POP3Client();
    c.connectTimeout = 8000;
    c.timeout = 30000;
    return c;
}
function session() {
    var c = newClient();
    c.connect(HOST, PORT);
    if (!c.login(USER, PASS)) { throw TAG + "POP3 login failed"; }
    return c;
}
function quit(c) { tryCall(function () { c.logout(); return c.disconnect(); }); }
function count() { var c = session(); var l = c.listMessages(); var n = l ? l.length : null; quit(c); return n; }
// the disposable duplicate is the last message and a copy of message 1; refuse to delete anything else
function dup(list) {
    var m = list[list.length - 1];
    if (list.length !== 6 || m.subject !== "Net test 1 - plain") { throw TAG + "duplicate not found as message 6 - not deleting anything"; }
    return m;
}
function subjects(list) { var s = []; for (var i = 0; i < list.length; i++) { s.push(list[i].id + ":" + list[i].subject); } return s; }
// IMAP helper: copy INBOX message 1 to the end of INBOX (a disposable duplicate for deletion tests)
function addDuplicate() {
    var im = new IMAPClient();
    im.connectTimeout = 8000; im.timeout = 30000;
    im.connect(HOST, IMAP_PORT); im.login(USER, PASS); im.select("INBOX");
    var ok = im.copy("1", "INBOX");
    im.logout(); im.disconnect();
    return ok;
}

var HOST = cfgValue("host");
var PORT = cfgValue("pop3Port");
var PORT_SSL = cfgValue("pop3sPort");
var IMAP_PORT = cfgValue("imapPort");
var USER = cfgValue("testUsername");
var PASS = cfgValue("testPassword");
var UTF8_TEXT = "café ✓ 测试";

// ---------------- 1. Before connect ----------------
rec("P01", "POP3Client()", "new client before connect", "isConnected false; state and output readable", function () {
    var c = new POP3Client();
    var st = tryCall(function () { return c.state; });
    var out = tryCall(function () { return c.output; });
    return { pass: c.isConnected() === false && c.isAvailable() === false, actual: "isConnected=" + c.isConnected() + " isAvailable=" + c.isAvailable() + " state=" + (st.threw ? "THROWS " + st.error : st.value) + " output=" + (out.threw ? "THROWS" : short(out.value)) };
});
rec("P02", "connectTimeout/timeout", "set then read back before connect", "values read back as set", function () {
    var c = new POP3Client();
    c.connectTimeout = 4321; c.timeout = 9876;
    return { pass: c.connectTimeout == 4321 && c.timeout == 9876, actual: "connectTimeout=" + c.connectTimeout + " timeout=" + c.timeout };
});
rec("P02b", "tcpNoDelay/soLinger", "before connect, then after connect", "values read back after connect", function () {
    var c = newClient();
    var pre = tryCall(function () { c.tcpNoDelay = true; c.soLinger = 7; return "ok"; });
    c.connect(HOST, PORT);
    c.tcpNoDelay = true; c.soLinger = 7;
    var ok = c.tcpNoDelay == true && c.soLinger == 7;
    var a = "before connect: " + (pre.threw ? pre.error : pre.value) + " | after connect tcpNoDelay=" + c.tcpNoDelay + " soLinger=" + c.soLinger;
    c.disconnect();
    return { pass: ok, actual: a };
});
rec("P03", "connect", "closed port 1110", "throws connection refused", function () {
    var r = tryCall(function () { return newClient().connect(HOST, 1110); });
    return { pass: r.threw, actual: r.threw ? r.error : "no error" };
});
rec("P04", "connect", "unresolvable host", "throws", function () {
    var r = tryCall(function () { return newClient().connect("no-such-host.invalid", 110); });
    return { pass: r.threw, actual: r.threw ? r.error : "no error" };
});
rec("P05", "connect / connectTimeout", "non-routable address, connectTimeout 3000 ms", "throws after about 3 s", function () {
    var c = new POP3Client();
    c.connectTimeout = 3000;
    var t0 = new Date().getTime();
    var r = tryCall(function () { return c.connect("10.255.255.1", 110); });
    var ms = new Date().getTime() - t0;
    return { pass: r.threw && ms >= 2500 && ms < 6000, actual: (r.threw ? r.error : "no error") + " after " + ms + " ms" };
});
rec("P06", "login / listMessages / noop", "call before connect", "throw, false or null", function () {
    var c = newClient();
    var a = tryCall(function () { return c.login(USER, PASS); });
    var b = tryCall(function () { return c.listMessages(); });
    var n = tryCall(function () { return c.noop(); });
    return { pass: (a.threw || a.value === false) && (b.threw || b.value === null), actual: "login: " + (a.threw ? a.error : a.value) + " | listMessages: " + (b.threw ? b.error : short(b.value)) + " | noop: " + (n.threw ? n.error : short(n.value)) };
});

// ---------------- 2. Connect and authenticate ----------------
var pop = newClient();
var banner = "";
rec("P10", "connect / output / state", "connect to " + HOST + ":" + PORT, "+OK greeting with an APOP timestamp; state = authorization", function () {
    var ret = pop.connect(HOST, PORT);
    banner = String(pop.output);
    return { pass: pop.isConnected() && banner.indexOf("+OK") === 0, actual: "return=" + short(ret) + " output=" + banner + " state=" + pop.state + " isAvailable=" + pop.isAvailable() };
});
rec("P11", "listMessages", "before login", "null (or throws)", function () {
    var r = tryCall(function () { return pop.listMessages(); });
    return { pass: r.threw || r.value === null, actual: r.threw ? r.error : short(r.value) };
});
rec("P12", "noop", "NOOP before login", "INFO: POP3 allows NOOP only in transaction state", function () {
    var r = tryCall(function () { return pop.noop(); });
    return { pass: null, actual: (r.threw ? r.error : "return=" + short(r.value)) + " output=" + pop.output };
});
rec("P14", "login", "correct password", "true; state = transaction", function () {
    var ok = pop.login(USER, PASS);
    return { pass: ok === true, actual: "return=" + ok + " output=" + pop.output + " state=" + pop.state };
});
rec("P15", "login", "login again in transaction state", "false", function () {
    var r = tryCall(function () { return pop.login(USER, PASS); });
    return { pass: !r.threw && r.value === false, actual: (r.threw ? r.error : "return=" + r.value) + " output=" + pop.output };
});
rec("P16", "noop", "NOOP in transaction state", "no error", function () {
    var r = tryCall(function () { return pop.noop(); });
    return { pass: !r.threw, actual: (r.threw ? r.error : "return=" + short(r.value)) + " output=" + pop.output };
});

// ---------------- 3. listMessages and POP3Message ----------------
var msgs = null;
rec("P20", "listMessages", "seeded INBOX", "5 POP3Message objects, ids 1..5", function () {
    msgs = pop.listMessages();
    var ids = [];
    for (var i = 0; i < msgs.length; i++) { ids.push(msgs[i].id); }
    return { pass: msgs.length === 5 && ids.join(",") === "1,2,3,4,5", actual: "length=" + msgs.length + " ids=" + ids.join(",") };
});
function byId(n) { for (var i = 0; i < msgs.length; i++) { if (msgs[i].id == n) { return msgs[i]; } } return null; }
rec("P21", "POP3Message.from/to/subject", "plain message 1", "Alice Lab <alice@vmw.lab>, nettest@vmw.lab, 'Net test 1 - plain'", function () {
    var m = byId(1);
    return { pass: String(m.from).indexOf("alice@vmw.lab") !== -1 && String(m.to).indexOf(USER + "@vmw.lab") !== -1 && m.subject === "Net test 1 - plain", actual: "from=" + m.from + " to=" + m.to + " subject=" + m.subject };
});
rec("P22", "POP3Message.body", "message 1 body: lone '.' line and '..' line", "dot-unstuffed: '.' and '..double dot' kept as sent", function () {
    var b = String(byId(1).body);
    var lone = /(^|\n)\.\r?\n/.test(b);
    var dbl = b.indexOf("..double dot") !== -1;
    return { pass: lone && dbl && b.indexOf("From the start of a line") !== -1, actual: "loneDot=" + lone + " doubleDot=" + dbl + " body=" + b };
});
rec("P23", "POP3Message.subject / getHeader", "message 2 has no Subject header", "subject null or empty; getHeader('Subject') null", function () {
    var m = byId(2);
    var h = m.getHeader("Subject");
    return { pass: (m.subject === null || m.subject === "" || m.subject === undefined) && (h === null || h === undefined || h === ""), actual: "subject=" + short(m.subject) + " getHeader=" + short(h) };
});
rec("P24", "POP3Message.subject / from", "message 3 RFC 2047 encoded-word subject and sender", "INFO: decoded to 'Prüfung ✓ 测试' or left encoded", function () {
    var m = byId(3);
    return { pass: null, actual: "subject=" + m.subject + " | from=" + m.from + " | decoded=" + (String(m.subject).indexOf("Prüfung") !== -1) };
});
rec("P25", "POP3Message.body", "message 3 UTF-8 8bit body", "decoded as UTF-8", function () {
    var b = String(byId(3).body);
    return { pass: b.indexOf(UTF8_TEXT) !== -1, actual: b + " | Latin-1 mojibake=" + (b.indexOf("Ã©") !== -1) };
});
rec("P26", "POP3Message.getHeader", "custom header X-Custom-Header on message 4", "custom-value-42", function () {
    var h = byId(4).getHeader("X-Custom-Header");
    return { pass: String(h).indexOf("custom-value-42") !== -1, actual: short(h) };
});
rec("P27", "POP3Message.getHeader", "lower-case header name 'x-custom-header'", "same value (header names are case-insensitive)", function () {
    var h = byId(4).getHeader("x-custom-header");
    return { pass: String(h).indexOf("custom-value-42") !== -1, actual: short(h) };
});
rec("P28", "POP3Message.to / getHeader", "message 4 with two To recipients and a Cc", "both recipients in to; Cc readable", function () {
    var m = byId(4);
    var cc = m.getHeader("Cc");
    return { pass: String(m.to).indexOf("second@vmw.lab") !== -1 && String(cc).indexOf("cc@vmw.lab") !== -1, actual: "to=" + m.to + " cc=" + cc };
});
rec("P29", "POP3Message.body", "multipart message 4", "INFO: raw MIME (boundaries + base64 part) or text part only", function () {
    var b = String(byId(4).body);
    return { pass: null, actual: "hasBoundary=" + (b.indexOf("--BOUNDARY42") !== -1) + " hasBase64Part=" + (b.indexOf("YXR0YWNobWVudCBwYXlsb2FkCg==") !== -1) + " startsWithHeaders=" + (b.indexOf("From:") === 0 || b.indexOf("Return-Path") === 0) + " length=" + b.length };
});
rec("P30", "POP3Message.body", "2 MB message 5", "full body (about 2,050,000 chars)", function () {
    var t0 = new Date().getTime();
    var b = byId(5).body;
    var ms = new Date().getTime() - t0;
    return { pass: b !== null && String(b).length > 2000000, actual: "length=" + (b ? String(b).length : "null") + " read in " + ms + " ms" };
});
rec("P31", "POP3Message.getHeader", "Date, Message-ID, missing header, empty and null name", "Date/Message-ID values; missing header null", function () {
    var m = byId(1);
    var d = m.getHeader("Date"), id = m.getHeader("Message-ID"), miss = m.getHeader("X-Not-There");
    var e = tryCall(function () { return m.getHeader(""); });
    var n = tryCall(function () { return m.getHeader(null); });
    return { pass: d !== null && String(id).indexOf("m1@nettest") !== -1 && (miss === null || miss === undefined), actual: "Date=" + d + " Message-ID=" + id + " missing=" + short(miss) + " ''=" + (e.threw ? e.error : short(e.value)) + " null=" + (n.threw ? n.error : short(n.value)) };
});
rec("P32", "POP3Message attributes", "read the same message twice (cached or fetched again?)", "INFO: timing of first vs second body read of message 5", function () {
    var m = byId(5);
    var t0 = new Date().getTime(); var a = String(m.body).length; var t1 = new Date().getTime(); var b = String(m.body).length; var t2 = new Date().getTime();
    return { pass: null, actual: "first=" + (t1 - t0) + " ms second=" + (t2 - t1) + " ms lengths " + a + "/" + b };
});
rec("P33", "listMessages", "call listMessages a second time", "same count and ids", function () {
    var l2 = pop.listMessages();
    return { pass: l2.length === msgs.length && l2[0].id == msgs[0].id, actual: "first=" + msgs.length + " second=" + l2.length + " subjects=" + subjects(l2).join(", ") };
});

// ---------------- 4. Delete / reset (on a disposable duplicate) ----------------
quit(pop);
rec("P40", "IMAP copy (setup)", "add a duplicate of message 1 to INBOX for the deletion tests", "INBOX now has 6 messages", function () {
    var ok = addDuplicate();
    var n = count();
    return { pass: ok && n === 6, actual: "imap copy=" + ok + " pop3 count=" + n };
});
rec("P41", "deleteFromServer + reset", "mark message 6 deleted, list, reset, list, logout", "listed 5 after delete, 6 after reset; nothing removed at logout", function () {
    var c = session();
    var l = c.listMessages();
    var d = tryCall(function () { return dup(l).deleteFromServer(); });
    var afterDel = c.listMessages();
    var r = c.reset();
    var afterReset = c.listMessages();
    quit(c);
    var n = count();
    return { pass: !d.threw && afterDel.length === 5 && afterReset.length === 6 && n === 6, actual: "delete: " + (d.threw ? d.error : "ok") + " listed after delete=" + (afterDel ? afterDel.length : "null") + " reset=" + short(r) + " after reset=" + (afterReset ? afterReset.length : "null") + " count after logout=" + n };
});
rec("P42", "deleteFromServer", "delete message 6 twice in one session", "INFO: second call throws or is ignored", function () {
    var c = session();
    var l = c.listMessages();
    var m = dup(l);
    m.deleteFromServer();
    var r = tryCall(function () { return m.deleteFromServer(); });
    var out = c.output;
    var b = tryCall(function () { return m.body; });
    c.reset();
    quit(c);
    return { pass: null, actual: "second delete: " + (r.threw ? r.error : "no error, output=" + out) + " | body after delete: " + (b.threw ? b.error : short(b.value)) };
});
rec("P43", "deleteFromServer + logout", "delete message 6, logout, reconnect", "INBOX back to the 5 seeded messages", function () {
    var c = session();
    var l = c.listMessages();
    var subj = dup(l).subject;
    dup(l).deleteFromServer();
    c.logout(); c.disconnect();
    var c2 = session();
    var l2 = c2.listMessages();
    var s = subjects(l2).join(", ");
    quit(c2);
    return { pass: l2.length === 5 && s.indexOf("5:Net test 5 - large 2MB") !== -1, actual: "deleted subject=" + subj + " now " + l2.length + ": " + s };
});
rec("P44", "deleteFromServer + disconnect without logout", "delete message 6, then disconnect without QUIT", "message kept (deletes only happen on logout)", function () {
    addDuplicate();
    var c = session();
    var l = c.listMessages();
    dup(l).deleteFromServer();
    c.disconnect();
    var n = count();
    var c3 = session(); var l3 = c3.listMessages(); if (l3.length === 6) { dup(l3).deleteFromServer(); } c3.logout(); c3.disconnect();
    return { pass: n === 6, actual: "count after disconnect without logout=" + n + " | final count=" + count() };
});

// ---------------- 5. APOP (loginWithSecret) ----------------
function apopStamp(text) { var m = /<[^>]+>/.exec(String(text)); return m ? m[0] : null; }
rec("P50", "loginWithSecret", "APOP with the timestamp parsed from the greeting", "true", function () {
    var c = newClient();
    c.connect(HOST, PORT);
    var stamp = apopStamp(c.output);
    var ok = tryCall(function () { return c.loginWithSecret(USER, stamp, PASS); });
    var n = (!ok.threw && ok.value) ? c.listMessages().length : null;
    quit(c);
    return { pass: !ok.threw && ok.value === true && n === 5, actual: "timestamp=" + stamp + " return=" + (ok.threw ? ok.error : ok.value) + " messages=" + n };
});

// ---------------- 6. Concurrency ----------------
rec("P60", "login (two POP3 sessions)", "second POP3 login while the first session is open", "INFO: Dovecot lets both in or reports [IN-USE]", function () {
    var a = session();
    var b = newClient();
    b.connect(HOST, PORT);
    var ok = b.login(USER, PASS);
    var out = b.output;
    quit(b); quit(a);
    return { pass: null, actual: "second login=" + ok + " output=" + out };
});
rec("P61", "listMessages (POP3 + IMAP)", "POP3 listing while an IMAP client has INBOX selected", "5 messages", function () {
    var im = new IMAPClient(); im.connectTimeout = 8000; im.timeout = 30000;
    im.connect(HOST, IMAP_PORT); im.login(USER, PASS); im.select("INBOX");
    var c = session(); var n = c.listMessages().length; quit(c);
    im.logout(); im.disconnect();
    return { pass: n === 5, actual: "pop3 messages=" + n };
});

// ---------------- 7. Logout / disconnect ----------------
rec("P70", "logout", "LOGOUT (QUIT)", "+OK; state = update or disconnected", function () {
    var c = session();
    var r = c.logout();
    var a = "return=" + short(r) + " output=" + c.output + " state=" + c.state + " isConnected=" + c.isConnected();
    var l = tryCall(function () { return c.listMessages(); });
    a += " | listMessages after logout: " + (l.threw ? l.error : short(l.value));
    tryCall(function () { return c.disconnect(); });
    return { pass: String(a).indexOf("+OK") !== -1, actual: a };
});
rec("P71", "disconnect", "disconnect twice, then reconnect the same object", "no error; second session works", function () {
    var c = session();
    c.disconnect();
    var b = tryCall(function () { return c.disconnect(); });
    var st = c.state;
    c.connect(HOST, PORT);
    var ok = c.login(USER, PASS);
    var n = c.listMessages().length;
    quit(c);
    return { pass: !b.threw && ok && n === 5, actual: "second disconnect: " + (b.threw ? b.error : "ok") + " state after disconnect=" + st + " relogin=" + ok + " messages=" + n };
});
rec("P72", "logout", "logout without login", "INFO", function () {
    var c = newClient();
    c.connect(HOST, PORT);
    var r = tryCall(function () { return c.logout(); });
    var out = c.output;
    tryCall(function () { return c.disconnect(); });
    return { pass: null, actual: (r.threw ? r.error : "return=" + short(r.value)) + " output=" + out };
});

// ---------------- 8. SSL ----------------
rec("P80", "enableSSL", "enableSSL(true) to POP3S " + PORT_SSL + " (self-signed lab certificate)", "INFO: depends on the Orchestrator trust store", function () {
    var c = newClient();
    c.enableSSL(true);
    var r = tryCall(function () { c.connect(HOST, PORT_SSL); return c.login(USER, PASS); });
    var a = "connect/login: " + (r.threw ? r.error : r.value);
    if (!r.threw && r.value) { a += " messages=" + c.listMessages().length; }
    quit(c);
    return { pass: null, actual: a };
});
rec("P81", "enableSSL", "enableSSL(true) to the plain port " + PORT, "fails", function () {
    var c = newClient();
    c.connectTimeout = 5000; c.timeout = 5000;
    c.enableSSL(true);
    var r = tryCall(function () { c.connect(HOST, PORT); return c.login(USER, PASS); });
    tryCall(function () { return c.disconnect(); });
    return { pass: r.threw || r.value === false, actual: r.threw ? r.error : "login=" + r.value };
});
rec("P82", "connect", "plain client to POP3S port " + PORT_SSL, "fails within timeout", function () {
    var c = newClient();
    c.connectTimeout = 5000; c.timeout = 5000;
    var t0 = new Date().getTime();
    var r = tryCall(function () { c.connect(HOST, PORT_SSL); return c.login(USER, PASS); });
    var ms = new Date().getTime() - t0;
    tryCall(function () { return c.disconnect(); });
    return { pass: r.threw || r.value === false, actual: (r.threw ? r.error : "login=" + r.value) + " after " + ms + " ms" };
});
rec("P83", "enableSSL", "enableSSL(true) after connect", "INFO", function () {
    var c = newClient();
    c.connect(HOST, PORT);
    var r = tryCall(function () { return c.enableSSL(true); });
    var l = tryCall(function () { return c.login(USER, PASS); });
    quit(c);
    return { pass: null, actual: "enableSSL: " + (r.threw ? r.error : "ok") + " login after: " + (l.threw ? l.error : l.value) };
});

// ---------------- 9. Timeout ----------------
rec("P90", "timeout", "timeout 1 ms then read the 2 MB body", "INFO", function () {
    var c = session();
    var l = c.listMessages();
    c.timeout = 1;
    var r = tryCall(function () { return String(l[4].body).length; });
    quit(c);
    return { pass: null, actual: r.threw ? r.error : "length=" + r.value };
});

// ---------------- 10. Failed authentication (last: the server slows every later login from this IP after failures) ----------------
rec("P13", "login", "wrong password, then the right one on the same connection", "false, then true", function () {
    var c = newClient();
    c.connect(HOST, PORT);
    var ok = c.login(USER, "wrong-password");
    var a = "return=" + ok + " output=" + c.output + " state=" + c.state;
    var t0 = new Date().getTime();
    var ok2 = c.login(USER, PASS);
    a += " | correct login on the same connection afterwards=" + ok2 + " (" + (new Date().getTime() - t0) + " ms, server auth-failure delay)";
    quit(c);
    return { pass: ok === false && ok2 === true, actual: a };
});
rec("P51", "loginWithSecret", "APOP with a wrong secret", "false", function () {
    var c = newClient();
    c.connect(HOST, PORT);
    var stamp = apopStamp(c.output);
    var ok = tryCall(function () { return c.loginWithSecret(USER, stamp, "wrong-secret"); });
    var out = c.output;
    quit(c);
    return { pass: !ok.threw && ok.value === false, actual: "return=" + (ok.threw ? ok.error : ok.value) + " output=" + out };
});
rec("P52", "loginWithSecret", "APOP with a made-up timestamp", "false", function () {
    var c = newClient();
    c.connect(HOST, PORT);
    var ok = tryCall(function () { return c.loginWithSecret(USER, "<1.2@fake>", PASS); });
    quit(c);
    return { pass: !ok.threw && ok.value === false, actual: "return=" + (ok.threw ? ok.error : ok.value) };
});
rec("P53", "loginWithSecret", "empty and null timestamp", "INFO", function () {
    var c = newClient();
    c.connect(HOST, PORT);
    var a = tryCall(function () { return c.loginWithSecret(USER, "", PASS); });
    var b = tryCall(function () { return c.loginWithSecret(USER, null, PASS); });
    quit(c);
    return { pass: null, actual: "'' -> " + (a.threw ? a.error : a.value) + " | null -> " + (b.threw ? b.error : b.value) };
});

var finalCount = tryCall(function () { return count(); });
var pass = 0, fail = 0, info = 0;
for (var k = 0; k < R.length; k++) { if (R[k].status === "PASS") { pass++; } else if (R[k].status === "FAIL") { fail++; } else { info++; } }
System.log(TAG + "run " + RUN + ": " + R.length + " cases, " + pass + " pass, " + fail + " fail, " + info + " info; INBOX messages at end=" + (finalCount.threw ? finalCount.error : finalCount.value));
return JSON.stringify({ "class": "POP3Client + POP3Message", run: RUN, server: HOST, summary: { total: R.length, pass: pass, fail: fail, info: info, inboxMessagesAtEnd: finalCount.threw ? finalCount.error : finalCount.value }, results: R });