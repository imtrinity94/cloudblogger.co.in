// Replace a text file over plain FTP (port 21).
// Inputs: host (string), username (string), password (SecureString)
var remotePath = "ftp/upload/report.txt";
var content = "status=OK\n";

var ftp = new FTPClient();
ftp.connectTimeout = 8000;
ftp.timeout = 30000;
ftp.connect(host, 21);
if (!ftp.login(username, password, null)) {
    throw "[LAB][ftpReplace] login failed: " + ftp.replyCode;
}
// putString appends to an existing file, so delete it first.
// A 550 reply here just means the file was not there yet.
ftp.executeCommand("DELE", remotePath);
var rc = ftp.putString(content, remotePath);
if (rc === -1) {
    throw "[LAB][ftpReplace] upload failed: " + ftp.replyCode;
}
var check = ftp.getString(remotePath);
ftp.disconnect();
System.log("[LAB][ftpReplace] stored: " + check);
