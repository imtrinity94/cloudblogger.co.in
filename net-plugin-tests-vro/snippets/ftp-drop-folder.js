// Pick up a CSV from an FTP drop folder, process it, and drop a report back.
// Inputs: host (string), username (string), password (SecureString)
var inFile = "ftp/upload/vm-requests.csv";
var reportFile = "ftp/upload/vm-report.txt";

var ftp = new FTPClient();
ftp.connectTimeout = 8000;
ftp.timeout = 30000;
ftp.connect(host, 21);
if (!ftp.login(username, password, null)) {
    throw "[LAB][ftpDropFolder] login failed: " + ftp.replyCode;
}
var csv = ftp.getString(inFile);
if (csv === null) {
    System.log("[LAB][ftpDropFolder] nothing to do, reply " + ftp.replyCode);
} else {
    // name,cpu,memoryGb - one VM request per line, first line is the header
    var lines = String(csv).split("\n");
    var done = [];
    for (var i = 1; i < lines.length; i++) {
        var line = lines[i].replace(/^\s+|\s+$/g, "");
        if (line === "") { continue; }
        var c = line.split(",");
        // here you would start the provisioning workflow for each row
        done.push(c[0] + " (" + c[1] + " vCPU, " + c[2] + " GB)");
    }
    // putString appends to an existing file, so delete the old report first
    ftp.executeCommand("DELE", reportFile);
    ftp.putString("processed " + done.length + " requests\n" + done.join("\n") + "\n", reportFile);
    // rename the input so the next run does not pick it up again
    ftp.executeCommand("RNFR", inFile);
    ftp.executeCommand("RNTO", inFile + ".done");
    System.log("[LAB][ftpDropFolder] " + done.join(" | "));
}
ftp.disconnect();
