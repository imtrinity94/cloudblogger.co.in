/**
 * com.sandbox.terraform/execSshCommand
 * @param {string} host
 * @param {number} port
 * @param {string} username
 * @param {SecureString} password
 * @param {string} command
 * @param {number} timeoutSec
 */
var logPrefix = "[LAB][execSshCommand] ";
if (!host) { throw logPrefix + "host is required"; }
if (!username) { throw logPrefix + "username is required"; }
if (!password) { throw logPrefix + "password is required"; }
if (!command) { throw logPrefix + "command is required"; }
var sshPort = (port && port > 0) ? port : 22;
var timeoutMs = ((timeoutSec && timeoutSec > 0) ? timeoutSec : 120) * 1000;

var session = new SSHSession(host, username, sshPort);
var result = new Properties();
try {
    session.setConnectTimeout(30000);
    session.setTimeout(timeoutMs);
    session.connectWithPassword(password);
    // executeCommand(cmd, true) blocks until the remote command has finished
    session.executeCommand(command, true);
    result.put("exitCode", session.exitCode);
    result.put("output", session.output ? "" + session.output : "");
    result.put("error", session.error ? "" + session.error : "");
} catch (e) {
    throw logPrefix + "SSH to " + username + "@" + host + ":" + sshPort + " failed: " + e;
} finally {
    try { session.disconnect(); } catch (ignore) { }
}
return result;
