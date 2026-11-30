// Log in over Telnet (port 23) and run one command.
// Inputs: host (string), username (string), password (SecureString)
var PROMPT = "VRO> ";

// Read until the text matches re, or give up after maxMs
function readUntil(c, re, maxMs) {
    var buf = "";
    var deadline = new Date().getTime() + maxMs;
    while (new Date().getTime() < deadline) {
        if (c.waitForData(200)) {
            buf += String(c.receiveAsString());
            if (re.test(buf)) { return buf; }
        }
    }
    throw "[LAB][telnetRun] timed out waiting for " + re + ", got: " + buf;
}
// Throw away anything still pending, e.g. an extra prompt
function drain(c) {
    while (c.waitForData(150)) { c.receiveAsString(); }
}

var t = new TelnetClient("vt100");
t.connect(host, 23);
readUntil(t, /login: ?$/, 15000);
t.sendString(username + "\r\n");
readUntil(t, /Password: ?$/, 10000);
t.sendString(password + "\r\n");
readUntil(t, /\$ $/, 15000);

t.sendString("export PS1='" + PROMPT + "'\r\n");   // a prompt we can match
readUntil(t, /VRO> $/, 5000);

drain(t);
t.sendString("uname -sr\r\n");
var out = readUntil(t, /VRO> $/, 10000);

t.sendString("exit\r\n");
// isConnected() stays true after the server closes, so always disconnect
t.disconnect();
// Strip terminal escape codes (e.g. bracketed paste), then split lines:
// line 0 is the echoed command, the last one is the prompt
var lines = out.replace(/\u001B\[[0-9;?]*[A-Za-z]/g, "").replace(/\r/g, "").split("\n");
System.log("[LAB][telnetRun] " + lines[1]);
