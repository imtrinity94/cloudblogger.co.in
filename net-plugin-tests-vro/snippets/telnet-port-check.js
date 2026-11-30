// Check that a TCP service answers, and read its banner.
// TelnetClient works as a plain TCP client too.
// Inputs: host (string)
var port = 21;
var t = new TelnetClient("vt100");
t.connect(host, port);
var banner = t.waitForData(3000) ? String(t.receiveAsString()) : "";
t.sendString("QUIT\r\n");
t.disconnect();
System.log("[LAB][portCheck] " + host + ":" + port + " => " + (banner ? banner.replace(/\s+$/, "") : "no banner"));
