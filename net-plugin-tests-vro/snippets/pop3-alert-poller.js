// Poll a mailbox for alert mails, handle them and delete them.
// Inputs: host (string), username (string), password (SecureString)
var pop = new POP3Client();
pop.connectTimeout = 8000;
pop.connect(host, 110);
if (!pop.login(username, password)) {
    throw "[LAB][pop3Alerts] login failed";
}
var messages = pop.listMessages();
var handled = 0;
for (var i = 0; i < messages.length; i++) {
    var m = messages[i];
    var subject = String(m.subject);
    if (subject.indexOf("ALERT") !== 0) { continue; }   // leave everything else alone
    // here you would open a ticket or start a remediation workflow
    System.log("[LAB][pop3Alerts] " + subject + " (from " + m.from + ")");
    m.deleteFromServer();
    handled++;
}
pop.logout();                     // the deletes are committed here
pop.disconnect();
System.log("[LAB][pop3Alerts] handled " + handled + " of " + messages.length + " message(s)");
