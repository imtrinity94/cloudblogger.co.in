/**
 * com.sandbox.deployments/getDeploymentChoices
 * Value list of the deploymentIds multi-select: value = deployment id, label = "name | project | status | owner".
 * @param {string} projectName - optional project name filter; empty returns deployments of all projects
 * @return {Array/Properties}
 */
var rows = System.getModule("com.sandbox.deployments").getDeploymentsGrid(projectName);
var choices = [];
for (var i = 0; i < rows.length; i++) {
    var r = rows[i];
    var p = new Properties();
    p.put("value", "" + r.get("id"));
    p.put("label", r.get("name") + " | " + r.get("project") + " | " + r.get("status") + " | " + r.get("owner"));
    choices.push(p);
}
return choices;
