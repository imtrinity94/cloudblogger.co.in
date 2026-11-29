// CloudBlogger - Windows - Build Cloudbase-Init Template
// Step 3: Shut down and clone to template
// in:  vm, templateName, templateFolder, buildLog
// out: template, buildLog
var tag = "[CloudBlogger][Build Cloudbase-Init Template] ";
if (vm.runtime.powerState.value == "poweredOn") {
    System.log(tag + "Shutting down " + vm.name);
    vm.shutdownGuest();
}
var deadline = new Date().getTime() + 10 * 60000;
while (vm.runtime.powerState.value != "poweredOff" && new Date().getTime() < deadline) {
    System.sleep(5000);
}
if (vm.runtime.powerState.value != "poweredOff") throw tag + vm.name + " did not power off within 10 minutes";

var loc = new VcVirtualMachineRelocateSpec();
loc.datastore = vm.datastore[0];
loc.pool = vm.resourcePool;
var spec = new VcVirtualMachineCloneSpec();
spec.location = loc;
spec.template = true;
spec.powerOn = false;
var folder = templateFolder ? templateFolder : vm.parent;
System.log(tag + "Cloning " + vm.name + " to template " + templateName + " in folder " + folder.name);
var task = vm.cloneVM_Task(folder, templateName, spec);
var cloneDeadline = new Date().getTime() + 30 * 60000;
while ((task.info.state.value == "running" || task.info.state.value == "queued") && new Date().getTime() < cloneDeadline) {
    System.sleep(5000);
}
if (task.info.state.value != "success") throw tag + "clone ended in " + task.info.state.value + " " + (task.info.error ? task.info.error.localizedMessage : "");
template = task.info.result;
var line = "template " + template.name + " " + template.id + " uuid=" + template.config.uuid + " instanceUuid=" + template.config.instanceUuid;
buildLog += "\n--- clone ---\n" + line + "\n";
System.log(tag + line);
