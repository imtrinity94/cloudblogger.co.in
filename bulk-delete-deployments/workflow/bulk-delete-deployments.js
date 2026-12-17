/**
 * Workflow "Bulk Delete Deployments" (folder LAB/Deployments), 1.2.5
 * Script of its only step, "Delete selected deployments".
 *
 * Inputs:
 *   projectName       string        optional project filter for the deployment list (form only)
 *   deploymentIds     Array/string  ids moved to the right box of the Dual List (value list com.sandbox.deployments/getDeploymentChoices)
 *   dryRun            boolean       default true: only log what would be deleted
 *   confirmDelete     boolean       default false: must be true for a real delete
 *   waitForCompletion boolean       default true: poll the delete requests until they finish
 *   timeoutMin        number        default 30: how long to wait
 * Outputs:
 *   deletedNames  Array/string
 *   failedNames   Array/string
 *   summary       string
 */
var LOG = "[LAB][Bulk Delete Deployments] ";
deletedNames = [];
failedNames = [];

var ids = deploymentIds || [];
if (ids.length === 0) {
    throw LOG + "No deployment is selected";
}

// Deployments the running user can see, by id (also gives the names for logging)
var mod = System.getModule("com.sandbox.deployments");
var visible = {};
var all = mod.getDeploymentsGrid("");
for (var a = 0; a < all.length; a++) {
    visible["" + all[a].get("id")] = { name: "" + all[a].get("name"), project: "" + all[a].get("project") };
}

var selected = [];
var seen = {};
for (var i = 0; i < ids.length; i++) {
    var id = ("" + ids[i]).replace(/^\s+|\s+$/g, "");
    if (!id || seen[id]) {
        continue;
    }
    seen[id] = true;
    if (!visible[id]) {
        failedNames.push(id + ": not found or not visible to the running user");
        System.warn(LOG + "Skipping " + id + ": not found or not visible");
        continue;
    }
    selected.push({ id: id, name: visible[id].name, project: visible[id].project });
}
System.log(LOG + selected.length + " deployment(s) selected" + (projectName && projectName !== "*" ? " (project filter " + projectName + ")" : ""));
for (var s = 0; s < selected.length; s++) {
    System.log(LOG + " - " + selected[s].name + " [" + selected[s].project + "] " + selected[s].id);
}

if (dryRun !== false) {
    for (var d = 0; d < selected.length; d++) {
        deletedNames.push(selected[d].name);
    }
    summary = "Dry run: " + selected.length + " deployment(s) would be deleted, nothing changed" + (failedNames.length > 0 ? "; " + failedNames.length + " not found" : "");
    System.log(LOG + summary);
} else {
    if (confirmDelete !== true) {
        throw LOG + "confirmDelete must be true to delete (dryRun is false)";
    }
    var pending = [];
    for (var k = 0; k < selected.length; k++) {
        try {
            selected[k].requestId = mod.deleteDeployment(selected[k].id, "Bulk delete from vRO");
            pending.push(selected[k]);
        } catch (e) {
            failedNames.push(selected[k].name + ": " + e);
            System.error(LOG + "Submit failed for " + selected[k].name + ": " + e);
        }
    }

    if (waitForCompletion === false) {
        for (var q = 0; q < pending.length; q++) {
            deletedNames.push(pending[q].name);
        }
        System.log(LOG + "Not waiting; " + pending.length + " delete request(s) submitted");
    } else {
        var client = VraHostManager.defaultHostData.createRestClient();
        var minutes = (timeoutMin && timeoutMin > 0) ? timeoutMin : 30;
        var deadline = new Date().getTime() + minutes * 60000;
        var open = pending;
        while (open.length > 0) {
            var still = [];
            for (var o = 0; o < open.length; o++) {
                var item = open[o];
                if (!item.requestId) {
                    deletedNames.push(item.name);
                    continue;
                }
                var st = "";
                try {
                    var resp = client.execute(client.createRequest("GET", "/deployment/api/requests/" + item.requestId, null));
                    if (resp.statusCode < 300) {
                        st = "" + JSON.parse("" + resp.contentAsString).status;
                    } else {
                        System.warn(LOG + "Request " + item.requestId + " read HTTP " + resp.statusCode);
                    }
                } catch (pe) {
                    System.warn(LOG + "Request " + item.requestId + " read failed: " + pe);
                }
                if (st === "SUCCESSFUL") {
                    deletedNames.push(item.name);
                    System.log(LOG + "Deleted " + item.name);
                } else if (st === "FAILED" || st === "ABORTED" || st === "CANCELLED" || st === "APPROVAL_REJECTED") {
                    failedNames.push(item.name + ": request " + st);
                    System.error(LOG + "Delete of " + item.name + " ended " + st);
                } else {
                    still.push(item);
                }
            }
            open = still;
            if (open.length === 0) {
                break;
            }
            if (new Date().getTime() > deadline) {
                for (var t = 0; t < open.length; t++) {
                    failedNames.push(open[t].name + ": not finished after " + minutes + " min");
                }
                System.error(LOG + open.length + " delete request(s) not finished after " + minutes + " min");
                break;
            }
            System.sleep(10000);
        }
    }
    summary = "Deleted " + deletedNames.length + ", failed " + failedNames.length + " of " + ids.length + " selected deployment(s)";
    System.log(LOG + summary);
    if (failedNames.length > 0) {
        throw LOG + summary + ": " + failedNames.join("; ");
    }
}
