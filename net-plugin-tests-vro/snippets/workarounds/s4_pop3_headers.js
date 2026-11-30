// List mail over POP3 (port 110) and read a custom header.
// Inputs: host (string), username (string), password (SecureString)
var pop = new POP3Client();
pop.connectTimeout = 8000;
pop.connect(host, 110);
if (!pop.login(username, password)) {
    throw "[LAB][pop3List] login failed";
}
var messages = pop.listMessages();
for (var i = 0; i < messages.length; i++) {
    var m = messages[i];
    // getHeader() is case-sensitive: use the exact spelling from the message
    var custom = m.getHeader("X-Custom-Header");
    System.log("[LAB][pop3List] " + m.id + ": " + m.subject +
        (custom ? " (X-Custom-Header=" + custom + ")" : ""));
}
pop.logout();                     // logout commits deletes; disconnect alone does not
pop.disconnect();
