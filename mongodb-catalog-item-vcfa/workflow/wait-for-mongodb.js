/*
 * Workflow  : LAB - EBS - CompProv Post - Wait for Database (Compute Post Provision, blocking)
 * Input     : inputProperties (Properties)   Output: databaseStatus (string)
 * Reads the VM setting guestinfo.mongodb.status, written by install-mongodb.sh in the VM:
 *   RUNNING <step> | DONE <summary> | FAILED <step>: <reason>
 */
var LOG_PREFIX = "[WaitForDatabase] ";
var STATUS_KEY = "guestinfo.mongodb.status";
var FIND_VM_TIMEOUT_MIN = 5;
var FIRST_STATUS_TIMEOUT_MIN = 20;
var TOTAL_TIMEOUT_MIN = 50;
var POLL_SEC = 15;

function now() {
    return new Date().getTime();
}

function getVcConnection(vcUuid) {
    // Only the vCenter named in the payload; other registered vCenters may be unreachable
    var connections = VcPlugin.allSdkConnections;
    for (var i = 0; i < connections.length; i++) {
        try {
            if (connections[i].about && connections[i].about.instanceUuid === vcUuid) {
                return connections[i];
            }
        } catch (e) {
            // unreachable connection, skip it
        }
    }
    return null;
}

function lookupVm(vcUuid, instanceUuid) {
    var connection = getVcConnection(vcUuid);
    return connection ? connection.searchIndex.findByUuid(null, instanceUuid, true, true) : null;
}

function readStatus(vm) {
    var options = vm.config ? vm.config.extraConfig : null;
    for (var i = 0; options && i < options.length; i++) {
        if (options[i].key === STATUS_KEY) {
            return String(options[i].value);
        }
    }
    return "";
}

var custom = inputProperties.get("customProperties");
var instanceUuid = custom ? custom.get("instanceUUID") : null;
var vcUuid = custom ? custom.get("vcUuid") : null;
if (!instanceUuid || !vcUuid) {
    throw LOG_PREFIX + "EBS payload has no instanceUUID / vcUuid";
}

var started = now();
var last = "";
var vmName = "";
var finished = false;
while (!finished) {
    var minutes = (now() - started) / 60000;
    // Look the VM up again on every round, so the settings are read fresh from vCenter
    var vm = lookupVm(vcUuid, instanceUuid);
    var current = last;
    if (vm) {
        if (vmName === "") {
            vmName = vm.name;
            System.log(LOG_PREFIX + "Waiting for the database on " + vmName);
        }
        current = readStatus(vm);
        if (current !== last) {
            System.log(LOG_PREFIX + vmName + ": " + current);
            last = current;
        }
    }
    if (vmName === "" && minutes > FIND_VM_TIMEOUT_MIN) {
        throw LOG_PREFIX + "VM " + instanceUuid + " not found on vCenter " + vcUuid;
    }
    if (current.indexOf("DONE") === 0) {
        finished = true;
    } else if (current.indexOf("FAILED") === 0) {
        throw LOG_PREFIX + "Database install failed on " + vmName + ". " + current + ". Log in the VM: /var/log/mongodb-setup.log";
    } else if (current === "" && minutes > FIRST_STATUS_TIMEOUT_MIN) {
        throw LOG_PREFIX + "No status from " + vmName + " after " + FIRST_STATUS_TIMEOUT_MIN + " minutes. Check that cloud-init runs in the image and VMware Tools is installed.";
    } else if (minutes > TOTAL_TIMEOUT_MIN) {
        throw LOG_PREFIX + "Database install on " + vmName + " did not finish in " + TOTAL_TIMEOUT_MIN + " minutes. Last status: " + current;
    } else {
        System.sleep(POLL_SEC * 1000);
    }
}
databaseStatus = last;
