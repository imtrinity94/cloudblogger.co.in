/*
 * Workflow : LAB - EBS - CompProv Post - Attach Multi-Writer Disk
 * Folder   : LAB/02 Subscriptions/Storage
 * Input    : inputProperties (Properties) - EBS payload from Compute Post Provision (node B)
 *
 * Node B custom properties (set by the cloud template):
 *   labSharedDiskRole  secondary   - anything else and the workflow does nothing
 *   labSharedDiskPeer  <node A VM name>
 *   labSharedDiskUnit  SCSI unit of the shared disk on controller 1 (default 0)
 *   labSharedDiskOs    windows (default) or linux
 *
 * windows: waits for sysprep, preps the guests through VMware Tools with the Guest OS Script Engine workflow.
 *   Config element LAB/Storage/LAB_MultiWriterDisk: guestUsername, guestPassword (SecureString), scriptCategory, scriptName
 * linux: no guest login. Waits until cloud-init on both nodes sets guestinfo.lab.gfs2.status to "4/4 prepared ...",
 *   checks that no other VM uses either node's IP address, writes the cluster members ("hostA ipA hostB ipB")
 *   to guestinfo.lab.gfs2.nodes on both VMs (corosync.conf is built from it at boot), and after power on waits
 *   until lab-gfs2.service reports "ready ..." (GFS2 formatted on node A and mounted on both).
 *
 * 1.3.0: linux path publishes the cluster members through guestinfo and stops on duplicate IP addresses.
 *
 * Plain ES5.1.
 */

var LOG_PREFIX = "[LAB][AttachMultiWriterDisk] ";
var CONFIG_CATEGORY = "LAB/Storage";
var CONFIG_NAME = "LAB_MultiWriterDisk";
var SCRIPT_ENGINE_WORKFLOW_ID = "83a44b2f-24fa-40cc-b786-a805ba7e3f89"; // Guest OS Script Engine
var SHARED_BUS = 1;
var FIND_VM_TIMEOUT_MIN = 5;
var CUSTOMIZATION_TIMEOUT_MIN = 30;
var POWER_TIMEOUT_MIN = 10;
var RUN_TIMEOUT_MIN = 15;
var RUN_ATTEMPTS = 3;
var POLL_SEC = 15;
var LINUX_STATUS_KEY = "guestinfo.lab.gfs2.status";
var LINUX_PREPARED_TIMEOUT_MIN = 40;
var LINUX_READY_TIMEOUT_MIN = 20;
var LINUX_NODES_KEY = "guestinfo.lab.gfs2.nodes";

// ------------------------------------------------------------------ helpers

function now() {
    return new Date().getTime();
}

function getConfigElement(categoryPath, name) {
    var category = Server.getConfigurationElementCategoryWithPath(categoryPath);
    if (!category) {
        throw "Config element folder not found: " + categoryPath;
    }
    for (var i = 0; i < category.configurationElements.length; i++) {
        if (category.configurationElements[i].name === name) {
            return category.configurationElements[i];
        }
    }
    throw "Config element not found: " + categoryPath + "/" + name;
}

function getConfigValue(element, key) {
    var attribute = element.getAttributeWithKey(key);
    if (!attribute || attribute.value === null || attribute.value === "") {
        throw "Config element " + element.name + " is missing attribute: " + key;
    }
    return attribute.value;
}

function getResourceElement(categoryPath, name) {
    var category = Server.getResourceElementCategoryWithPath(categoryPath);
    if (!category) {
        throw "Resource element folder not found: " + categoryPath;
    }
    for (var i = 0; i < category.resourceElements.length; i++) {
        if (category.resourceElements[i].name === name) {
            return category.resourceElements[i];
        }
    }
    throw "Resource element not found: " + categoryPath + "/" + name;
}

function getCustomProperty(props, key, fallback) {
    var customProperties = props.get("customProperties");
    if (!customProperties) {
        return fallback;
    }
    var value = customProperties.get(key);
    if (value === null || value === undefined || value === "") {
        return fallback;
    }
    return value;
}

function getVcConnection(vcUuid) {
    var conns = VcPlugin.allSdkConnections;
    for (var i = 0; i < conns.length; i++) {
        try {
            if (conns[i].about && conns[i].about.instanceUuid === vcUuid) {
                return conns[i];
            }
        } catch (e) {
            // unreachable connection, skip it
        }
    }
    return null;
}

function findVmByUuid(conn, instanceUuid, vmName) {
    var deadline = now() + FIND_VM_TIMEOUT_MIN * 60000;
    while (now() < deadline) {
        var vm = conn.searchIndex.findByUuid(null, instanceUuid, true, true);
        if (vm) {
            return vm;
        }
        System.log(LOG_PREFIX + "VM " + vmName + " not found yet, retrying");
        System.sleep(POLL_SEC * 1000);
    }
    throw "VM " + vmName + " (" + instanceUuid + ") not found after " + FIND_VM_TIMEOUT_MIN + " min";
}

function findVmByName(conn, vmName) {
    var vms = conn.getAllVirtualMachines(null, "xpath:name='" + vmName + "'");
    if (vms.length !== 1) {
        throw "Expected one VM named " + vmName + ", found " + vms.length;
    }
    return vms[0];
}

function queryVmEvents(vm, eventTypeIds) {
    var spec = new VcEventFilterSpec();
    spec.entity = new VcEventFilterSpecByEntity();
    spec.entity.entity = vm.reference;
    spec.entity.recursion = VcEventFilterSpecRecursionOption.self;
    spec.eventTypeId = eventTypeIds;
    var events = vm.sdkConnection.eventManager.queryEvents(spec);
    return events ? events : [];
}

function waitForCustomization(vm) {
    var deadline = now() + CUSTOMIZATION_TIMEOUT_MIN * 60000;
    while (now() < deadline) {
        if (queryVmEvents(vm, ["CustomizationFailed"]).length > 0) {
            throw "vSphere guest customization FAILED on " + vm.name;
        }
        if (queryVmEvents(vm, ["CustomizationSucceeded"]).length > 0) {
            System.log(LOG_PREFIX + "Guest customization succeeded on " + vm.name);
            return;
        }
        System.log(LOG_PREFIX + "Waiting for guest customization (sysprep) on " + vm.name);
        System.sleep(POLL_SEC * 1000);
    }
    throw "Timed out waiting for guest customization on " + vm.name;
}

function getGuestInfo(vm, key) {
    var extraConfig = vm.config.extraConfig || [];
    for (var i = 0; i < extraConfig.length; i++) {
        if (extraConfig[i].key === key) {
            return String(extraConfig[i].value);
        }
    }
    return "";
}

function waitForGuestStatus(vm, prefix, timeoutMin) {
    // Polls the guestinfo status line set in the guest until it starts with prefix; a FAILED line stops the wait
    var deadline = now() + timeoutMin * 60000;
    var last = "";
    while (now() < deadline) {
        var status = getGuestInfo(vm, LINUX_STATUS_KEY);
        if (status !== last) {
            System.log(LOG_PREFIX + vm.name + " status: " + status);
            last = status;
        }
        if (status.indexOf(prefix) === 0) {
            return status;
        }
        if (status.indexOf("FAILED") !== -1) {
            throw vm.name + " reported: " + status;
        }
        System.sleep(POLL_SEC * 1000);
    }
    throw "Timed out after " + timeoutMin + " min waiting for " + vm.name + " status [" + prefix + "...], last: " + last;
}

function getGuestIpv4(vm) {
    // First IPv4 address reported by VMware Tools, ignoring link-local addresses
    var nets = (vm.guest && vm.guest.net) ? vm.guest.net : [];
    for (var i = 0; i < nets.length; i++) {
        var ips = nets[i].ipAddress || [];
        for (var j = 0; j < ips.length; j++) {
            var ip = String(ips[j]);
            if (/^\d+\.\d+\.\d+\.\d+$/.test(ip) && ip.indexOf("169.254.") !== 0) {
                return ip;
            }
        }
    }
    return "";
}

function checkIpNotInUse(conn, ip, nodes) {
    // Stops when another VM in vCenter reports the same IP address (a duplicate breaks DNS and the cluster traffic)
    var vms = conn.searchIndex.findAllByIp(null, ip, true) || [];
    for (var i = 0; i < vms.length; i++) {
        var other = vms[i];
        var isNode = false;
        for (var j = 0; j < nodes.length; j++) {
            if (other.id === nodes[j].id) {
                isNode = true;
            }
        }
        if (!isNode) {
            throw "IP address " + ip + " is also used by VM " + other.name + ". Pick free addresses (check IPAM) and redeploy.";
        }
    }
}

function setGuestInfo(vm, key, value) {
    var option = new VcOptionValue();
    option.key = key;
    option.value = value;
    var spec = new VcVirtualMachineConfigSpec();
    spec.extraConfig = [option];
    waitTask(vm.reconfigVM_Task(spec), key + " on " + vm.name);
}

function waitTask(task, what) {
    System.getModule("com.vmware.library.vc.basic").vim3WaitTaskEnd(task, false, 2);
    System.log(LOG_PREFIX + what + " done");
}

function runGuestSteps(vm, steps, guestUsername, guestPassword, scriptElement) {
    var workflow = Server.getWorkflowWithId(SCRIPT_ENGINE_WORKFLOW_ID);
    if (!workflow) {
        throw "Workflow not found: " + SCRIPT_ENGINE_WORKFLOW_ID + " (Guest OS Script Engine)";
    }
    var scriptVariables = new Properties();
    scriptVariables.put("LAB_MODES", steps);
    var params = new Properties();
    params.put("scriptType", "powershell");
    params.put("vm", vm);
    params.put("vmUsername", guestUsername);
    params.put("vmPassword", guestPassword);
    params.put("resourceElement", scriptElement);
    params.put("scriptVariables", scriptVariables);
    params.put("toolsErrorRetryMax", "10");
    params.put("debug", false);

    var lastError = "";
    for (var attempt = 1; attempt <= RUN_ATTEMPTS; attempt++) {
        System.log(LOG_PREFIX + "Guest steps [" + steps + "] on " + vm.name + ", attempt " + attempt);
        var token = workflow.execute(params);
        var deadline = now() + RUN_TIMEOUT_MIN * 60000;
        while (token.state === "running" || token.state === "waiting-signal" || token.state === "waiting") {
            if (now() > deadline) {
                throw "Guest script on " + vm.name + " did not finish within " + RUN_TIMEOUT_MIN + " min";
            }
            System.sleep(5000);
        }
        if (token.state === "completed") {
            var output = token.getOutputParameters().get("scriptOutputTextOut") || "";
            System.log(LOG_PREFIX + vm.name + " guest output:\n" + output);
            if (output.indexOf("LAB_RESULT=0") !== -1) {
                return output;
            }
            lastError = "script did not report LAB_RESULT=0";
        } else {
            lastError = "Guest OS Script Engine ended " + token.state + ": " + token.exception;
        }
        System.warn(LOG_PREFIX + "Attempt " + attempt + " failed: " + lastError);
        System.sleep(30000);
    }
    throw "Guest steps [" + steps + "] failed on " + vm.name + ": " + lastError;
}

function shutdownAndWait(vm) {
    if (vm.runtime.powerState.value === "poweredOff") {
        return;
    }
    System.log(LOG_PREFIX + "Shutting down guest on " + vm.name);
    try {
        vm.shutdownGuest();
    } catch (e) {
        System.warn(LOG_PREFIX + "Guest shutdown failed on " + vm.name + " (" + e + "), powering off");
        waitTask(vm.powerOffVM_Task(), "Power off " + vm.name);
        return;
    }
    var deadline = now() + POWER_TIMEOUT_MIN * 60000;
    while (vm.runtime.powerState.value !== "poweredOff") {
        if (now() > deadline) {
            System.warn(LOG_PREFIX + vm.name + " still on after " + POWER_TIMEOUT_MIN + " min, powering off");
            waitTask(vm.powerOffVM_Task(), "Power off " + vm.name);
            return;
        }
        System.sleep(5000);
    }
    System.log(LOG_PREFIX + vm.name + " is powered off");
}

function isScsiController(device) {
    // The abstract VcVirtualSCSIController does not match instanceof in vRO; SCSI controllers are the devices with sharedBus
    return device.sharedBus !== undefined && device.sharedBus !== null && device.busNumber !== undefined;
}

function getController(vm, busNumber) {
    var devices = vm.config.hardware.device;
    for (var i = 0; i < devices.length; i++) {
        if (isScsiController(devices[i]) && devices[i].busNumber === busNumber) {
            return devices[i];
        }
    }
    return null;
}

function getDiskAt(vm, controllerKey, unitNumber) {
    var devices = vm.config.hardware.device;
    for (var i = 0; i < devices.length; i++) {
        if (devices[i] instanceof VcVirtualDisk && devices[i].controllerKey === controllerKey && devices[i].unitNumber === unitNumber) {
            return devices[i];
        }
    }
    return null;
}

function newControllerLike(source) {
    var ctrl;
    if (source instanceof VcVirtualLsiLogicSASController) {
        ctrl = new VcVirtualLsiLogicSASController();
    } else if (source instanceof VcVirtualLsiLogicController) {
        ctrl = new VcVirtualLsiLogicController();
    } else {
        ctrl = new VcParaVirtualSCSIController();
    }
    ctrl.key = -101;
    ctrl.busNumber = SHARED_BUS;
    ctrl.sharedBus = VcVirtualSCSISharing.noSharing;
    return ctrl;
}

function reconfigure(vm, deviceChanges, what) {
    var spec = new VcVirtualMachineConfigSpec();
    spec.deviceChange = deviceChanges;
    waitTask(vm.reconfigVM_Task(spec), what);
}

function addAntiAffinityRule(vmA, vmB) {
    var cluster = vmA.runtime.host.parent;
    var ruleName = "LAB-MultiWriter-" + vmA.name + "-" + vmB.name;
    var rules = cluster.configurationEx.rule || [];
    for (var i = 0; i < rules.length; i++) {
        if (rules[i].name === ruleName) {
            System.log(LOG_PREFIX + "Anti-affinity rule " + ruleName + " already exists");
            return;
        }
    }
    var rule = new VcClusterAntiAffinityRuleSpec();
    rule.name = ruleName;
    rule.enabled = true;
    rule.mandatory = true;
    rule.vm = [vmA, vmB];
    var ruleSpec = new VcClusterRuleSpec();
    ruleSpec.operation = VcArrayUpdateOperation.add;
    ruleSpec.info = rule;
    var spec = new VcClusterConfigSpecEx();
    spec.rulesSpec = [ruleSpec];
    waitTask(cluster.reconfigureComputeResource_Task(spec, true), "Anti-affinity rule " + ruleName + " on " + cluster.name);
}

function powerOnAndWait(vm) {
    if (vm.runtime.powerState.value !== "poweredOn") {
        waitTask(vm.powerOnVM_Task(null), "Power on " + vm.name);
    }
    var deadline = now() + POWER_TIMEOUT_MIN * 60000;
    while (!vm.guest || vm.guest.toolsRunningStatus !== "guestToolsRunning") {
        if (now() > deadline) {
            throw "VMware Tools not running on " + vm.name + " after " + POWER_TIMEOUT_MIN + " min";
        }
        System.sleep(POLL_SEC * 1000);
    }
    System.log(LOG_PREFIX + vm.name + " is up (host " + vm.runtime.host.name + ")");
}

// --------------------------------------------------------------------- main

var role = getCustomProperty(inputProperties, "labSharedDiskRole", "");
if (role !== "secondary") {
    System.log(LOG_PREFIX + "labSharedDiskRole is [" + role + "], nothing to do");
} else {
    var peerName = getCustomProperty(inputProperties, "labSharedDiskPeer", null);
    var unitNumber = parseInt(getCustomProperty(inputProperties, "labSharedDiskUnit", "0"), 10);
    var instanceUuid = getCustomProperty(inputProperties, "instanceUUID", null);
    var vcUuid = getCustomProperty(inputProperties, "vcUuid", null);
    var names = inputProperties.get("resourceNames");
    var nodeBName = (names && names.length > 0) ? names[0] : "node B";
    if (!peerName || !instanceUuid || !vcUuid) {
        throw "Payload is missing labSharedDiskPeer / instanceUUID / vcUuid for " + nodeBName;
    }

    var guestOs = String(getCustomProperty(inputProperties, "labSharedDiskOs", "windows")).toLowerCase();
    if (guestOs !== "windows" && guestOs !== "linux") {
        throw "labSharedDiskOs must be windows or linux, got " + guestOs;
    }
    var guestUsername = null;
    var guestPassword = null;
    var scriptElement = null;
    if (guestOs === "windows") {
        var config = getConfigElement(CONFIG_CATEGORY, CONFIG_NAME);
        guestUsername = getConfigValue(config, "guestUsername");
        guestPassword = getConfigValue(config, "guestPassword");
        scriptElement = getResourceElement(getConfigValue(config, "scriptCategory"), getConfigValue(config, "scriptName"));
    }

    var conn = getVcConnection(vcUuid);
    if (!conn) {
        throw "vCenter " + vcUuid + " is not reachable from vRO";
    }
    var nodeB = findVmByUuid(conn, instanceUuid, nodeBName);
    var nodeA = findVmByName(conn, peerName);
    System.log(LOG_PREFIX + "Node A: " + nodeA.name + " | Node B: " + nodeB.name + " | shared disk SCSI " + SHARED_BUS + ":" + unitNumber + " | guest OS " + guestOs);

    // Shared disk on node A
    var ctrlA = getController(nodeA, SHARED_BUS);
    if (!ctrlA) {
        throw nodeA.name + " has no SCSI controller " + SHARED_BUS;
    }
    var diskA = getDiskAt(nodeA, ctrlA.key, unitNumber);
    if (!diskA) {
        throw nodeA.name + " has no disk at SCSI " + SHARED_BUS + ":" + unitNumber;
    }
    var vmdkPath = diskA.backing.fileName;
    System.log(LOG_PREFIX + "Shared VMDK: " + vmdkPath + " (" + Math.round(diskA.capacityInKB / 1048576) + " GB, sharing " + diskA.backing.sharing + ")");

    if (guestOs === "windows") {
        // Guest prep while both run: format on A, stop B auto-mounting new disks
        waitForCustomization(nodeA);
        waitForCustomization(nodeB);
        runGuestSteps(nodeA, "init", guestUsername, guestPassword, scriptElement);
        runGuestSteps(nodeB, "sanpolicy", guestUsername, guestPassword, scriptElement);
    } else {
        // cloud-init installs corosync, dlm and gfs2-utils; GFS2 is created after the disk is shared
        waitForGuestStatus(nodeA, "4/4 prepared", LINUX_PREPARED_TIMEOUT_MIN);
        waitForGuestStatus(nodeB, "4/4 prepared", LINUX_PREPARED_TIMEOUT_MIN);
        var ipA = getGuestIpv4(nodeA);
        var ipB = getGuestIpv4(nodeB);
        var hostA = nodeA.guest.hostName ? String(nodeA.guest.hostName).split(".")[0] : nodeA.name;
        var hostB = nodeB.guest.hostName ? String(nodeB.guest.hostName).split(".")[0] : nodeB.name;
        if (!ipA || !ipB) {
            throw "No IPv4 address reported by VMware Tools: " + nodeA.name + " [" + ipA + "], " + nodeB.name + " [" + ipB + "]";
        }
        checkIpNotInUse(conn, ipA, [nodeA, nodeB]);
        checkIpNotInUse(conn, ipB, [nodeA, nodeB]);
        var clusterNodes = hostA + " " + ipA + " " + hostB + " " + ipB;
        System.log(LOG_PREFIX + "Cluster members: " + clusterNodes);
    }

    shutdownAndWait(nodeA);
    shutdownAndWait(nodeB);

    // Node A: set the existing disk to multi-writer, independent persistent
    if (diskA.backing.sharing !== "sharingMultiWriter" || diskA.backing.diskMode !== "independent_persistent") {
        diskA.backing.sharing = "sharingMultiWriter";
        diskA.backing.diskMode = "independent_persistent";
        var editA = new VcVirtualDeviceConfigSpec();
        editA.operation = VcVirtualDeviceConfigSpecOperation.edit;
        editA.device = diskA;
        reconfigure(nodeA, [editA], "Multi-writer on " + nodeA.name);
    }

    // Node B: same controller type on bus 1 if missing, then attach the same VMDK
    var changesB = [];
    var ctrlB = getController(nodeB, SHARED_BUS);
    var ctrlKeyB;
    if (ctrlB) {
        ctrlKeyB = ctrlB.key;
        if (getDiskAt(nodeB, ctrlKeyB, unitNumber)) {
            throw nodeB.name + " already has a disk at SCSI " + SHARED_BUS + ":" + unitNumber;
        }
    } else {
        var newCtrl = newControllerLike(ctrlA);
        var addCtrl = new VcVirtualDeviceConfigSpec();
        addCtrl.operation = VcVirtualDeviceConfigSpecOperation.add;
        addCtrl.device = newCtrl;
        changesB.push(addCtrl);
        ctrlKeyB = newCtrl.key;
    }
    var backing = new VcVirtualDiskFlatVer2BackingInfo();
    backing.fileName = vmdkPath;
    backing.diskMode = "independent_persistent";
    backing.sharing = "sharingMultiWriter";
    var diskB = new VcVirtualDisk();
    diskB.key = -102;
    diskB.controllerKey = ctrlKeyB;
    diskB.unitNumber = unitNumber;
    diskB.capacityInKB = diskA.capacityInKB;
    diskB.backing = backing;
    var addDisk = new VcVirtualDeviceConfigSpec();
    addDisk.operation = VcVirtualDeviceConfigSpecOperation.add;
    addDisk.device = diskB;
    changesB.push(addDisk);
    reconfigure(nodeB, changesB, "Attach shared VMDK to " + nodeB.name);

    addAntiAffinityRule(nodeA, nodeB);

    if (guestOs === "linux") {
        setGuestInfo(nodeA, LINUX_NODES_KEY, clusterNodes);
        setGuestInfo(nodeB, LINUX_NODES_KEY, clusterNodes);
    }

    powerOnAndWait(nodeA);
    powerOnAndWait(nodeB);
    if (guestOs === "linux") {
        var statusA = waitForGuestStatus(nodeA, "ready", LINUX_READY_TIMEOUT_MIN);
        var statusB = waitForGuestStatus(nodeB, "ready", LINUX_READY_TIMEOUT_MIN);
        System.log(LOG_PREFIX + "GFS2 ready | " + nodeA.name + ": " + statusA + " | " + nodeB.name + ": " + statusB);
    }
    System.log(LOG_PREFIX + "Multi-writer disk shared between " + nodeA.name + " and " + nodeB.name);
}
