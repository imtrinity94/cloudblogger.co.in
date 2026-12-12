/**
 * com.sandbox.terraform/startProviderMirrorSync
 * @param {Properties} runner
 */
var logPrefix = "[LAB][startProviderMirrorSync] ";
if (!runner) { throw logPrefix + "runner is required"; }
var module = System.getModule("com.sandbox.terraform");
var allow = module.getConfigElementValues("LAB/Terraform", "LAB_TerraformProviders").get("providers");
if (!allow || allow.length === 0) { throw logPrefix + "provider allowlist is empty"; }

var hcl = ["terraform {", "  required_providers {"];
for (var i = 0; i < allow.length; i++) {
    var entry = "" + allow[i];
    var parts = entry.split("=");
    var source = parts[0].replace(/\s+/g, "");
    var constraint = parts.length > 1 ? parts.slice(1).join("=").replace(/^\s+|\s+$/g, "") : "";
    if (!/^[a-z0-9-]+\/[a-z0-9-]+$/.test(source)) { throw logPrefix + "bad allowlist entry '" + entry + "'"; }
    if (constraint && !/^[0-9<>=~!., ]+$/.test(constraint)) { throw logPrefix + "bad version constraint in '" + entry + "'"; }
    var localName = "p" + i;
    hcl.push("    " + localName + " = { source = \"" + source + "\"" + (constraint ? ", version = \"" + constraint + "\"" : "") + " }");
}
hcl.push("  }", "}");

var job = ("" + runner.get("workRoot")).replace(/\/+$/, "") + "/_mirror";
var mirrorPath = "" + runner.get("mirrorPath");
var platform = "" + runner.get("platform");
var lines = [
    "set -e",
    "umask 022",
    "J='" + job + "'",
    "mkdir -p \"$J/.vro\" \"$J/src\" '" + mirrorPath + "'",
    "exec 9>\"$J/.vro/workspace.lock\"",
    "if ! flock -n 9; then echo \"mirror sync already running\" >&2; exit 3; fi",
    "echo '" + module.encodeBase64Utf8(hcl.join("\n") + "\n") + "' | base64 -d > \"$J/src/mirror.tf\"",
    ": > \"$J/.vro/direct.tfrc\"",
    "rm -f \"$J/.vro/run.exit\" \"$J/.vro/outputs.json\"",
    "cat > \"$J/.vro/run.sh\" <<'RUNEOF'",
    "#!/bin/bash",
    "cd '" + job + "/src' || exit 1",
    "export PATH=\"$HOME/bin:$PATH\" TF_IN_AUTOMATION=1 TF_INPUT=0 TF_CLI_CONFIG_FILE='" + job + "/.vro/direct.tfrc'",
    "rc=0",
    "echo \"=== providers mirror $(date -u +%FT%TZ)\"",
    "terraform providers mirror -platform=" + platform + " '" + mirrorPath + "' || rc=$?",
    "echo \"=== mirror content\"",
    "find '" + mirrorPath + "' -name '*.zip' -printf '%P\\n' | sort",
    "python3 - '" + mirrorPath + "' > .vro_outputs.tmp <<'PYEOF'",
    "import os, sys, json",
    "root = sys.argv[1]; found = {}",
    "for dirpath, dirs, files in os.walk(root):",
    "    for f in files:",
    "        if f.endswith('.zip'):",
    "            rel = os.path.relpath(os.path.join(dirpath, f), root).split(os.sep)",
    "            if len(rel) >= 4:",
    "                # terraform-provider-<name>_<version>_<os>_<arch>.zip",
    "                found.setdefault(rel[1] + '/' + rel[2], []).append(f.split('_')[1])",
    "print(json.dumps({k: {'value': sorted(set(v))} for k, v in sorted(found.items())}))",
    "PYEOF",
    "mv .vro_outputs.tmp ../.vro/outputs.json",
    "echo \"=== finished rc=$rc $(date -u +%FT%TZ)\"",
    "echo $rc > ../.vro/run.exit",
    "rm -f ../.vro/run.pid",
    "RUNEOF",
    "chmod 700 \"$J/.vro/run.sh\"",
    "nohup setsid bash \"$J/.vro/run.sh\" > \"$J/.vro/run.log\" 2>&1 < /dev/null &",
    "echo $! > \"$J/.vro/run.pid\"",
    "echo \"$J\""
];
var result = module.runRunnerScript(runner, lines.join("\n"), 60);
if (result.get("exitCode") != 0) {
    throw logPrefix + "could not start the mirror sync (exit " + result.get("exitCode") + "): " + result.get("error");
}
System.log(logPrefix + "Started mirror sync for " + allow.length + " providers into " + mirrorPath);
return job;
