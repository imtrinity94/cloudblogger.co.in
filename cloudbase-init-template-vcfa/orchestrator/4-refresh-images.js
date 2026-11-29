// CloudBlogger - Windows - Build Cloudbase-Init Template
// Step 4: Refresh VCF Automation images (runs with the rights of the user running the workflow)
// in:  refreshImages, buildLog
// out: imageRefreshStatus, buildLog
var tag = "[CloudBlogger][Build Cloudbase-Init Template] ";
if (!refreshImages) {
    imageRefreshStatus = "skipped";
} else {
    try {
        var rc = VraHostManager.defaultHostData.createRestClient();
        var resp = rc.execute(rc.createRequest("GET", "/iaas/api/cloud-accounts-vsphere?apiVersion=2021-07-15", null));
        if (resp.statusCode != 200) throw "listing vSphere cloud accounts returned " + resp.statusCode;
        var accounts = JSON.parse(resp.contentAsString).content;
        var done = [];
        for (var i = 0; i < accounts.length; i++) {
            var r = rc.execute(rc.createRequest("POST", "/iaas/api/cloud-accounts-vsphere/" + accounts[i].id + "/private-image-enumeration?apiVersion=2021-07-15", "{}"));
            done.push(accounts[i].name + "=" + r.statusCode);
        }
        imageRefreshStatus = "enumeration started: " + done.join(", ");
    } catch (e) {
        imageRefreshStatus = "not started (" + e + "). Sync images on the vSphere cloud account in VCF Automation, or wait for the next data collection.";
        System.warn(tag + imageRefreshStatus);
    }
}
buildLog += "\n--- images ---\n" + imageRefreshStatus + "\n";
System.log(tag + "Images: " + imageRefreshStatus);
