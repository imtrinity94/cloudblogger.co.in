// Action com.sandbox.deployments/getRequestName 1.0.0
// Input: dryRun (boolean). Returns string.
// Deployment name for a Bulk Delete Deployments catalog request, e.g. "Bulk Delete - 2026-12-17 17:22:27 - Dry run".
// Used as the computed value of the catalog form's deploymentName field, so requests are not named deployment_<uuid>.
function pad(n) {
    return (n < 10 ? "0" : "") + n;
}
var d = new Date();
var stamp = d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) + " " +
    pad(d.getHours()) + ":" + pad(d.getMinutes()) + ":" + pad(d.getSeconds());
var mode = (dryRun === false) ? "Delete" : "Dry run";
return "Bulk Delete - " + stamp + " - " + mode;