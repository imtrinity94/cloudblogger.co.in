// Read approval replies from a mailbox and archive them.
// Expects subjects like "APPROVE REQ-1001" or "REJECT REQ-1002".
// Inputs: host (string), username (string), password (SecureString)
var imap = new IMAPClient();
imap.connectTimeout = 8000;
imap.connect(host, 143);
if (!imap.login(username, password)) {
    throw "[LAB][imapApprovals] login failed: " + imap.getReply();
}
imap.select("INBOX");                              // read-write, so we can move mail
imap.search('UNSEEN SUBJECT "REQ-"');
var line = String(imap.getReply()).split("\r\n")[0];  // e.g. "* SEARCH 6 7"
var ids = line.replace("* SEARCH", "").replace(/^\s+|\s+$/g, "");

var decisions = [];
var list = ids === "" ? [] : ids.split(" ");
for (var i = 0; i < list.length; i++) {
    imap.fetch(list[i], "BODY.PEEK[HEADER.FIELDS (SUBJECT FROM)]");
    var reply = String(imap.getReply());
    var m = reply.match(/Subject: (APPROVE|REJECT) (REQ-\d+)/i);
    if (!m) { continue; }                          // not an approval mail, leave it unread
    var from = (reply.match(/From: ([^\r\n]*)/i) || ["", "?"])[1];
    // here you would answer the waiting workflow or call the approval API
    decisions.push(m[2] + " " + m[1].toUpperCase() + " by " + from);
    imap.copy(list[i], "Archive");
    imap.store(list[i], "+FLAGS.SILENT", "(\\Seen \\Deleted)");
}
imap.expunge();                                    // removes the archived mails from INBOX
imap.logout();
imap.disconnect();
System.log("[LAB][imapApprovals] " + decisions.length + " decision(s): " + decisions.join(" | "));
