/**
 * com.sandbox.git/runGitRequest 1.1.4
 * Starts a pull or push request and waits until it leaves the RUNNING state. Throws when the request fails, stops on a conflict or takes longer than timeoutSec. Returns the final status.
 * @param {string} requestType pull or push
 * @param {string} body JSON body, or empty for a pull
 * @param {number} timeoutSec Longest wait in seconds, 0 or empty means 600
 * @return {string}
 */
if (requestType !== "pull" && requestType !== "push") {
    throw "[LAB][runGitRequest] requestType must be pull or push";
}
var api = System.getModule("com.sandbox.git");
var limitSec = timeoutSec > 0 ? timeoutSec : 600;
var deadline = new Date().getTime() + limitSec * 1000;

var token = JSON.parse(api.callOrchestratorApi("POST", "/vco/api/content-repositories/requests/" + requestType, body));
// href is absolute; the REST client wants the path only
var statusPath = String(token.href).replace(/^https?:\/\/[^\/]+/, "");

while (token.status === "RUNNING") {
    if (new Date().getTime() > deadline) {
        throw "[LAB][runGitRequest] " + requestType + " still running after " + limitSec + " s: " + statusPath;
    }
    System.sleep(3000);
    token = JSON.parse(api.callOrchestratorApi("GET", statusPath, null));
}
if (token.status === "MERGE_CONFLICT") {
    // Name the files, so nobody has to read raw JSON to find them
    var text = typeof token.details === "string" ? token.details : JSON.stringify(token.details || "");
    var found = text.match(/"newPath"\s*:\s*"[^"]+"/g) || [];
    var paths = [];
    for (var i = 0; i < found.length; i++) {
        paths.push(found[i].replace(/^"newPath"\s*:\s*"/, "").replace(/"$/, ""));
    }
    throw "[LAB][runGitRequest] Merge conflict in " + (paths.length ? paths.join(", ") : text) +
        ". Resolve it under Administration > Git History, then run again.";
}
if (token.status !== "COMPLETED") {
    throw "[LAB][runGitRequest] " + requestType + " ended as " + token.status + ": " +
        (token.shortDetails || JSON.stringify(token.details));
}
System.log("[LAB][runGitRequest] " + requestType + " completed");
return token.status;
