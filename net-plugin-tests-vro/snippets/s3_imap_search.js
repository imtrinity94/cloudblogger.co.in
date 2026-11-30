// Find unread mail by subject over IMAP (port 143), without marking it read.
// Inputs: host (string), username (string), password (SecureString)
var imap = new IMAPClient();
imap.connectTimeout = 8000;
imap.connect(host, 143);
if (!imap.login(username, password)) {
    throw "[LAB][imapSearch] login failed: " + imap.getReply();
}
imap.examine("INBOX");            // read-only select

// searchCharset() drops its charset argument, so put CHARSET in the criteria.
imap.search('CHARSET US-ASCII UNSEEN SUBJECT "Net test"');
var line = String(imap.getReply()).split("\r\n")[0];   // e.g. "* SEARCH 1 4 5"
var ids = line.replace("* SEARCH", "").replace(/^\s+|\s+$/g, "");

var subjects = [];
if (ids !== "") {
    var list = ids.split(" ");
    for (var i = 0; i < list.length; i++) {
        // BODY.PEEK leaves the \Seen flag alone
        imap.fetch(list[i], "BODY.PEEK[HEADER.FIELDS (SUBJECT)]");
        var m = String(imap.getReply()).match(/Subject: ([^\r\n]*)/i);
        subjects.push(list[i] + ": " + (m ? m[1] : "(no subject)"));
    }
}
imap.logout();
imap.disconnect();
System.log("[LAB][imapSearch] " + subjects.join(" | "));
