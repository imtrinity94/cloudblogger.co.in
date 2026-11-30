// Upload over implicit FTPS (port 990).
// The server certificate must be in the Orchestrator trust store first.
// Inputs: host (string), username (string), password (SecureString)
var remotePath = "ftp/upload/secure.txt";
var content = "sent over TLS\n";

var ftp = new FTPClient();
ftp.connectTimeout = 8000;
ftp.timeout = 30000;
ftp.enableSSL(true);              // implicit TLS only; call it before connect
ftp.connect(host, 990);
if (!ftp.login(username, password, null)) {
    throw "[LAB][ftpsUpload] login failed: " + ftp.replyCode;
}
// FTPClient never protects the data channel on its own: without
// these two commands every listing or transfer fails with 522.
ftp.executeCommand("PBSZ", "0");
ftp.executeCommand("PROT", "P");

ftp.executeCommand("DELE", remotePath);
if (ftp.putString(content, remotePath) === -1) {
    throw "[LAB][ftpsUpload] upload failed: " + ftp.replyCode;
}
var names = ftp.listAll("ftp/upload");
ftp.disconnect();
System.log("[LAB][ftpsUpload] ftp/upload now has: " + names);
