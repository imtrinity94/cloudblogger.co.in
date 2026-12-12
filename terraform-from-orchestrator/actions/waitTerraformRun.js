/**
 * com.sandbox.terraform/waitTerraformRun
 * @param {Properties} runner
 * @param {string} workspacePath
 * @param {number} timeoutMin
 * @param {number} pollSec
 * @param {number} logLines
 */
var logPrefix = "[LAB][waitTerraformRun] ";
if (!runner) { throw logPrefix + "runner is required"; }
if (!workspacePath || !/^\/[A-Za-z0-9_\/.-]+$/.test("" + workspacePath)) { throw logPrefix + "workspacePath is missing or invalid"; }
var waitMin = (timeoutMin && timeoutMin > 0) ? timeoutMin : 30;
var sleepSec = (pollSec && pollSec >= 2) ? pollSec : 10;
var tailLines = (logLines && logLines > 0) ? Math.floor(logLines) : 200;
var module = System.getModule("com.sandbox.terraform");
var ws = "'" + workspacePath + "'";

var statusScript = [
    "WS=" + ws,
    "if [ -f \"$WS/.vro/run.exit\" ]; then cat \"$WS/.vro/run.exit\";",
    "elif [ -f \"$WS/.vro/run.pid\" ] && kill -0 \"$(cat \"$WS/.vro/run.pid\")\" 2>/dev/null; then echo RUNNING;",
    "else echo LOST; fi"
].join("\n");

var maxPolls = Math.ceil((waitMin * 60) / sleepSec);
var state = "RUNNING";
var lostCount = 0;
for (var i = 0; i < maxPolls; i++) {
    var status = module.runRunnerScript(runner, statusScript, 60);
    state = ("" + status.get("output")).replace(/\s+/g, "");
    if (state === "LOST") {
        // the pid file is written right after start; allow a short gap before giving up
        lostCount++;
        if (lostCount > 2) { break; }
    } else if (state !== "RUNNING") {
        break;
    }
    System.sleep(sleepSec * 1000);
}

var exitCode;
if (state === "RUNNING") {
    exitCode = -1;
    System.warn(logPrefix + "Timed out after " + waitMin + " min; the run keeps going on the runner");
} else if (state === "LOST") {
    exitCode = -2;
    System.warn(logPrefix + "Run is not active and left no exit code (killed or runner rebooted)");
} else {
    exitCode = parseInt(state, 10);
    if (isNaN(exitCode)) { exitCode = -3; }
}

var detailScript = [
    "WS=" + ws,
    "echo '---SRC---'; cat \"$WS/.vro/source.txt\" 2>/dev/null",
    "echo '---LOGKEY---'; cat \"$WS/.vro/logkey\" 2>/dev/null",
    "echo '---LOG---'; tail -n " + tailLines + " \"$WS/.vro/run.log\" 2>/dev/null",
    "echo '---OUT---'; if [ -s \"$WS/.vro/outputs.json\" ]; then cat \"$WS/.vro/outputs.json\"; else echo '{}'; fi"
].join("\n");
var text = "" + module.runRunnerScript(runner, detailScript, 60).get("output");
function section(name, nextName) {
    var start = text.indexOf("---" + name + "---");
    if (start === -1) { return ""; }
    start += name.length + 7;
    var end = nextName ? text.indexOf("---" + nextName + "---") : text.length;
    if (end === -1) { end = text.length; }
    return text.substring(start, end).replace(/^\s+|\s+$/g, "");
}
var outputsJson = section("OUT", null);
try { JSON.parse(outputsJson); } catch (e) { outputsJson = "{}"; }

var result = new Properties();
result.put("exitCode", exitCode);
result.put("success", exitCode === 0);
result.put("source", section("SRC", "LOGKEY"));
result.put("logObject", section("LOGKEY", "LOG"));
result.put("logTail", section("LOG", "OUT"));
result.put("outputsJson", outputsJson);
System.log(logPrefix + "Run in " + workspacePath + " ended with exit code " + exitCode);
return result;
