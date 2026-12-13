/**
 * com.sandbox.terraform/runModuleAndWait
 * Starts LAB - Terraform - Run Module with the given command, waits for it and returns its outputs. Used by the catalog workflows so that each catalog item can allow only some commands (plan only, or apply-plan / destroy behind an approval).
 *
 * @param {string} workspaceName
 * @param {string} gitRepo
 * @param {string} gitRef
 * @param {string} stackPath
 * @param {string} tfCommand
 * @param {string} tfVarsJson
 * @param {SecureString} tfSecretVarsJson
 * @param {Array/string} allowedCommands - Commands this caller may run
 * @param {number} maxWaitMin - Maximum wait in minutes (default 65)
 * @return {Properties}
 */
var logPrefix = "[LAB][runModuleAndWait] ";
// Fixed id of LAB - Terraform - Run Module (kept when the package is imported)
var RUN_MODULE_ID = "142798e3-804a-4595-8f34-627d2e5919b2";

var allowed = false;
for (var i = 0; i < allowedCommands.length; i++) {
    if (allowedCommands[i] == tfCommand) { allowed = true; }
}
if (!allowed) {
    throw logPrefix + "command '" + tfCommand + "' is not allowed here (allowed: " + allowedCommands.join(", ") + ")";
}

var wf = Server.getWorkflowWithId(RUN_MODULE_ID);
if (!wf) { throw logPrefix + "workflow LAB - Terraform - Run Module not found (id " + RUN_MODULE_ID + ")"; }

var params = new Properties();
params.put("workspaceName", workspaceName);
params.put("gitRepo", gitRepo);
params.put("gitRef", gitRef);
params.put("stackPath", stackPath);
params.put("tfCommand", tfCommand);
params.put("tfVarsJson", tfVarsJson ? tfVarsJson : "");
params.put("tfSecretVarsJson", tfSecretVarsJson ? tfSecretVarsJson : "");
params.put("endpointNames", []);
params.put("failOnError", true);

var token = wf.execute(params);
System.log(logPrefix + "started Run Module (" + tfCommand + ", workspace " + workspaceName + "), execution " + token.id);

var limit = new Date().getTime() + (maxWaitMin > 0 ? maxWaitMin : 65) * 60000;
while (token.state == "running" || token.state == "waiting-signal" || token.state == "initializing") {
    if (new Date().getTime() > limit) {
        throw logPrefix + "Run Module execution " + token.id + " still running after the maximum wait";
    }
    System.sleep(5000);
}

if (token.state != "completed") {
    throw logPrefix + "Run Module execution " + token.id + " ended " + token.state + ": " + token.exception;
}

var out = token.getOutputParameters();
var result = new Properties();
result.put("executionId", token.id);
result.put("exitCode", out.get("exitCode"));
result.put("success", out.get("success"));
result.put("outputsJson", out.get("outputsJson") ? out.get("outputsJson") : "");
result.put("logTail", out.get("logTail") ? out.get("logTail") : "");
result.put("source", out.get("source") ? out.get("source") : "");
result.put("logObject", out.get("logObject") ? out.get("logObject") : "");
return result;
