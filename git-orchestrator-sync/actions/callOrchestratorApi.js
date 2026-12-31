/**
 * com.sandbox.git/callOrchestratorApi 1.0.0
 * Calls the REST API of this Orchestrator through the default VCF Automation host of the VRA plug-in, as the user who runs the workflow. No FQDN, token or certificate handling needed. Returns the response body as a string and throws on any non-2xx status.
 * @param {string} method GET, POST, PUT or DELETE
 * @param {string} path Path that starts with /vco/api/
 * @param {string} body JSON body, or empty
 * @return {string}
 */
if (!method || !path) {
    throw "[LAB][callOrchestratorApi] method and path are required";
}
var client = VraHostManager.defaultHostData.createRestClient();
var request = client.createRequest(method, path, body ? body : null);
var response = client.execute(request);
var status = response.statusCode;
var text = String(response.contentAsString || "");
if (status < 200 || status > 299) {
    throw "[LAB][callOrchestratorApi] " + method + " " + path + " returned HTTP " + status + ": " + text;
}
return text;
