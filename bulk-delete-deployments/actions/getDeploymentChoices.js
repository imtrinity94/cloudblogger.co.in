/**
 * com.sandbox.deployments/getDeploymentChoices (1.1.0)
 * Value list of the deploymentIds field: value = deployment id, label = "name | project | status | owner".
 * @param {string} projectName - optional project name filter; empty or "*" (the "All projects" entry) returns deployments of all projects
 * @return {Array/Properties}
 */
var filter = (projectName === null || projectName === undefined) ? "" : "" + projectName;
if (filter === "*") {
    filter = "";
}
var rows = System.getModule("com.sandbox.deployments").getDeploymentsGrid(filter);
var choices = [];
for (var i = 0; i < rows.length; i++) {
    var r = rows[i];
    var p = new Properties();
    p.put("value", "" + r.get("id"));
    p.put("label", r.get("name") + " | " + r.get("project") + " | " + r.get("status") + " | " + r.get("owner"));
    choices.push(p);
}
return choices;
