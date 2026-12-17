/**
 * com.sandbox.deployments/getProjectNames
 * Value list of the projectName dropdown: project names, sorted, with an empty first entry meaning all projects.
 * @return {Array/string}
 */
var LOG = "[LAB][getProjectNames] ";
var names = [];
var client = VraHostManager.defaultHostData.createRestClient();
var paths = ["/project-service/api/projects?size=1000", "/iaas/api/projects?$top=1000"];
for (var p = 0; p < paths.length; p++) {
    try {
        var resp = client.execute(client.createRequest("GET", paths[p], null));
        if (resp.statusCode >= 300) {
            throw "HTTP " + resp.statusCode;
        }
        var list = JSON.parse("" + resp.contentAsString).content || [];
        for (var i = 0; i < list.length; i++) {
            names.push("" + list[i].name);
        }
        break;
    } catch (e) {
        System.warn(LOG + "Could not read projects from " + paths[p] + ": " + e);
    }
}
names.sort(function (a, b) {
    var x = a.toLowerCase();
    var y = b.toLowerCase();
    return x < y ? -1 : (x > y ? 1 : 0);
});
names.unshift("");
return names;
