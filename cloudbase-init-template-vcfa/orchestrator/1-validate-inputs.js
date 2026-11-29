// CloudBlogger - Windows - Build Cloudbase-Init Template
// Step 1: Validate inputs
// in:  vm, templateName, guestConfigPath, guestConfigName, scriptPath, scriptName, runScriptWorkflowId
// out: guestUsername, guestPassword, prepScript, buildLog
var tag = "[CloudBlogger][Build Cloudbase-Init Template] ";
if (!vm) throw tag + "vm is required";
if (!templateName) throw tag + "templateName is required";
if (vm.config.template) throw tag + vm.name + " is already a template";
if (vm.runtime.powerState.value != "poweredOn") throw tag + vm.name + " must be powered on";
if (vm.guest.toolsRunningStatus != "guestToolsRunning") throw tag + "VMware Tools are not running in " + vm.name;
if (VcPlugin.getAllVirtualMachines(null, "xpath:name='" + templateName + "'").length > 0) throw tag + "a VM or template named " + templateName + " already exists";

var cat = Server.getConfigurationElementCategoryWithPath(guestConfigPath);
var cfg = null;
if (cat) {
    for (var i = 0; i < cat.configurationElements.length; i++) {
        if (cat.configurationElements[i].name == guestConfigName) cfg = cat.configurationElements[i];
    }
}
if (!cfg) throw tag + "config element " + guestConfigPath + "/" + guestConfigName + " not found";
guestUsername = cfg.getAttributeWithKey("guestUsername").value;
guestPassword = cfg.getAttributeWithKey("guestPassword").value;
if (!guestUsername || !guestPassword) throw tag + "guestUsername or guestPassword is empty in " + guestConfigName;

var rcat = Server.getResourceElementCategoryWithPath(scriptPath);
prepScript = null;
if (rcat) {
    for (var j = 0; j < rcat.resourceElements.length; j++) {
        if (rcat.resourceElements[j].name == scriptName) prepScript = rcat.resourceElements[j];
    }
}
if (!prepScript) throw tag + "resource element " + scriptPath + "/" + scriptName + " not found";
if (!Server.getWorkflowWithId(runScriptWorkflowId)) throw tag + "workflow " + runScriptWorkflowId + " (Guest OS Script Engine) not found";

buildLog = "Builder: " + vm.name + " (" + vm.id + "), template: " + templateName + "\n";
System.log(tag + buildLog);
