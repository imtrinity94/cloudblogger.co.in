System.log("📜 Executing Script in Guest OS...")
/**
 * Guest OS Script Engine
 *
 * Author:  Mayank Goyal (mayankgoyalmax@gmail.com)
 * Version: 1.2.0
 * Date:    2026-11-19
 *
 * Runs a script stored in a Resource Element inside a VM guest OS through
 * VMware Tools guest operations. One scriptable task covers variable
 * substitution, OS-specific wrapping, execution, output capture and cleanup.
 * Supports Windows (Batch, PowerShell) and Linux (Bash/Shell).
 *
 * The Resource Element should contain ONLY the raw script body.
 * All configuration is passed as direct workflow inputs.
 *
 * Change log:
 *   1.2.0 (2026-11-19) New optional inputs scriptTimeoutSec and scriptWorkingDirectory.
 *                      Removed the legacy serialized Resource Element format, which
 *                      could not work (Properties has no fromStringRepresentation).
 *   1.1.0 (2026-11-19) Bug fixes, no change to inputs or outputs:
 *                      - "$" in scriptVariables values is now substituted literally.
 *                      - Debug mode no longer logs variable values or the substituted script.
 *                      - Guest and Orchestrator temp files are removed on failure too.
 *                      - On timeout the guest process is terminated.
 *                      - A real exit code of -1 is no longer reported as a timeout.
 *                      - Script type is resolved and checked against the guest OS
 *                        before any file is copied to the guest.
 *                      - Header corrected for scriptTimeOut / scriptWorkingDirectory.
 *   1.0.1 (2026-11-19) Renamed from "Run Script in Linux or Windows (Consolidated)"
 *                      to "Guest OS Script Engine"; header and description updated.
 *                      No logic change.
 *   1.0.0              Initial version.
 *
 * @param {VC:VirtualMachine} vm - Target Virtual Machine
 * @param {string} vmUsername - Guest OS Username
 * @param {SecureString} vmPassword - Guest OS Password
 * @param {ResourceElement} resourceElement - Resource Element containing ONLY the raw script body
 * @param {string} scriptType - Script type: 'batch', 'powershell', 'bash', or 'shell'
 * @param {number} scriptTimeoutSec - Optional. Max execution time in seconds (empty or 0 = 360)
 * @param {string} scriptWorkingDirectory - Optional. Guest folder for the temporary script and
 *                 output files (empty = C:\Windows\Temp on Windows, /tmp on Linux)
 * @param {Properties} scriptVariables - Key-value pairs for [PLACEHOLDER] substitution
 * @param {ResourceElement} cmdAnsi - (Required for Windows VMs) Utility to return proper output from Windows Guest
 * @param {number} toolsErrorRetryMax - Max retries for checking VM Tools status
 * @param {boolean} debug - Enable detailed debug logging
 * 
 * @return {string} scriptOutputTextOut - Combined StdOut and StdErr from the guest
 * @return {number} scriptExitCodeOut - Process exit code from the guest
 */

var currentStep = "Initializing";

// Cleanup state: set as files are created so the finally block only removes what exists.
var guestScriptUploaded = false;
var ansiUploaded = false;


try {
    // --- 00. Safe Input Handling ---
    // This prevents ReferenceErrors if inputs are not defined in the vRO Scriptable Task.
    var debugMode = (typeof debug !== "undefined") ? debug : false;
    var maxRetries = (typeof toolsErrorRetryMax !== "undefined") ? toolsErrorRetryMax : 5;
    var _scriptType = (typeof scriptType !== "undefined") ? scriptType : null;
    var _scriptTimeoutSec = (typeof scriptTimeoutSec !== "undefined") ? scriptTimeoutSec : null;
    var _scriptWorkingDirectory = (typeof scriptWorkingDirectory !== "undefined") ? scriptWorkingDirectory : null;
    var vars = (typeof scriptVariables !== "undefined" && scriptVariables != null) ? scriptVariables : new Properties();
    var ansiUtility = (typeof cmdAnsi !== "undefined") ? cmdAnsi : null;

    // --- Initial Context Logging ---
    System.log("Target VM: " + (typeof vm !== "undefined" && vm ? vm.name : "null"));
    System.log("Guest Username: " + (typeof vmUsername !== "undefined" ? vmUsername : "null"));
    System.log("Resource Element: " + (typeof resourceElement !== "undefined" && resourceElement ? resourceElement.name : "null"));
    if (typeof vm === "undefined" || !vm) throw "Critical Error: 'vm' input is missing or undefined.";
    if (typeof resourceElement === "undefined" || !resourceElement) throw "Critical Error: 'resourceElement' input is missing or undefined.";

    // --- 0. Concurrency Guard (Wait & Retry) ---
    currentStep = "0. Concurrency Check";
    if (typeof workflow !== "undefined" && workflow !== null) {
        var MAX_CONCURRENT = 1; // Serial execution per VM
        var WAIT_SECONDS = 30;
        var MAX_RETRIES = 12; // 6 mins total
        var retryCount = 0;
        var proceed = false;

        // Use the current workflow definition to look up existing executions
        var wfDefinition = (typeof workflow.currentWorkflow !== "undefined") ? workflow.currentWorkflow : workflow.workflowDefinition;

        if (!wfDefinition && typeof Server !== "undefined") {
            System.debug("Step: 0. Definition not pre-loaded. Fetching via Server...");
            wfDefinition = Server.getWorkflowWithId(workflow.workflowId);
        }

        if (!wfDefinition) {
            System.warn("Step: 0. Concurrency - Warning: Unable to retrieve Workflow Definition object. Guard will be skipped to avoid blocking execution.");
            proceed = true;
        } else {
            var targetVmId = vm.id;

            while (retryCount < MAX_RETRIES) {
                var activeCount = 0;
                var allExecutions = wfDefinition.executions;

                if (allExecutions) {
                    for (var i = 0; i < allExecutions.length; i++) {
                        var exec = allExecutions[i];
                        if (!exec || exec.id === workflow.id) continue; // Skip self

                        // Only consider running or waiting (not finished/failed)
                        if (!exec.endDate && (exec.state === "running" || exec.state === "waiting-signal")) {
                            var inputs = exec.getInputParameters();
                            if (inputs) {
                                var activeVm = inputs.get("vm");
                                // Robust comparison: Check ID first, fallback to reference
                                if (activeVm && (activeVm.id === targetVmId || activeVm == vm)) {
                                    activeCount++;
                                    if (debugMode) System.debug("Found workflow execution " + exec.id + " running on " + vm.name);
                                }
                            }
                        }
                    }
                }

                if (activeCount < MAX_CONCURRENT) {
                    System.log("Step: 0. PROCEED - Concurrency check passed (" + activeCount + " other active execution(s) on " + vm.name + ").");
                    if (debugMode) System.debug("PROCEED");
                    proceed = true;
                    break;
                }

                retryCount++;
                System.log("Step: 0. WAIT - Another execution (" + activeCount + ") is already running on VM: " + vm.name + ". Retry " + retryCount + "/" + MAX_RETRIES + " in " + WAIT_SECONDS + "s...");
                if (debugMode) System.debug("Found " + activeCount + " active workflows running on " + vm.name + ". HOLD.");
                System.sleep(WAIT_SECONDS * 1000);
            }
        }

        if (!proceed) {
            throw "Concurrency Timeout: Forced to abort after waiting " + (MAX_RETRIES * WAIT_SECONDS) + "s. VM " + vm.name + " is still busy.";
        }
    } else {
        System.log("Step: 0. Concurrency check skipped (not running inside a standard vRO Workflow context).");
    }

    // --- 1. Environment & Readiness Check ---
    currentStep = "1. Checking VM Tools Readiness";
    System.log("Step: " + currentStep + " for VM: " + vm.name);
    if (debugMode) System.debug("Debug mode enabled.");

    if (!vm) throw "No VM passed as input.";

    if (!vm.guest.guestOperationsReady && debugMode) {
        System.debug("Step: 1a. VM Tools NOT ready. Printing diagnostics for troubleshooting...");
        logGuestInfo(vm.guest);
    }

    if (isPoweredOff(vm)) {
        throw "VM '" + vm.name + "' is powered off. Cannot execute guest operations.";
    } else if (!vm.guest) {
        throw "VM guest information cannot be retrieved for '" + vm.name + "'. The VM may be in a bad state. Try resetting it.";
    } else {
        var tryCounter = 0;

        while (tryCounter++ < maxRetries && !vm.guest.guestOperationsReady) {
            System.debug("Step: 1a. VM Tools not ready. Retry # " + tryCounter + " of " + maxRetries);
            var sleeptime = Math.floor((Math.random() * 60) + 10);
            System.warn("VM Tools is not ready on '" + vm.name + "'. Waiting " + sleeptime + "s before re-checking...");
            System.sleep(sleeptime * 1000);

            // Re-log info if it's still not ready after waiting
            if (debugMode) logGuestInfo(vm.guest);
            checkGuestHeartbeat(vm.guest);
        }

        if (!vm.guest.guestOperationsReady) {
            throw "VM Tools is still not ready on '" + vm.name + "' after " + maxRetries + " retries.";
        }
    }
    System.log("Step: 1b. VM Tools Ready ✔ on '" + vm.name + "'.");

    currentStep = "2. Detecting Guest OS Family";
    var guestOsFamily = System.getModule("com.vmware.coe.vcenter.vm.guest").getVmGuestFamily(vm);
    if (!guestOsFamily) throw "Fatal: Unable to find OS Family type on Guest VM. Cannot proceed.";
    System.log("Step: " + currentStep + " - Detected: " + guestOsFamily);

    // --- 3. Read Script Content from Resource Element ---
    currentStep = "3. Retrieving Script Content";
    System.log("Step: " + currentStep);

    var mimeAttachment = resourceElement.getContentAsMimeAttachment();
    if (mimeAttachment == null || mimeAttachment.content == null || mimeAttachment.content == "") {
        throw "Resource Element '" + resourceElement.name + "' is empty or unreadable. Ensure it contains a valid script.";
    }

    var scriptContent = mimeAttachment.content.trim();

    System.log("Step: 3c. Script content loaded (" + scriptContent.length + " chars) from: " + resourceElement.name);
    if (debugMode) System.debug("Step: 3c. Script content preview: " + (scriptContent.length > 80 ? scriptContent.substring(0, 80).replace(/\n/g, " ") + "..." : scriptContent));

    // Resolve final defaults
    if (!_scriptType) throw "Script Type is not defined. Please specify the 'scriptType' workflow input.";

    // Resolve the script type once, then validate it against the guest OS before anything is copied to the guest.
    var typeLower = String(_scriptType).toLowerCase();
    var isShellType = (typeLower == "bash" || typeLower == "sh" || typeLower == "shell");
    var isBatchType = (typeLower == "batch" || typeLower == "bat");
    var isPowerShellType = (typeLower == "powershell");

    if (!isShellType && !isBatchType && !isPowerShellType) {
        throw "Unsupported script type: " + _scriptType;
    }
    if (guestOsFamily == "linuxGuest" && !isShellType) {
        throw "Configuration Mismatch: Cannot run '" + _scriptType + "' script on a Linux guest.";
    }
    if (guestOsFamily == "windowsGuest" && isShellType) {
        throw "Configuration Mismatch: Cannot run '" + _scriptType + "' script on a Windows guest.";
    }

    // Optional inputs: empty means the default.
    if (_scriptTimeoutSec == null || _scriptTimeoutSec === "" || Number(_scriptTimeoutSec) === 0) {
        _scriptTimeoutSec = 360;
    } else {
        _scriptTimeoutSec = Number(_scriptTimeoutSec);
        if (isNaN(_scriptTimeoutSec) || _scriptTimeoutSec < 0) {
            throw "Invalid scriptTimeoutSec '" + scriptTimeoutSec + "'. Use a positive number of seconds, or leave it empty for 360.";
        }
    }

    _scriptWorkingDirectory = (_scriptWorkingDirectory != null) ? String(_scriptWorkingDirectory).trim() : "";
    if (_scriptWorkingDirectory === "") {
        _scriptWorkingDirectory = (guestOsFamily == "windowsGuest") ? "C:\\Windows\\Temp" : "/tmp";
    }

    System.log("Step: 3d. Configuration - Type: '" + _scriptType + "' | Timeout: " + _scriptTimeoutSec + "s | Working Dir: " + _scriptWorkingDirectory);

    if (guestOsFamily == "linuxGuest" || typeLower == "bash" || typeLower == "sh" || typeLower == "shell") {
        System.log("Step: 3e. Normalizing Linux line endings (Stripping CR chars)...");
        scriptContent = scriptContent.replace(/\r/g, "");
    }

    // --- 4. Dynamic Variable Substitution ---
    currentStep = "4. Performing Variable Substitution";
    System.log("Step: " + currentStep);

    // Fallback: Populate hostname replacement if missing
    if (!vars.get("hostname") && !vars.get("HOSTNAME")) {
        vars.put("hostname", vm.name);
    }

    System.log("Step: 4a. Substitution Variables: " + vars.keys.join(", "));
    if (debugMode) System.debug("Script content BEFORE substitution:\n" + scriptContent);

    if (vars.keys.length > 0) {
        var allKeys = vars.keys;
        for (var i = 0; i < allKeys.length; i++) {
            var key = allKeys[i];
            var val = vars.get(key);
            if (val == null) continue;

            // Log variable substitution
            // Values are never logged: they can hold passwords.
            if (debugMode) System.debug("  Replacing [" + key + "]");

            // Escape special regex chars in key to create [key] pattern
            var search = "[" + key + "]";
            var escapedSearch = search.replace(/[\-\[\]\/\{\}\(\)\*\+\?\.\\\^\$\|]/g, "\\$&");
            scriptContent = scriptContent.replace(new RegExp(escapedSearch, "gi"), literalReplacement(val));
        }
    }
    if (debugMode) System.debug("Script content after substitution: " + scriptContent.length + " chars (content not logged, it can hold secrets).");

    // Step 4b. Identify unreplaced placeholders
    var remaining = scriptContent.match(/\[[a-zA-Z0-9_\-]+\]/g);
    if (remaining) {
        System.warn("Step: 4b. Validation Warning: The following placeholders were NOT replaced. This may cause script failures: " + remaining.join(", "));
    }

    currentStep = "5. Setting up Guest Authentication";
    System.log("Step: " + currentStep);

    if (vmPassword == null) throw "Guest OS Password is missing. Please ensure vmPassword is provided.";

    var guestOpsManager = vm.sdkConnection.guestOperationsManager;
    var guestAuth = new VcNamePasswordAuthentication();
    guestAuth.username = vmUsername;
    guestAuth.password = vmPassword;
    guestAuth.interactiveSession = false; // Explicitly set to avoid InvocationTargetException

    var fileManager = guestOpsManager.fileManager;
    var processManager = guestOpsManager.processManager;

    // --- 6. Prepare Output and Script Paths ---
    currentStep = "6. Preparing Guest File Paths";
    System.log("Step: " + currentStep);
    System.log("Working Directory: " + _scriptWorkingDirectory);

    var suffix = (guestOsFamily == "windowsGuest") ? ".txt" : ".log";
    var guestOutputFile = "";

    try {
        guestOutputFile = fileManager.createTemporaryFileInGuest(vm, guestAuth, "vro-out-", suffix, _scriptWorkingDirectory);
    } catch (e) {
        throw "Failed to create temporary file in guest. This is often caused by incorrect credentials (domain mismatch) or the directory '" + _scriptWorkingDirectory + "' not being accessible/existing. Error: " + e;
    }

    if (debugMode) System.debug("Created temporary output file in guest: " + guestOutputFile);

    var scriptFileName = "vro-script-" + System.nextUUID();
    var scriptSuffix = "";
    if (typeLower == "powershell") scriptSuffix = ".ps1";
    else if (typeLower == "batch" || typeLower == "bat") scriptSuffix = ".bat";
    else scriptSuffix = ".sh";

    var guestScriptPath = _scriptWorkingDirectory + (guestOsFamily == "windowsGuest" ? "\\" : "/") + scriptFileName + scriptSuffix;

    // --- 7. Handle vRO to Guest Transfer ---
    currentStep = "7. Transferring Script to Guest";
    System.log("Step: " + currentStep);

    var ansiGuestPath = (ansiUtility != null && guestOsFamily == "windowsGuest") ? _scriptWorkingDirectory + "\\" + ansiUtility.name : null;

    // 7a. Transfer cmdAnsi.exe if needed
    if (ansiGuestPath) {
        System.log("Step: 7a. Transferring cmdAnsi utility: " + ansiGuestPath);
        var ansiVcoPath = System.getTempDirectory() + "/" + ansiUtility.name;
        var ansiBlob = ansiUtility.getContentAsMimeAttachment().content;
        var ansiWriter = new FileWriter(ansiVcoPath);
        ansiWriter.open(); ansiWriter.clean(); ansiWriter.write(ansiBlob); ansiWriter.close();

        var ansiAttr = new VcGuestFileAttributes();
        var uploadUrl = fileManager.initiateFileTransferToGuest(vm, guestAuth, ansiGuestPath, ansiAttr, new File(ansiVcoPath).length, true);
        fileManager.putFile(ansiVcoPath, uploadUrl);
        ansiUploaded = true;
    }

    // 7b. Prepare and Transfer Script
    var vcoTempPath = System.getTempDirectory() + "/" + scriptFileName;
    var tempFile = new FileWriter(vcoTempPath);
    tempFile.open(); tempFile.clean();

    if (typeLower == "bash" || typeLower == "sh" || typeLower == "shell") {
        tempFile.write("#!/bin/bash\n{\n" + scriptContent + "\n} > " + guestOutputFile + " 2>&1");
    } else if (typeLower == "powershell") {
        // Use *>&1 to capture ALL streams (Success, Error, Warning, Verbose, Debug, Info/Host)
        tempFile.write("& {\n" + scriptContent + "\n} *>&1 | Out-File -FilePath \"" + guestOutputFile + "\" -Encoding utf8 -Force");
    } else {
        // Most robust Batch redirection: CALL :run avoids parenthesis issues with characters like ')'
        tempFile.write("@echo off\nCALL :run > \"" + guestOutputFile + "\" 2>&1\nEXIT /B %ERRORLEVEL%\n:run\n" + scriptContent + "\nGOTO :EOF");
    }
    tempFile.close();

    System.log("Step: 7b. Transferring script to guest: " + guestScriptPath);
    var scriptUrl = fileManager.initiateFileTransferToGuest(vm, guestAuth, guestScriptPath, new VcGuestFileAttributes(), new File(vcoTempPath).length, true);
    fileManager.putFile(vcoTempPath, scriptUrl);
    guestScriptUploaded = true;

    currentStep = "8. Setting Linux Permissions";
    if (guestOsFamily == "linuxGuest") {
        System.log("Step: " + currentStep);
        var posixAttr = new VcGuestPosixFileAttributes();
        posixAttr.permissions = 493; // 0755
        fileManager.changeFileAttributesInGuest(vm, guestAuth, guestScriptPath, posixAttr);
    }

    // --- 9. Execution Wrapping ---
    currentStep = "9. Preparing Execution Command";
    System.log("Step: " + currentStep);

    var programPath = "";
    var scriptArgs = "";

    if (typeLower == "bash" || typeLower == "sh" || typeLower == "shell") {
        programPath = "/bin/bash";
        scriptArgs = guestScriptPath; // We've wrapped the redirect in the script transfer
    }
    else if (typeLower == "powershell") {
        programPath = "C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe";
        scriptArgs = "-OutputFormat text -NoProfile -NonInteractive -ExecutionPolicy unrestricted -f " + guestScriptPath;
    }
    else if (typeLower == "batch" || typeLower == "bat") {
        programPath = "cmd.exe";
        scriptArgs = "/c " + guestScriptPath;
    } else {
        throw "Unsupported script type: " + _scriptType;
    }

    // --- 10. Start Guest Process ---
    currentStep = "10. Starting Program in Guest";
    System.log("Step: " + currentStep);

    // Robust Path Quoting: Only wrap paths in quotes, NOT the entire argument string.
    var finalProgramPath = (programPath.indexOf(" ") !== -1 && programPath.charAt(0) !== "\"") ? "\"" + programPath + "\"" : programPath;

    // For arguments, we must be careful not to quote flags. 
    // Since we control guestScriptPath and guestOutputFile, we wrap them specifically if they contain spaces.
    var safeScriptPath = (guestScriptPath.indexOf(" ") !== -1 && guestScriptPath.charAt(0) !== "\"") ? "\"" + guestScriptPath + "\"" : guestScriptPath;

    var finalArgs = scriptArgs;
    if (typeLower == "powershell") {
        finalArgs = "-OutputFormat text -NoProfile -NonInteractive -ExecutionPolicy unrestricted -f " + safeScriptPath;
    } else if (typeLower == "batch" || typeLower == "bat") {
        finalArgs = "/c " + safeScriptPath;
    }

    System.log("Executing in guest: " + finalProgramPath + " " + finalArgs);

    var spec = new VcGuestProgramSpec();
    spec.programPath = finalProgramPath;
    spec.arguments = finalArgs;
    spec.workingDirectory = _scriptWorkingDirectory;
    spec.envVariables = []; // Crucial to avoid InvocationTargetException

    var pid = processManager.startProgramInGuest(vm, guestAuth, spec);
    if (debugMode) System.debug("Process started in guest with PID: " + pid);

    // --- 11. Wait for Completion ---
    currentStep = "11. Waiting for Process Completion";
    System.log("Step: " + currentStep);
    var startTime = new Date().getTime();
    var exitCode = null;
    var processFinished = false;
    while (new Date().getTime() - startTime < (_scriptTimeoutSec * 1000)) {
        var processInfo = processManager.listProcessesInGuest(vm, guestAuth, [pid]);
        if (processInfo.length > 0 && processInfo[0].endTime != null) {
            exitCode = processInfo[0].exitCode;
            processFinished = true;
            break;
        }
        System.sleep(5000);
    }

    if (!processFinished) {
        // Stop the script in the guest so it does not keep running after the workflow has failed.
        try {
            processManager.terminateProcessInGuest(vm, guestAuth, pid);
            System.warn("Step: 11. Timeout reached. Guest process " + pid + " was terminated.");
        } catch (terminateError) {
            System.warn("Step: 11. Timeout reached. Guest process " + pid + " could not be terminated: " + terminateError);
        }
        throw "Script execution timed out after " + _scriptTimeoutSec + " seconds.";
    }
    scriptExitCodeOut = exitCode;

    // --- 12. Post-Processing with cmdAnsi ---
    if (ansiUtility != null && guestOsFamily == "windowsGuest") {
        currentStep = "12. Applying cmdAnsi Post-Processing";

        // Safety: Check if output file exists before trying to process it
        var checkFile = fileManager.listFilesInGuest(vm, guestAuth, guestOutputFile);
        if (checkFile.length == 0) {
            System.log("Step: " + currentStep + " - Skip: Output file not found for processing.");
        } else {
            System.log("Step: " + currentStep);
            var ansiGuestPath = _scriptWorkingDirectory + "\\" + ansiUtility.name;
            var ansiVcoPath = System.getTempDirectory() + "/" + ansiUtility.name;

            // Correctly handle ResourceElement content to file
            var content = ansiUtility.getContentAsMimeAttachment().content;
            var writer = new FileWriter(ansiVcoPath);
            writer.open();
            writer.clean();
            writer.write(content);
            writer.close();

            var ansiAttr = new VcGuestFileAttributes();
            var ansiSrcFile = new File(ansiVcoPath);
            var ansiUri = fileManager.initiateFileTransferToGuest(vm, guestAuth, ansiGuestPath, ansiAttr, ansiSrcFile.length, true);
            fileManager.putFile(ansiVcoPath, ansiUri);
            ansiUploaded = true;

            var ansiSpec = new VcGuestProgramSpec();
            ansiSpec.programPath = "cmd.exe";
            ansiSpec.arguments = "/A /C type " + guestOutputFile + " | " + ansiGuestPath + " > " + guestOutputFile + ".clean && move /Y " + guestOutputFile + ".clean " + guestOutputFile;
            ansiSpec.envVariables = [];

            var ansiPid = processManager.startProgramInGuest(vm, guestAuth, ansiSpec);

            // Wait for ANSI processing to finish
            var ansiStartTime = new Date().getTime();
            while (new Date().getTime() - ansiStartTime < 30000) { // Max 30s for ANSI
                var ansiInfo = processManager.listProcessesInGuest(vm, guestAuth, [ansiPid]);
                if (ansiInfo.length > 0 && ansiInfo[0].endTime != null) break;
                System.sleep(2000);
            }

            fileManager.deleteFileInGuest(vm, guestAuth, ansiGuestPath);
            ansiUploaded = false;
        }
    }

    // --- 13. Fetch Output & Cleanup ---
    currentStep = "13. Fetching Output from Guest";
    System.log("Step: " + currentStep);

    // Detail: Log guest file info before transfer
    var guestFileInfo = fileManager.listFilesInGuest(vm, guestAuth, guestOutputFile);
    if (guestFileInfo.length > 0) {
        System.log("Step: 13a. Guest Output File Size: " + guestFileInfo[0].size + " bytes");
    }

    var localResultFile = System.getTempDirectory() + "/vro-script-output-" + System.nextUUID();
    // Manual file transfer as requested
    var ftInfo = fileManager.initiateFileTransferFromGuest(vm, guestAuth, guestOutputFile);
    fileManager.downloadFile(localResultFile, ftInfo);

    var resultFileReader = new FileReader(localResultFile);
    resultFileReader.open();
    scriptOutputTextOut = resultFileReader.readAll();
    resultFileReader.close();

    // Fallback: Strip Unicode NULL chars (from UTF-16 output) if JS can see them
    if (guestOsFamily == "windowsGuest") {
        scriptOutputTextOut = scriptOutputTextOut.replace(/\u0000/g, "");
    }

    System.log("--- FINAL GUEST OUTPUT START ---");
    System.log(scriptOutputTextOut);
    System.log("--- FINAL GUEST OUTPUT END ---");
    System.log("Exit Code: " + scriptExitCodeOut);

    System.log("Master Workflow Finished Successfully.");

} catch (e) {
    System.error("Master Workflow Failure at Step: [" + currentStep + "]");
    System.error("Error Detail: " + e);
    throw "Workflow failed during '" + currentStep + "'. Error: " + e;
} finally {
    // --- 14. Cleanup (runs on success and on failure) ---
    // Each delete is wrapped so a cleanup problem never hides the original error.
    System.log("Step: 14. Cleanup");
    if (guestScriptUploaded) deleteGuestFileQuietly(guestScriptPath);
    if (guestOutputFile) deleteGuestFileQuietly(guestOutputFile);
    if (ansiUploaded) deleteGuestFileQuietly(ansiGuestPath);
    deleteLocalFileQuietly(vcoTempPath);
    deleteLocalFileQuietly(localResultFile);
    deleteLocalFileQuietly(ansiVcoPath);
}

/////////////////////////////////// Helper Functions ////////////////////////////////////

/**
 * Returns a replacer function so String.replace() inserts the value literally.
 * A plain string replacement would interpret "$" sequences such as "$$" or "$&".
 * @param {*} value
 */
function literalReplacement(value) {
    var text = String(value);
    return function () {
        return text;
    };
}

/**
 * Deletes a file in the guest. Logs a warning instead of throwing.
 * @param {string} guestPath
 */
function deleteGuestFileQuietly(guestPath) {
    if (!guestPath || !fileManager || !guestAuth) return;
    try {
        fileManager.deleteFileInGuest(vm, guestAuth, guestPath);
        if (debugMode) System.debug("Deleted guest file: " + guestPath);
    } catch (cleanupError) {
        System.warn("Cleanup: could not delete guest file '" + guestPath + "'. Error: " + cleanupError);
    }
}

/**
 * Deletes a temporary file on the Orchestrator side. Logs a warning instead of throwing.
 * @param {string} localPath
 */
function deleteLocalFileQuietly(localPath) {
    if (!localPath) return;
    try {
        var localFile = new File(localPath);
        if (localFile.exists) {
            localFile.deleteFile();
            if (debugMode) System.debug("Deleted Orchestrator temp file: " + localPath);
        }
    } catch (cleanupError) {
        System.warn("Cleanup: could not delete Orchestrator temp file '" + localPath + "'. Error: " + cleanupError);
    }
}

/**
 * Logs all VM guest attributes for diagnostics.
 * Only called when debug mode is enabled.
 * @param {VcGuestInfo} guest
 */
function logGuestInfo(guest) {
    if (!guest) { System.debug("logGuestInfo: guest object is null/undefined."); return; }
    System.debug("--- VM Guest Info ---");
    System.debug("  guestState:                    " + guest.guestState);
    System.debug("  guestOperationsReady:          " + guest.guestOperationsReady);
    System.debug("  interactiveGuestOperationsReady: " + guest.interactiveGuestOperationsReady);
    System.debug("  appHeartbeatStatus:            " + guest.appHeartbeatStatus);
    System.debug("  appState:                      " + guest.appState);
    System.debug("  guestKernelCrashed:            " + guest.guestKernelCrashed);
    System.debug("  guestStateChangeSupported:     " + guest.guestStateChangeSupported);
    System.debug("  hostName:                      " + guest.hostName);
    System.debug("  toolsInstallType:              " + guest.toolsInstallType);
    System.debug("  toolsRunningStatus:            " + guest.toolsRunningStatus);
    System.debug("  toolsStatus:                   " + guest.toolsStatus);
    System.debug("  toolsUpdateStatus:             " + guest.toolsUpdateStatus);
    System.debug("  toolsVersion:                  " + guest.toolsVersion);
    System.debug("  toolsVersionStatus:            " + guest.toolsVersionStatus);
    System.debug("  toolsVersionStatus2:           " + guest.toolsVersionStatus2);
    System.debug("---------------------");
}

/**
 * Throws an error if the VM application heartbeat is RED.
 * @param {VcGuestInfo} guest
 */
function checkGuestHeartbeat(guest) {
    if (guest && guest.appHeartbeatStatus === VcVirtualMachineAppHeartbeatStatusType.appStatusRed) {
        throw "VM guest application heartbeat is RED. The VM may be in a critically bad state. Try resetting it.";
    }
}

/**
 * Returns true if the VM is powered off.
 * @param {VC:VirtualMachine} vm
 */
function isPoweredOff(vm) {
    return vm.runtime && vm.runtime.powerState.value === VcVirtualMachinePowerState.poweredOff;
}

System.log("📜 Script execution ended in Guest OS")