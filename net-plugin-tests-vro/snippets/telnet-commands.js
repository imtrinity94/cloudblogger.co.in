// Run a list of commands on a device that only speaks Telnet.
// Inputs: host (string), username (string), password (SecureString)
var commands = ["uptime -p", "df -h / | tail -1"];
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
    throw "[LAB][telnetCommands] timed out waiting for " + re + ", got: " + buf;
}
// Throw away anything still pending, e.g. an extra prompt
function drain(c) {
    while (c.waitForData(150)) { c.receiveAsString(); }
}
// Strip terminal escape codes, the echoed command and the prompt; keep the output lines
function clean(out, cmd) {
    var lines = out.replace(/\u001B\[[0-9;?]*[A-Za-z]/g, "").replace(/\r/g, "").split("\n");
    var keep = [];
    for (var j = 0; j < lines.length; j++) {
        var l = lines[j].replace(PROMPT, "").replace(/\s+$/, "");
        if (l !== "" && l !== cmd) { keep.push(l); }
    }
    return keep.join(" / ");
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

for (var i = 0; i < commands.length; i++) {
    drain(t);
    t.sendString(commands[i] + "\r\n");
    System.log("[LAB][telnetCommands] " + commands[i] + " => " + clean(readUntil(t, /VRO> $/, 10000), commands[i]));
}
t.sendString("exit\r\n");
t.disconnect();                   // isConnected() stays true after the server closes
