/*
 * Workflow : LAB - EBS - CompProv Post - Prepare Windows Disks
 * Folder   : LAB/02 Subscriptions/Storage
 * Input    : inputProperties (Properties) - EBS payload from Compute Post Provision
 *
 * For the cloud template "LAB - Windows - Boot and Data Disks". This workflow:
 *   1. finds the VM by instanceUUID and waits for the vSphere customization spec (sysprep)
 *   2. runs LAB/Scripts/lab-windows-prepare-disks.ps1 through "Guest OS Script Engine". The script
 *      extends C: and brings the data disks online, and needs no input
 *   3. tries again, up to 3 times, when the guest rejects the logon right after sysprep
 *
 * Guest login from config element LAB/Windows/LAB_WindowsGuest (guestUsername, guestPassword).
 * Plain ES5.1 - no arrow functions, let/const or template strings.
 */

var LOG_PREFIX = "[LAB][PrepareWindowsDisks] ";

var CONFIG_CATEGORY = "LAB/Windows";
var CONFIG_NAME = "LAB_WindowsGuest";
var SCRIPT_CATEGORY = "LAB/Scripts";
var SCRIPT_NAME = "lab-windows-prepare-disks.ps1";
var SCRIPT_ENGINE_WORKFLOW_ID = "83a44b2f-24fa-40cc-b786-a805ba7e3f89"; // Guest OS Script Engine

var FIND_VM_TIMEOUT_MIN = 5;
var CUSTOMIZATION_TIMEOUT_MIN = 30;
var RUN_TIMEOUT_MIN = 15;
var SCRIPT_TIMEOUT_SEC = 600;
var RUN_ATTEMPTS = 3;
var POLL_SEC = 15;

// ------------------------------------------------------------------ helpers

function now() {
    return new Date().getTime();
}

function getConfigElement(categoryPath, name) {
    var category = Server.getConfigurationElementCategoryWithPath(categoryPath);
    if (!category) {
        throw "Config element folder not found: " + categoryPath;
    }
    var elements = category.configurationElements;
    for (var i = 0; i < elements.length; i++) {
        if (elements[i].name === name) {
            return elements[i];
        }
    }
    throw "Config element not found: " + categoryPath + "/" + name;
}

function getConfigValue(element, key, required) {
    var attribute = element.getAttributeWithKey(key);
    var value = attribute ? attribute.value : null;
    if (required && (value === null || value === undefined || value === "")) {
        throw "Config element " + element.name + " is missing attribute: " + key;
    }
    return value;
}

function getResourceElement(categoryPath, name) {
    var category = Server.getResourceElementCategoryWithPath(categoryPath);
    if (!category) {
        throw "Resource element folder not found: " + categoryPath;
    }
    var elements = category.resourceElements;
    for (var i = 0; i < elements.length; i++) {
        if (elements[i].name === name) {
            return elements[i];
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
    // Only look at the vCenter named in the payload; other registered vCenters may be unreachable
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

function findVm(props) {
    var names = props.get("resourceNames");
    var vmName = (names && names.length > 0) ? names[0] : null;
    var instanceUuid = getCustomProperty(props, "instanceUUID", null);
    var vcUuid = getCustomProperty(props, "vcUuid", null);
    if (!instanceUuid || !vcUuid) {
        throw "EBS payload has no instanceUUID / vcUuid for " + vmName;
    }

    var deadline = now() + FIND_VM_TIMEOUT_MIN * 60000;
    while (now() < deadline) {
        var conn = getVcConnection(vcUuid);
        if (conn) {
            var vm = conn.searchIndex.findByUuid(null, instanceUuid, true, true);
            if (vm) {
                return vm;
            }
            System.log(LOG_PREFIX + "VM " + vmName + " (" + instanceUuid + ") not found yet, retrying");
        } else {
            System.warn(LOG_PREFIX + "vCenter " + vcUuid + " not reachable from vRO yet, retrying");
        }
        System.sleep(POLL_SEC * 1000);
    }
    throw "VM " + vmName + " (" + instanceUuid + ") not found on vCenter " + vcUuid + " after " + FIND_VM_TIMEOUT_MIN + " min";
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
            throw "vSphere guest customization FAILED on " + vm.name + " - check the customization spec";
        }
        if (queryVmEvents(vm, ["CustomizationSucceeded"]).length > 0) {
            System.log(LOG_PREFIX + "Guest customization succeeded on " + vm.name);
            return;
        }
        System.log(LOG_PREFIX + "Waiting for guest customization (sysprep) on " + vm.name);
        System.sleep(POLL_SEC * 1000);
    }
    throw "Timed out after " + CUSTOMIZATION_TIMEOUT_MIN + " min waiting for guest customization on " + vm.name;
}

function runScriptEngine(params) {
    var workflow = Server.getWorkflowWithId(SCRIPT_ENGINE_WORKFLOW_ID);
    if (!workflow) {
        throw "Workflow not found: " + SCRIPT_ENGINE_WORKFLOW_ID + " (Guest OS Script Engine)";
    }
    var token = workflow.execute(params);
    var deadline = now() + RUN_TIMEOUT_MIN * 60000;
    while (token.state === "running" || token.state === "waiting-signal" || token.state === "waiting") {
        if (now() > deadline) {
            throw "Guest OS Script Engine did not finish within " + RUN_TIMEOUT_MIN + " min (token " + token.id + ")";
        }
        System.sleep(5000);
    }
    return token;
}

function parseResult(output) {
    var match = /LAB_RESULT=(\d+)/.exec(output || "");
    return match ? match[1] : null;
}

// --------------------------------------------------------------------- main

var config = getConfigElement(CONFIG_CATEGORY, CONFIG_NAME);
var vm = findVm(inputProperties);
System.log(LOG_PREFIX + "Target VM: " + vm.name);
waitForCustomization(vm);

var params = new Properties();
params.put("scriptType", "powershell");
params.put("vm", vm);
params.put("vmUsername", getConfigValue(config, "guestUsername", true));
params.put("vmPassword", getConfigValue(config, "guestPassword", true));
params.put("resourceElement", getResourceElement(SCRIPT_CATEGORY, SCRIPT_NAME));
params.put("scriptVariables", new Properties());
params.put("toolsErrorRetryMax", "10");
params.put("debug", false);
params.put("scriptTimeoutSec", SCRIPT_TIMEOUT_SEC);

var result = null;
var output = "";
var lastError = "";
for (var attempt = 1; attempt <= RUN_ATTEMPTS; attempt++) {
    System.log(LOG_PREFIX + "Running " + SCRIPT_NAME + " in " + vm.name + ", attempt " + attempt + " of " + RUN_ATTEMPTS);
    var token = runScriptEngine(params);
    if (token.state === "completed") {
        output = token.getOutputParameters().get("scriptOutputTextOut") || "";
        result = parseResult(output);
        if (result !== null) {
            break;
        }
        lastError = "no LAB_RESULT line in the script output";
    } else {
        lastError = "Guest OS Script Engine ended " + token.state + ": " + token.exception;
    }
    // Right after sysprep the guest can still reject logons for a short while; the script is safe to re-run
    System.warn(LOG_PREFIX + "Attempt " + attempt + " failed: " + lastError);
    System.sleep(30000);
}

System.log(LOG_PREFIX + "Guest script output:\n" + output);
if (result !== "0") {
    throw "Disk script on " + vm.name + " failed after " + RUN_ATTEMPTS + " attempts: " + lastError;
}
System.log(LOG_PREFIX + "Disk script finished on " + vm.name);
