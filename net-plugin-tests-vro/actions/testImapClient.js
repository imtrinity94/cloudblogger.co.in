// [LAB][testImapClient] End-to-end test of the Net plug-in IMAPClient class against lab-nettest01.
// Reads host, ports and accounts from config element LAB/NetTest/LAB_NetTestServer.
// Leaves INBOX as seeded: flags restored, test mailboxes deleted.
// Returns a JSON report: { class, run, summary, results: [ {id, method, case, expected, actual, status, ms} ] }
var TAG = "[LAB][testImapClient] ";
var RUN = "t" + new Date().getTime();
var R = [];

function short(v) {
    var s;
    if (v === null) { s = "null"; }
    else if (v === undefined) { s = "undefined"; }
    else if (v instanceof Array) { s = "[" + v.join(" | ") + "]"; }
    else { s = String(v); }
    s = s.replace(/\r/g, "").replace(/\n/g, "\\n");
    return s.length > 300 ? s.substring(0, 300) + "...(" + s.length + " chars)" : s;
}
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
    var c = new IMAPClient();
    c.connectTimeout = 8000;
    c.timeout = 30000;
    return c;
}
function rep(c) { return String(c.getReply()); }
function has(c, text) { return rep(c).indexOf(text) !== -1; }
// value of "(... KEY n ...)" in a STATUS reply
function statusNum(c, mailbox, key) {
    if (!c.status(mailbox, [key])) { return null; }
    var m = new RegExp(key + " (\\d+)").exec(rep(c));
    return m ? parseInt(m[1], 10) : null;
}

var HOST = cfgValue("host");
var PORT = cfgValue("imapPort");
var PORT_SSL = cfgValue("imapsPort");
var USER = cfgValue("testUsername");
var PASS = cfgValue("testPassword");
var PFX = "NT-" + RUN;

// ---------------- 1. Before connect ----------------
rec("I01", "IMAPClient()", "new client before connect", "isConnected false, isAvailable false", function () {
    var c = new IMAPClient();
    var g = tryCall(function () { return c.getReply(); });
    var gl = tryCall(function () { return c.getReplyLines(); });
    return { pass: c.isConnected() === false && c.isAvailable() === false, actual: "isConnected=" + c.isConnected() + " isAvailable=" + c.isAvailable() + " getReply=" + (g.threw ? "THROWS " + g.error : short(g.value)) + " getReplyLines=" + (gl.threw ? "THROWS" : short(gl.value)) };
});
rec("I02", "connectTimeout/timeout", "set then read back before connect", "values read back as set", function () {
    var c = new IMAPClient();
    c.connectTimeout = 4321; c.timeout = 9876;
    return { pass: c.connectTimeout == 4321 && c.timeout == 9876, actual: "connectTimeout=" + c.connectTimeout + " timeout=" + c.timeout };
});
rec("I02b", "tcpNoDelay/soLinger", "set before connect, then after connect", "INFO before; values read back after connect", function () {
    var c = newClient();
    var pre = tryCall(function () { c.tcpNoDelay = true; c.soLinger = 7; return "ok"; });
    c.connect(HOST, PORT);
    c.tcpNoDelay = true; c.soLinger = 7;
    var ok = c.tcpNoDelay == true && c.soLinger == 7;
    var a = "before connect: " + (pre.threw ? pre.error : pre.value) + " | after connect tcpNoDelay=" + c.tcpNoDelay + " soLinger=" + c.soLinger;
    c.logout(); c.disconnect();
    return { pass: ok, actual: a };
});
rec("I03", "connect", "closed port 1143", "throws connection refused", function () {
    var c = newClient();
    var r = tryCall(function () { return c.connect(HOST, 1143); });
    return { pass: r.threw, actual: r.threw ? r.error : "no error" };
});
rec("I04", "connect", "unresolvable host", "throws", function () {
    var r = tryCall(function () { return newClient().connect("no-such-host.invalid", 143); });
    return { pass: r.threw, actual: r.threw ? r.error : "no error" };
});
rec("I05", "connect / connectTimeout", "non-routable address, connectTimeout 3000 ms", "throws after about 3 s", function () {
    var c = new IMAPClient();
    c.connectTimeout = 3000;
    var t0 = new Date().getTime();
    var r = tryCall(function () { return c.connect("10.255.255.1", 143); });
    var ms = new Date().getTime() - t0;
    return { pass: r.threw && ms >= 2500 && ms < 6000, actual: (r.threw ? r.error : "no error") + " after " + ms + " ms" };
});
rec("I06", "login / select / noop", "call before connect", "throws or returns false", function () {
    var c = newClient();
    var a = tryCall(function () { return c.login(USER, PASS); });
    var b = tryCall(function () { return c.select("INBOX"); });
    var n = tryCall(function () { return c.noop(); });
    var ok = (a.threw || a.value === false) && (b.threw || b.value === false) && (n.threw || n.value === false);
    return { pass: ok, actual: "login: " + (a.threw ? a.error : a.value) + " | select: " + (b.threw ? b.error : b.value) + " | noop: " + (n.threw ? n.error : n.value) };
});

// ---------------- 2. Connect, capability, authentication ----------------
var im = newClient();
rec("I10", "connect / getReply", "connect to " + HOST + ":" + PORT, "greeting '* OK', isConnected true", function () {
    var ret = im.connect(HOST, PORT);
    return { pass: im.isConnected() && has(im, "* OK"), actual: "return=" + short(ret) + " greeting=" + rep(im) + " isAvailable=" + im.isAvailable() };
});
rec("I11", "capability / getReplyLines", "CAPABILITY before login", "true; IMAP4rev1 listed; reply split into lines", function () {
    var ok = im.capability();
    var lines = im.getReplyLines();
    return { pass: ok && has(im, "IMAP4rev1") && lines.length >= 2, actual: "return=" + ok + " lines=" + lines.length + " reply=" + rep(im) };
});
rec("I12", "noop", "NOOP before login", "true", function () {
    var ok = im.noop();
    return { pass: ok === true, actual: "return=" + ok + " reply=" + rep(im) };
});
rec("I13", "select", "SELECT before login", "false (not authenticated)", function () {
    var ok = im.select("INBOX");
    return { pass: ok === false, actual: "return=" + ok + " reply=" + rep(im) };
});
rec("I14", "login", "wrong password", "false, NO reply", function () {
    var ok = im.login(USER, "wrong-password");
    return { pass: ok === false && has(im, "NO"), actual: "return=" + ok + " reply=" + rep(im) };
});
rec("I15", "login", "correct password after a failed attempt", "true", function () {
    var ok = im.login(USER, PASS);
    return { pass: ok === true, actual: "return=" + ok + " reply=" + rep(im) };
});
rec("I16", "login", "login again while authenticated", "false (wrong state)", function () {
    var ok = im.login(USER, PASS);
    return { pass: ok === false, actual: "return=" + ok + " reply=" + rep(im) };
});
rec("I17", "capability", "CAPABILITY after login", "true; reply differs from pre-login", function () {
    var ok = im.capability();
    return { pass: ok, actual: "return=" + ok + " reply=" + rep(im) };
});

// ---------------- 3. Mailbox listing and status ----------------
rec("I20", "list", "list('', '*')", "INBOX, Archive and Drafts listed", function () {
    var ok = im.list("", "*");
    var r = rep(im);
    return { pass: ok && r.indexOf("INBOX") !== -1 && r.indexOf("Archive") !== -1 && r.indexOf("Drafts") !== -1, actual: "return=" + ok + " reply=" + r };
});
rec("I21", "list", "list('', '%'), list('', 'Arch*'), list('', 'nomatch*')", "true for all; only matching names", function () {
    var a = im.list("", "%"); var ra = rep(im);
    var b = im.list("", "Arch*"); var rb = rep(im);
    var c = im.list("", "nomatch*"); var rc = rep(im);
    return { pass: a && b && c && rb.indexOf("Archive") !== -1 && rb.indexOf("Drafts") === -1 && rc.indexOf("* LIST") === -1, actual: "% -> " + short(ra) + " || Arch* -> " + short(rb) + " || nomatch* -> " + short(rc) };
});
rec("I22", "list", "null and empty arguments", "INFO", function () {
    var a = tryCall(function () { return im.list(null, null); });
    var ra = rep(im);
    var b = tryCall(function () { return im.list("", ""); });
    return { pass: null, actual: "null,null -> " + (a.threw ? a.error : a.value + " " + short(ra)) + " || '','' -> " + (b.threw ? b.error : b.value + " " + short(rep(im))) };
});
rec("I23", "lsub", "lsub('', '*')", "Archive and Drafts (subscriptions file)", function () {
    var ok = im.lsub("", "*");
    var r = rep(im);
    return { pass: ok && r.indexOf("Archive") !== -1 && r.indexOf("Drafts") !== -1, actual: "return=" + ok + " reply=" + r };
});
rec("I24", "status", "INBOX with MESSAGES UNSEEN UIDNEXT UIDVALIDITY RECENT", "true; MESSAGES 5", function () {
    var ok = im.status("INBOX", ["MESSAGES", "UNSEEN", "UIDNEXT", "UIDVALIDITY", "RECENT"]);
    var r = rep(im);
    return { pass: ok && r.indexOf("MESSAGES 5") !== -1, actual: "return=" + ok + " reply=" + r };
});
rec("I25", "status", "invalid status item BOGUS", "false (BAD)", function () {
    var ok = im.status("INBOX", ["BOGUS"]);
    return { pass: ok === false, actual: "return=" + ok + " reply=" + rep(im) };
});
rec("I26", "status", "non-existent mailbox", "false (NO)", function () {
    var ok = im.status("NoSuchBox", ["MESSAGES"]);
    return { pass: ok === false, actual: "return=" + ok + " reply=" + rep(im) };
});
rec("I27", "status", "empty item array", "INFO", function () {
    var r = tryCall(function () { return im.status("INBOX", []); });
    return { pass: null, actual: (r.threw ? r.error : "return=" + r.value) + " reply=" + rep(im) };
});
rec("I28", "status", "Archive folder count", "MESSAGES 1", function () {
    var n = statusNum(im, "Archive", "MESSAGES");
    return { pass: n === 1, actual: "MESSAGES=" + n };
});

// ---------------- 4. Select / examine ----------------
rec("I30", "examine", "EXAMINE INBOX", "true; READ-ONLY; 5 EXISTS", function () {
    var ok = im.examine("INBOX");
    var r = rep(im);
    return { pass: ok && r.indexOf("READ-ONLY") !== -1 && r.indexOf("5 EXISTS") !== -1, actual: "return=" + ok + " reply=" + r };
});
rec("I31", "store", "STORE while mailbox opened read-only by EXAMINE", "flags unchanged (server answers OK 'ignored' or NO)", function () {
    var ok = im.store("1", "+FLAGS", "(\\Flagged)");
    var r = rep(im);
    im.fetch("1", "(FLAGS)");
    return { pass: !has(im, "\\Flagged"), actual: "return=" + ok + " " + short(r) + " | flags now=" + short(rep(im)) };
});
rec("I32", "select", "SELECT INBOX", "true; READ-WRITE", function () {
    var ok = im.select("INBOX");
    var r = rep(im);
    return { pass: ok && r.indexOf("READ-WRITE") !== -1, actual: "return=" + ok + " reply=" + r };
});
rec("I33", "select", "lower-case 'inbox'", "true (INBOX is case-insensitive)", function () {
    var ok = im.select("inbox");
    return { pass: ok === true, actual: "return=" + ok + " reply=" + rep(im) };
});
rec("I34", "select", "non-existent mailbox", "false; previous selection is lost", function () {
    var ok = im.select("NoSuchBox");
    var r = rep(im);
    var f = im.fetch("1", "(FLAGS)");
    im.select("INBOX");
    return { pass: ok === false, actual: "select=" + ok + " " + short(r) + " | fetch afterwards=" + f };
});

// ---------------- 5. Fetch ----------------
rec("I40", "fetch", "fetch('1', '(FLAGS)')", "true; FETCH line", function () {
    var ok = im.fetch("1", "(FLAGS)");
    return { pass: ok && has(im, "FETCH"), actual: "return=" + ok + " reply=" + rep(im) };
});
rec("I41", "fetch", "fetch('1:*', '(FLAGS RFC822.SIZE)')", "5 FETCH lines", function () {
    var ok = im.fetch("1:*", "(FLAGS RFC822.SIZE)");
    var n = (rep(im).match(/\* \d+ FETCH/g) || []).length;
    return { pass: ok && n === 5, actual: "return=" + ok + " fetchLines=" + n + " reply=" + rep(im) };
});
rec("I42", "fetch", "header fields SUBJECT FROM of message 1", "contains 'Net test 1 - plain'", function () {
    var ok = im.fetch("1", "BODY.PEEK[HEADER.FIELDS (SUBJECT FROM)]");
    return { pass: ok && has(im, "Net test 1 - plain"), actual: "return=" + ok + " reply=" + rep(im) };
});
rec("I43", "fetch", "encoded-word subject of message 3", "raw =?UTF-8?B?...?= (not decoded)", function () {
    var ok = im.fetch("3", "BODY.PEEK[HEADER.FIELDS (SUBJECT)]");
    return { pass: ok && has(im, "=?UTF-8?B?"), actual: "return=" + ok + " reply=" + rep(im) };
});
rec("I44", "fetch", "body text of message 1 (lone dot line)", "lone '.' line kept in body", function () {
    var ok = im.fetch("1", "BODY.PEEK[TEXT]");
    var r = rep(im);
    return { pass: ok && (r.indexOf("\n.\r\n") !== -1 || r.indexOf("\n.\n") !== -1), actual: "return=" + ok + " reply=" + r };
});
rec("I45", "fetch / getReply", "full 2 MB message 5 (large literal)", "true; reply over 2,000,000 chars", function () {
    var ok = im.fetch("5", "BODY.PEEK[]");
    var len = rep(im).length;
    var lines = im.getReplyLines().length;
    return { pass: ok && len > 2000000, actual: "return=" + ok + " replyLength=" + len + " replyLines=" + lines };
});
rec("I46", "fetch", "UTF-8 8bit body of message 3", "decoded correctly in getReply", function () {
    var ok = im.fetch("3", "BODY.PEEK[TEXT]");
    return { pass: ok && has(im, "café ✓ 测试"), actual: "return=" + ok + " Latin-1 mojibake=" + has(im, "cafÃ©") + " reply=" + rep(im) };
});
rec("I47", "fetch", "sequence number past the end (999)", "INFO: false (BAD) or true with no data", function () {
    var ok = im.fetch("999", "(FLAGS)");
    return { pass: null, actual: "return=" + ok + " reply=" + rep(im) };
});
rec("I48", "fetch", "invalid sequence 'abc'", "false (BAD)", function () {
    var ok = im.fetch("abc", "(FLAGS)");
    return { pass: ok === false, actual: "return=" + ok + " reply=" + rep(im) };
});
rec("I49", "fetch", "invalid item name", "false (BAD)", function () {
    var ok = im.fetch("1", "(BOGUSITEM)");
    return { pass: ok === false, actual: "return=" + ok + " reply=" + rep(im) };
});
rec("I50", "fetch", "BODYSTRUCTURE of multipart message 4", "contains 'mixed' and att.txt", function () {
    var ok = im.fetch("4", "(BODYSTRUCTURE)");
    var r = rep(im);
    return { pass: ok && r.toLowerCase().indexOf("mixed") !== -1 && r.indexOf("att.txt") !== -1, actual: "return=" + ok + " reply=" + r };
});

// ---------------- 6. Search, store, uid ----------------
rec("I60", "search", "SEARCH ALL", "* SEARCH 1 2 3 4 5", function () {
    var ok = im.search("ALL");
    return { pass: ok && has(im, "SEARCH 1 2 3 4 5"), actual: "return=" + ok + " reply=" + rep(im) };
});
rec("I61", "search", "SUBJECT \"multipart\"", "message 4 only", function () {
    var ok = im.search("SUBJECT \"multipart\"");
    return { pass: ok && /\* SEARCH 4\s*$/m.test(rep(im)), actual: "return=" + ok + " reply=" + rep(im) };
});
rec("I62", "search", "HEADER X-Custom-Header custom-value-42", "message 4", function () {
    var ok = im.search("HEADER X-Custom-Header custom-value-42");
    return { pass: ok && /\* SEARCH 4\s*$/m.test(rep(im)), actual: "return=" + ok + " reply=" + rep(im) };
});
rec("I63", "search", "criteria that match nothing", "true; empty * SEARCH", function () {
    var ok = im.search("SUBJECT \"zz-no-match-zz\"");
    return { pass: ok && /\* SEARCH\s*$/m.test(rep(im)), actual: "return=" + ok + " reply=" + rep(im) };
});
rec("I64", "search", "invalid criteria", "false (BAD)", function () {
    var ok = im.search("NOTAKEY foo");
    return { pass: ok === false, actual: "return=" + ok + " reply=" + rep(im) };
});
rec("I65", "searchCharset", "UTF-8 SUBJECT with non-ASCII text", "INFO: message 3 found or charset/literal problem", function () {
    var r = tryCall(function () { return im.searchCharset("UTF-8", "SUBJECT \"Prüfung\""); });
    return { pass: null, actual: (r.threw ? r.error : "return=" + r.value) + " reply=" + rep(im) };
});
rec("I66", "searchCharset", "US-ASCII SUBJECT 'Net test'", "true; messages 1 4 5", function () {
    var ok = im.searchCharset("US-ASCII", "SUBJECT \"Net test\"");
    return { pass: ok && has(im, "SEARCH 1 4 5"), actual: "return=" + ok + " reply=" + rep(im) };
});
rec("I66b", "searchCharset", "probe: searchCharset('UTF-8', 'ALL') - is the charset argument sent?", "INFO: 'Missing search parameters' means 'SEARCH CHARSET ALL' was sent (charset dropped)", function () {
    var ok = im.searchCharset("UTF-8", "ALL");
    return { pass: null, actual: "return=" + ok + " reply=" + rep(im) };
});
rec("I66c", "search", "workaround: search('CHARSET US-ASCII SUBJECT \"Net test\"')", "true; messages 1 4 5", function () {
    var ok = im.search("CHARSET US-ASCII SUBJECT \"Net test\"");
    return { pass: ok && has(im, "SEARCH 1 4 5"), actual: "return=" + ok + " reply=" + rep(im) };
});
rec("I67", "searchCharset", "unsupported charset", "false (NO BADCHARSET)", function () {
    var ok = im.searchCharset("X-NOPE", "ALL");
    return { pass: ok === false, actual: "return=" + ok + " reply=" + rep(im) };
});
rec("I68", "store + search", "+FLAGS (\\Seen) on 1, then SEARCH SEEN", "true; SEARCH 1", function () {
    // POP3 RETR (e.g. the POP3 suite) marks messages \Seen on the server: start from a clean state
    im.store("1:*", "-FLAGS.SILENT", "(\\Seen)");
    var ok = im.store("1", "+FLAGS", "(\\Seen)");
    var r1 = rep(im);
    im.search("SEEN");
    return { pass: ok && /\* SEARCH 1\s*$/m.test(rep(im)), actual: "store=" + ok + " " + short(r1) + " | search=" + rep(im) };
});
rec("I69", "store", "+FLAGS.SILENT (\\Flagged) on 2:3", "true; no FETCH untagged lines", function () {
    var ok = im.store("2:3", "+FLAGS.SILENT", "(\\Flagged)");
    return { pass: ok && !has(im, "FETCH"), actual: "return=" + ok + " reply=" + rep(im) };
});
rec("I70", "store", "custom keyword $NetTest", "INFO: true if keywords allowed", function () {
    var ok = im.store("4", "+FLAGS", "($NetTest)");
    return { pass: null, actual: "return=" + ok + " reply=" + rep(im) };
});
rec("I71", "store", "invalid item name", "false (BAD)", function () {
    var ok = im.store("1", "BOGUS", "(\\Seen)");
    return { pass: ok === false, actual: "return=" + ok + " reply=" + rep(im) };
});
rec("I72", "store", "restore flags (-FLAGS on 1:*)", "true", function () {
    var ok = im.store("1:*", "-FLAGS.SILENT", "(\\Seen \\Flagged $NetTest)");
    im.search("UNSEEN");
    return { pass: ok && has(im, "SEARCH 1 2 3 4 5"), actual: "return=" + ok + " unseen=" + rep(im) };
});
rec("I73", "uid", "uid('SEARCH', 'ALL')", "true; 5 UIDs", function () {
    var ok = im.uid("SEARCH", "ALL");
    var m = /\* SEARCH ([\d ]+)/.exec(rep(im));
    var n = m ? m[1].replace(/^\s+|\s+$/g, "").split(/\s+/).length : 0;
    return { pass: ok && n === 5, actual: "return=" + ok + " uids=" + n + " reply=" + rep(im) };
});
rec("I74", "uid", "uid('FETCH', '1:* (UID FLAGS)')", "true; 5 lines with UID", function () {
    var ok = im.uid("FETCH", "1:* (UID FLAGS)");
    var n = (rep(im).match(/UID \d+/g) || []).length;
    return { pass: ok && n >= 5, actual: "return=" + ok + " uidItems=" + n };
});
rec("I75", "uid", "unknown UID sub-command", "false (BAD)", function () {
    var ok = im.uid("FOO", "1");
    return { pass: ok === false, actual: "return=" + ok + " reply=" + rep(im) };
});
rec("I76", "check", "CHECK on selected mailbox", "true", function () {
    var ok = im.check();
    return { pass: ok === true, actual: "return=" + ok + " reply=" + rep(im) };
});

// ---------------- 7. Mailbox lifecycle ----------------
var MB = PFX;
rec("I80", "create", "create '" + MB + "'", "true; listed", function () {
    var ok = im.create(MB);
    im.list("", MB);
    return { pass: ok && has(im, MB), actual: "return=" + ok + " list=" + rep(im) };
});
rec("I81", "create", "create the same mailbox again", "false (NO already exists)", function () {
    var ok = im.create(MB);
    return { pass: ok === false, actual: "return=" + ok + " reply=" + rep(im) };
});
rec("I82", "create", "hierarchy '" + MB + ".child' (Maildir separator '.')", "true", function () {
    var ok = im.create(MB + ".child");
    return { pass: ok === true, actual: "return=" + ok + " reply=" + rep(im) };
});
rec("I83", "create", "name with a space, unquoted", "INFO: does the client quote it by itself?", function () {
    var ok = im.create(MB + " space");
    return { pass: null, actual: "return=" + ok + " reply=" + rep(im) };
});
rec("I84", "create", "same name with a space, caller adds quotes", "false ALREADYEXISTS: the client quoted I83 itself and leaves explicit quotes alone", function () {
    var ok = im.create("\"" + MB + " space\"");
    return { pass: ok === false && has(im, "ALREADYEXISTS"), actual: "return=" + ok + " reply=" + rep(im) };
});
rec("I85", "create", "non-ASCII name (needs modified UTF-7)", "INFO", function () {
    var r = tryCall(function () { return im.create(MB + "-Prüf"); });
    var raw = rep(im);
    var u7 = tryCall(function () { return im.create(MB + "-Pr&APw-f"); });
    return { pass: null, actual: "raw: " + (r.threw ? r.error : r.value + " " + short(raw)) + " || modified UTF-7 '&APw-': " + (u7.threw ? u7.error : u7.value + " " + short(rep(im))) };
});
rec("I86", "create", "empty name", "false", function () {
    var r = tryCall(function () { return im.create(""); });
    return { pass: r.threw || r.value === false, actual: (r.threw ? r.error : "return=" + r.value) + " reply=" + rep(im) };
});
rec("I87", "subscribe / lsub / unsubscribe", "subscribe, check lsub, unsubscribe", "listed after subscribe, gone after unsubscribe", function () {
    var s = im.subscribe(MB);
    im.lsub("", MB);
    var listed = has(im, MB);
    var u = im.unsubscribe(MB);
    im.lsub("", MB);
    var gone = !has(im, "LSUB");
    return { pass: s && listed && u && gone, actual: "subscribe=" + s + " listed=" + listed + " unsubscribe=" + u + " gone=" + gone };
});
rec("I88", "unsubscribe", "mailbox that is not subscribed", "INFO", function () {
    var ok = im.unsubscribe("NotSubscribed-" + RUN);
    return { pass: null, actual: "return=" + ok + " reply=" + rep(im) };
});
var MB2 = MB + "-ren";
rec("I89", "rename", "rename to '" + MB2 + "'", "true; new name listed, old gone", function () {
    var ok = im.rename(MB, MB2);
    im.list("", MB + "*");
    var r = rep(im);
    return { pass: ok && r.indexOf(MB2) !== -1, actual: "return=" + ok + " list=" + r };
});
rec("I90", "rename", "source does not exist", "false (NO)", function () {
    var ok = im.rename("NoSuchBox-" + RUN, "X-" + RUN);
    return { pass: ok === false, actual: "return=" + ok + " reply=" + rep(im) };
});
rec("I91", "rename", "rename INBOX (moves messages, keeps INBOX)", "INFO (not run: would empty INBOX)", function () {
    return { pass: null, actual: "skipped on purpose: RFC 3501 says renaming INBOX moves all its messages" };
});
rec("I92", "copy", "copy messages 1:2 from INBOX to '" + MB2 + "'", "true; target has 2 messages", function () {
    im.select("INBOX");
    var ok = im.copy("1:2", MB2);
    var n = statusNum(im, MB2, "MESSAGES");
    return { pass: ok && n === 2, actual: "return=" + ok + " targetMessages=" + n };
});
rec("I93", "copy", "copy to a non-existent mailbox", "false (NO [TRYCREATE])", function () {
    var ok = im.copy("1", "NoSuchBox-" + RUN);
    return { pass: ok === false, actual: "return=" + ok + " reply=" + rep(im) };
});
rec("I94", "append", "append(mailbox) - no message body parameter", "INFO: what the server answers", function () {
    var before = statusNum(im, MB2, "MESSAGES");
    var r = tryCall(function () { return im.append(MB2); });
    var reply = rep(im);
    var after = statusNum(im, MB2, "MESSAGES");
    return { pass: null, actual: (r.threw ? r.error : "return=" + r.value) + " reply=" + short(reply) + " messages before/after=" + before + "/" + after };
});
rec("I95", "appendWithOptions", "flags '(\\Seen)' + IMAP date-time", "INFO: what the server answers", function () {
    var before = statusNum(im, MB2, "MESSAGES");
    var r = tryCall(function () { return im.appendWithOptions(MB2, "(\\Seen)", "\"30-Nov-2026 10:00:00 +0000\""); });
    var reply = rep(im);
    var after = statusNum(im, MB2, "MESSAGES");
    return { pass: null, actual: (r.threw ? r.error : "return=" + r.value) + " reply=" + short(reply) + " messages before/after=" + before + "/" + after };
});
function openSession() { var c = newClient(); c.connect(HOST, PORT); c.login(USER, PASS); return c; }
function closeSession(c) { tryCall(function () { c.logout(); return c.disconnect(); }); }
rec("I96", "appendWithOptions", "3rd argument holding a full RFC 822 message (own connection)", "INFO: is the 3rd argument sent onto the wire unframed?", function () {
    var c = openSession();
    var before = statusNum(c, MB2, "MESSAGES");
    var msg = "From: vro@vmw.lab\r\nSubject: appended\r\n\r\nbody\r\n";
    var r = tryCall(function () { return c.appendWithOptions(MB2, "(\\Seen)", msg); });
    var follow = tryCall(function () { return c.noop(); });
    closeSession(c);
    var after = statusNum(im, MB2, "MESSAGES");
    return { pass: null, actual: (r.threw ? r.error : "return=" + r.value) + " | next noop: " + (follow.threw ? follow.error : follow.value) + " | messages before/after=" + before + "/" + after };
});
rec("I96b", "create (CR/LF in argument)", "SECURITY: CR/LF inside a mailbox name tries to run a second IMAP command", "rejected or quoted; decoy mailbox survives", function () {
    var victim = MB + "-decoy1";
    im.create(victim);
    var c = openSession();
    var r = tryCall(function () { return c.create(MB + "-inj\r\nZZ01 DELETE " + victim); });
    tryCall(function () { return c.noop(); });
    closeSession(c);
    im.list("", victim);
    var survived = has(im, victim);
    if (survived) { im.delete(victim); }
    tryCall(function () { return im.delete(MB + "-inj"); });
    return { pass: survived, actual: (r.threw ? r.error : "return=" + r.value) + " | decoy survived=" + survived };
});
rec("I96c", "appendWithOptions (CR/LF in argument)", "SECURITY: CR/LF inside the date-time argument tries to run a second IMAP command", "rejected or escaped; decoy mailbox survives", function () {
    var victim = MB + "-decoy2";
    im.create(victim);
    var c = openSession();
    var r = tryCall(function () { return c.appendWithOptions(MB2, "(\\Seen)", "x\r\nZZ02 DELETE " + victim); });
    tryCall(function () { return c.noop(); });
    closeSession(c);
    im.list("", victim);
    var survived = has(im, victim);
    if (survived) { im.delete(victim); }
    return { pass: survived, actual: (r.threw ? r.error : "return=" + r.value) + " | decoy survived=" + survived };
});
rec("I97", "store + expunge", "flag message 1 of '" + MB2 + "' \\Deleted, then EXPUNGE", "true; count drops by 1", function () {
    im.select(MB2);
    var before = statusNum(im, MB2, "MESSAGES");
    im.store("1", "+FLAGS", "(\\Deleted)");
    var ok = im.expunge();
    var reply = rep(im);
    var after = statusNum(im, MB2, "MESSAGES");
    return { pass: ok && after === before - 1, actual: "expunge=" + ok + " " + short(reply) + " before/after=" + before + "/" + after };
});
rec("I98", "expunge", "EXPUNGE with nothing flagged", "true; no EXPUNGE lines", function () {
    var ok = im.expunge();
    return { pass: ok && !/\* \d+ EXPUNGE/.test(rep(im)), actual: "return=" + ok + " reply=" + rep(im) };
});
rec("I99", "close", "CLOSE the selected mailbox", "true", function () {
    var ok = im.close();
    return { pass: ok === true, actual: "return=" + ok + " reply=" + rep(im) };
});
rec("I100", "close / expunge / fetch", "CLOSE again and EXPUNGE/FETCH with no mailbox selected", "all false (wrong state)", function () {
    var c = im.close(); var rc = rep(im);
    var e = im.expunge();
    var f = im.fetch("1", "(FLAGS)");
    return { pass: c === false && e === false && f === false, actual: "close=" + c + " " + short(rc) + " expunge=" + e + " fetch=" + f };
});
rec("I101", "delete", "delete test mailboxes", "true for each", function () {
    var a = im.delete(MB2 + ".child");
    var b = im.delete(MB2);
    var c = im.delete(MB + " space");
    tryCall(function () { return im.delete(MB2 + ".child"); });
    tryCall(function () { return im.delete(MB + "-Pr&APw-f"); });
    tryCall(function () { return im.delete(MB + "-Prüf"); });
    tryCall(function () { return im.delete(MB); });
    im.list("", MB + "*");
    return { pass: a && b && c && !has(im, "* LIST"), actual: "child=" + a + " renamed=" + b + " space=" + c + " leftovers=" + short(rep(im)) };
});
rec("I102", "delete", "non-existent mailbox", "false (NO)", function () {
    var ok = im.delete("NoSuchBox-" + RUN);
    return { pass: ok === false, actual: "return=" + ok + " reply=" + rep(im) };
});
rec("I103", "delete", "INBOX", "false (NO, INBOX can't be deleted)", function () {
    var ok = im.delete("INBOX");
    return { pass: ok === false, actual: "return=" + ok + " reply=" + rep(im) };
});

// ---------------- 8. Concurrency, logout, disconnect ----------------
rec("I110", "select (two clients)", "a second client selects INBOX while the first has it selected", "both true", function () {
    im.select("INBOX");
    var c2 = newClient();
    c2.connect(HOST, PORT);
    c2.login(USER, PASS);
    var ok2 = c2.select("INBOX");
    var ok1 = im.noop();
    c2.logout(); c2.disconnect();
    return { pass: ok1 && ok2, actual: "first noop=" + ok1 + " second select=" + ok2 };
});
rec("I111", "logout", "LOGOUT", "true; BYE in reply", function () {
    var ok = im.logout();
    return { pass: ok && has(im, "BYE"), actual: "return=" + ok + " reply=" + rep(im) + " isConnected=" + im.isConnected() };
});
rec("I112", "noop / select", "commands after LOGOUT, before disconnect", "throw or false", function () {
    var n = tryCall(function () { return im.noop(); });
    var s = tryCall(function () { return im.select("INBOX"); });
    return { pass: (n.threw || n.value === false) && (s.threw || s.value === false), actual: "noop: " + (n.threw ? n.error : n.value) + " | select: " + (s.threw ? s.error : s.value) };
});
rec("I113", "disconnect", "disconnect, then disconnect again", "isConnected false; no error the second time", function () {
    var a = im.disconnect();
    var b = tryCall(function () { return im.disconnect(); });
    return { pass: im.isConnected() === false && !b.threw, actual: "return=" + short(a) + " isConnected=" + im.isConnected() + " second: " + (b.threw ? b.error : "ok") };
});
rec("I114", "connect", "reconnect the same object", "connect + login + select work", function () {
    im.connect(HOST, PORT);
    var l = im.login(USER, PASS);
    var s = im.select("INBOX");
    im.logout(); im.disconnect();
    return { pass: l && s, actual: "login=" + l + " select=" + s };
});
rec("I115", "logout", "LOGOUT without login", "true (BYE)", function () {
    var c = newClient();
    c.connect(HOST, PORT);
    var ok = c.logout();
    var r = rep(c);
    c.disconnect();
    return { pass: ok === true, actual: "return=" + ok + " reply=" + short(r) };
});

// ---------------- 9. SSL ----------------
rec("I120", "enableSSL", "enableSSL(true) to IMAPS " + PORT_SSL, "INFO: TLS session works or certificate rejected", function () {
    var c = newClient();
    var ret = c.enableSSL(true);
    var r = tryCall(function () { c.connect(HOST, PORT_SSL); return c.login(USER, PASS); });
    var a = "enableSSL return=" + short(ret) + " connect/login: " + (r.threw ? r.error : r.value);
    if (!r.threw && r.value) {
        var s = c.select("INBOX"); var e = /(\d+) EXISTS/.exec(rep(c));
        var f = c.fetch("1", "BODY.PEEK[HEADER.FIELDS (SUBJECT)]");
        a += " select=" + s + " exists=" + (e ? e[1] : "?") + " fetch=" + f + " " + short(rep(c));
        c.logout();
    }
    tryCall(function () { return c.disconnect(); });
    return { pass: null, actual: a };
});
rec("I121", "enableSSL", "enableSSL(true) to the plain port " + PORT, "fails (no implicit TLS on 143)", function () {
    var c = newClient();
    c.connectTimeout = 5000; c.timeout = 5000;
    c.enableSSL(true);
    var r = tryCall(function () { c.connect(HOST, PORT); return c.login(USER, PASS); });
    tryCall(function () { return c.disconnect(); });
    return { pass: r.threw || r.value === false, actual: r.threw ? r.error : "login=" + r.value };
});
rec("I122", "connect", "plain client to IMAPS port " + PORT_SSL, "fails within timeout", function () {
    var c = newClient();
    c.connectTimeout = 5000; c.timeout = 5000;
    var t0 = new Date().getTime();
    var r = tryCall(function () { c.connect(HOST, PORT_SSL); return c.login(USER, PASS); });
    var ms = new Date().getTime() - t0;
    tryCall(function () { return c.disconnect(); });
    return { pass: r.threw || r.value === false, actual: (r.threw ? r.error : "login=" + r.value) + " after " + ms + " ms" };
});
rec("I123", "enableSSL", "enableSSL(true) after connect", "INFO", function () {
    var c = newClient();
    c.connect(HOST, PORT);
    var r = tryCall(function () { return c.enableSSL(true); });
    var l = tryCall(function () { return c.login(USER, PASS); });
    tryCall(function () { c.logout(); return c.disconnect(); });
    return { pass: null, actual: "enableSSL: " + (r.threw ? r.error : "ok") + " login after: " + (l.threw ? l.error : l.value) };
});
rec("I124", "capability", "STARTTLS offered on 143 (no starttls method on the class)", "INFO", function () {
    var c = newClient();
    c.connect(HOST, PORT);
    c.capability();
    var r = rep(c);
    c.logout(); c.disconnect();
    return { pass: null, actual: "STARTTLS advertised=" + (r.indexOf("STARTTLS") !== -1) + " " + short(r) };
});

rec("I125", "enableSSL", "publicly trusted server imap.gmail.com:993 (greeting only)", "INFO: TLS handshake + greeting with a public certificate", function () {
    var c = newClient();
    c.enableSSL(true);
    var r = tryCall(function () { c.connect("imap.gmail.com", 993); return rep(c); });
    tryCall(function () { return c.disconnect(); });
    return { pass: null, actual: r.threw ? r.error : "greeting=" + short(r.value) };
});

// ---------------- 10. Timeout ----------------
rec("I130", "timeout", "timeout 1 ms then fetch the 2 MB message", "INFO", function () {
    var c = newClient();
    c.connect(HOST, PORT); c.login(USER, PASS); c.select("INBOX");
    c.timeout = 1;
    var r = tryCall(function () { return c.fetch("5", "BODY.PEEK[]"); });
    var len = tryCall(function () { return rep(c).length; });
    tryCall(function () { return c.disconnect(); });
    return { pass: null, actual: (r.threw ? r.error : "return=" + r.value) + " replyLength=" + (len.threw ? "?" : len.value) };
});

// ---------------- Final state check ----------------
var fin = tryCall(function () {
    var c = newClient();
    c.connect(HOST, PORT); c.login(USER, PASS);
    var n = statusNum(c, "INBOX", "MESSAGES");
    c.list("", "NT-*");
    var left = (rep(c).match(/\* LIST/g) || []).length;
    c.logout(); c.disconnect();
    return "INBOX messages=" + n + " leftover NT-* mailboxes=" + left;
});

var pass = 0, fail = 0, info = 0;
for (var k = 0; k < R.length; k++) { if (R[k].status === "PASS") { pass++; } else if (R[k].status === "FAIL") { fail++; } else { info++; } }
System.log(TAG + "run " + RUN + ": " + R.length + " cases, " + pass + " pass, " + fail + " fail, " + info + " info; " + (fin.threw ? fin.error : fin.value));
return JSON.stringify({ "class": "IMAPClient", run: RUN, server: HOST, summary: { total: R.length, pass: pass, fail: fail, info: info, finalState: fin.threw ? fin.error : fin.value }, results: R });