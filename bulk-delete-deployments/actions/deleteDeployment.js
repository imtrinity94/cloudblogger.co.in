/**
 * com.sandbox.deployments/deleteDeployment
 * Submits the Deployment.Delete day-2 action for one deployment (fallback DELETE /deployment/api/deployments/{id})
 * and returns the request id. Runs as the user who starts the workflow (VRA plug-in Default host, per user session).
 * @param {string} deploymentId
 * @param {string} reason - stored on the delete request; empty uses a default text
 * @return {string} request id
 */
var LOG = "[LAB][deleteDeployment] ";
if (!deploymentId) {
    throw LOG + "deploymentId is required";
}
var why = reason ? "" + reason : "Bulk delete from vRO";
var client = VraHostManager.defaultHostData.createRestClient();

var payload = JSON.stringify({ actionId: "Deployment.Delete", reason: why, inputs: {} });
var req = client.createRequest("POST", "/deployment/api/deployments/" + deploymentId + "/requests", payload);
req.setHeader("Content-Type", "application/json");
var resp = client.execute(req);
var text = "" + resp.contentAsString;

if (resp.statusCode === 404 || resp.statusCode === 405) {
    System.warn(LOG + "Action route answered HTTP " + resp.statusCode + ", using DELETE for " + deploymentId);
    resp = client.execute(client.createRequest("DELETE", "/deployment/api/deployments/" + deploymentId, null));
    text = "" + resp.contentAsString;
}
if (resp.statusCode >= 300) {
    throw LOG + "Delete of " + deploymentId + " failed: HTTP " + resp.statusCode + " " + text.substring(0, 300);
}
var requestId = "";
try {
    requestId = "" + (JSON.parse(text).id || "");
} catch (pe) {
    requestId = "";
}
System.log(LOG + "Delete submitted for " + deploymentId + ", request " + requestId);
return requestId;
