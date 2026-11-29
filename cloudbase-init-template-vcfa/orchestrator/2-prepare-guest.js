// CloudBlogger - Windows - Build Cloudbase-Init Template
// Step 2: Prepare guest (runs each prep script mode through Guest OS Script Engine)
// in:  vm, guestUsername, guestPassword, prepScript, runScriptWorkflowId, prepModes, modeTimeoutSec, buildLog
// out: buildLog
var tag = "[CloudBlogger][Build Cloudbase-Init Template] ";
var wf = Server.getWorkflowWithId(runScriptWorkflowId);
var waitStates = ["running", "waiting", "waiting-signal"];
for (var m = 0; m < prepModes.length; m++) {
    var mode = prepModes[m];
    System.log(tag + "Running mode " + mode);
    var sv = new Properties();
    sv.put("LAB_MODE", mode);
    var p = new Properties();
    p.put("scriptType", "powershell");
    p.put("vm", vm);
    p.put("vmUsername", guestUsername);
    p.put("vmPassword", guestPassword);
    p.put("resourceElement", prepScript);
    p.put("scriptVariables", sv);
    p.put("toolsErrorRetryMax", "10");
    p.put("debug", false);
    p.put("scriptTimeoutSec", modeTimeoutSec);
    var t = wf.execute(p);
    var deadline = new Date().getTime() + (modeTimeoutSec + 600) * 1000;
    while (waitStates.indexOf(t.state) != -1 && new Date().getTime() < deadline) {
        System.sleep(5000);
    }
    if (t.state != "completed") throw tag + "mode " + mode + " ended in state " + t.state + " " + (t.exception || "");
    var out = t.getOutputParameters().get("scriptOutputTextOut") || "";
    buildLog += "\n--- " + mode + " ---\n" + out;
    if (out.indexOf("LAB_RESULT=0") == -1) throw tag + "mode " + mode + " failed:\n" + out;
    System.log(tag + "Mode " + mode + " OK");
}
