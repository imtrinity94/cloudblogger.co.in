/**
 * com.sandbox.deployments/getDeploymentsGrid
 * @param {string} projectName - optional project name filter; empty returns deployments of all projects
 * @return {Array/Properties} rows: select (false), name, project, status, owner, createdAt, id
 */
var LOG = "[LAB][getDeploymentsGrid] ";
var PAGE_SIZE = 200;
var MAX_PAGES = 50;
var client = VraHostManager.defaultHostData.createRestClient();

function getJson(path) {
    var resp = client.execute(client.createRequest("GET", path, null));
    if (resp.statusCode >= 300) {
        throw LOG + "GET " + path + " returned HTTP " + resp.statusCode;
    }
    return JSON.parse("" + resp.contentAsString);
}

// project id -> name (project-service works for project members, iaas needs more rights)
var projectNames = {};
var projectPaths = ["/project-service/api/projects?size=1000", "/iaas/api/projects?$top=1000"];
for (var pp = 0; pp < projectPaths.length; pp++) {
    try {
        var plist = getJson(projectPaths[pp]).content || [];
        for (var p = 0; p < plist.length; p++) {
            projectNames[plist[p].id] = plist[p].name;
        }
        break;
    } catch (pe) {
        System.warn(LOG + "Could not read project names from " + projectPaths[pp] + ": " + pe);
    }
}

var filter = projectName ? ("" + projectName).toLowerCase() : "";
var rows = [];
var page = 0;
var totalPages = 1;
while (page < totalPages && page < MAX_PAGES) {
    var body = getJson("/deployment/api/deployments?size=" + PAGE_SIZE + "&page=" + page + "&expandProject=true");
    totalPages = body.totalPages || 0;
    var list = body.content || [];
    for (var i = 0; i < list.length; i++) {
        var d = list[i];
        var proj = (d.project && d.project.name) ? d.project.name : (projectNames[d.projectId] || d.projectId || "");
        if (filter && ("" + proj).toLowerCase() !== filter) {
            continue;
        }
        var row = new Properties();
        row.put("select", false);
        row.put("name", d.name || "");
        row.put("project", proj);
        row.put("status", d.status || "");
        row.put("owner", d.ownedBy || d.createdBy || "");
        row.put("createdAt", d.createdAt || "");
        row.put("id", d.id);
        rows.push(row);
    }
    page++;
}
if (page >= MAX_PAGES && page < totalPages) {
    System.warn(LOG + "Stopped after " + MAX_PAGES + " pages; list is incomplete");
}

rows.sort(function (a, b) {
    var x = ("" + a.get("name")).toLowerCase();
    var y = ("" + b.get("name")).toLowerCase();
    return x < y ? -1 : (x > y ? 1 : 0);
});
System.log(LOG + rows.length + " deployment(s)" + (filter ? " in project " + projectName : ""));
return rows;
