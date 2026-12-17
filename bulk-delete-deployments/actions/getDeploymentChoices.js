/**
 * com.sandbox.deployments/getDeploymentChoices (1.2.1)
 * Value list of the deploymentIds multi-select: value = deployment id.
 * Label is short so it stays readable: the name when one project is picked, "name (project)" for All projects.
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
    p.put("label", filter === "" ? r.get("name") + " (" + r.get("project") + ")" : "" + r.get("name"));
    choices.push(p);
}
return choices;
