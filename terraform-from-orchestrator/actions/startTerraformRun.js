/**
 * com.sandbox.terraform/startTerraformRun
 * @param {Properties} runner
 * @param {string} workspaceName
 * @param {string} sourceType
 * @param {string} gitRepo
 * @param {string} gitRef
 * @param {string} stackPath
 * @param {string} tfMainHcl
 * @param {string} tfVarsJson
 * @param {SecureString} tfSecretVarsJson
 * @param {Array/string} endpointNames
 * @param {string} tfCommand
 */
var logPrefix = "[LAB][startTerraformRun] ";
var module = System.getModule("com.sandbox.terraform");
if (!runner) { throw logPrefix + "runner is required"; }

// ---------- validate request ----------
var wsName = workspaceName ? "" + workspaceName : "";
if (!/^[a-z0-9][a-z0-9-]{1,40}$/.test(wsName)) { throw logPrefix + "workspaceName must be 2-41 chars of a-z, 0-9 and dashes"; }
var cmd = tfCommand ? ("" + tfCommand).toLowerCase().replace(/^\s+|\s+$/g, "") : "plan";
var tfArgs;
if (cmd === "plan") { tfArgs = "plan -input=false -lock-timeout=60s -out=\"$VRO/tfplan\""; }
else if (cmd === "apply-plan") { tfArgs = "apply -input=false -lock-timeout=60s \"$VRO/tfplan\""; }
else if (cmd === "apply") { tfArgs = "apply -input=false -lock-timeout=60s -auto-approve"; }
else if (cmd === "destroy") { tfArgs = "destroy -input=false -lock-timeout=60s -auto-approve"; }
else { throw logPrefix + "tfCommand must be plan, apply-plan, apply or destroy, got '" + cmd + "'"; }

var src = sourceType ? ("" + sourceType).toLowerCase() : "git";
if (src !== "git" && src !== "hcl") { throw logPrefix + "sourceType must be git or hcl"; }

function checkJson(text, label) {
    if (!text) { return; }
    var parsed;
    try { parsed = JSON.parse("" + text); } catch (e) { throw logPrefix + label + " is not valid JSON"; }
    if (parsed === null || typeof parsed !== "object" || parsed instanceof Array) { throw logPrefix + label + " must be a JSON object"; }
}
checkJson(tfVarsJson, "tfVarsJson");
checkJson(tfSecretVarsJson, "tfSecretVarsJson");

function sq(value) { return "'" + ("" + value).replace(/'/g, "'\\''") + "'"; }
function b64(text) { return module.encodeBase64Utf8("" + text); }

// ---------- settings (secrets stay in local variables) ----------
var state = module.getConfigElementValues("LAB/Terraform", "LAB_TerraformState");
var allow = module.getConfigElementValues("LAB/Terraform", "LAB_TerraformProviders").get("providers");
var allowLines = [];
for (var a = 0; a < allow.length; a++) {
    allowLines.push("registry.terraform.io/" + ("" + allow[a]).split("=")[0].replace(/\s+/g, ""));
}

var envLines = [];
function addEnv(name, value) {
    if (!/^[A-Z_][A-Z0-9_]*$/.test(name)) { throw logPrefix + "invalid environment variable name " + name; }
    if (value === null || value === undefined) { value = ""; }
    envLines.push("export " + name + "=" + sq(value));
}
addEnv("AWS_ACCESS_KEY_ID", state.get("accessKey"));
addEnv("AWS_SECRET_ACCESS_KEY", state.get("secretKey"));

var reserved = /^(AWS_|TF_|GIT_|PATH$|HOME$|SHELL$|USER$|VRO_)/;
var endpoints = endpointNames ? endpointNames : [];
for (var e = 0; e < endpoints.length; e++) {
    var epName = "" + endpoints[e];
    if (!/^[A-Za-z0-9_-]+$/.test(epName)) { throw logPrefix + "invalid endpoint name " + epName; }
    var ep = module.getConfigElementValues("LAB/Terraform/Endpoints", epName);
    var keys = ep.keys;
    for (var k = 0; k < keys.length; k++) {
        if (reserved.test(keys[k])) { throw logPrefix + "endpoint " + epName + " uses reserved variable name " + keys[k]; }
        addEnv(keys[k], ep.get(keys[k]));
    }
}

var s3Base = ("" + state.get("s3Endpoint")).replace(/\/+$/, "");
var sigv4 = "--aws-sigv4 'aws:amz:" + state.get("region") + ":s3' -u \"$AWS_ACCESS_KEY_ID:$AWS_SECRET_ACCESS_KEY\"";
var varsUrl = s3Base + "/" + state.get("stateBucket") + "/" + wsName + "/vars.json";

var ws = ("" + runner.get("workRoot")).replace(/\/+$/, "") + "/" + wsName;
var lines = [
    "set -e",
    "umask 077",
    "WS=" + sq(ws), "VRO=\"$WS/.vro\"",
    "mkdir -p \"$VRO\"",
    "exec 9>\"$VRO/workspace.lock\"",
    "if ! flock -n 9; then echo \"workspace busy: a run is still active\" >&2; exit 3; fi",
    "rm -rf \"$WS/src\" \"$VRO/run.exit\" \"$VRO/outputs.json\" \"$VRO/run.log\" \"$VRO/logkey\"",
    "mkdir -p \"$WS/src\""
];

// ---------- source ----------
var sourceDesc;
if (src === "git") {
    var git = module.getConfigElementValues("LAB/Terraform", "LAB_TerraformGit");
    var repo = gitRepo ? "" + gitRepo : "";
    var allowedRepos = git.get("allowedRepos") || [];
    var repoAllowed = false;
    for (var r = 0; r < allowedRepos.length; r++) { if ("" + allowedRepos[r] === repo) { repoAllowed = true; } }
    if (!repoAllowed) { throw logPrefix + "git repo '" + repo + "' is not in the allowed repo list"; }
    var ref = gitRef ? "" + gitRef : "";
    if (!/^v[0-9]+\.[0-9]+\.[0-9]+$/.test(ref)) { throw logPrefix + "gitRef must be a release tag vX.Y.Z, got '" + ref + "'"; }
    var path = stackPath ? ("" + stackPath).replace(/^\/+|\/+$/g, "") : "";
    if (!path || !/^[A-Za-z0-9_./-]+$/.test(path) || path.indexOf("..") !== -1) { throw logPrefix + "stackPath is missing or invalid"; }
    var url = ("" + git.get("baseUrl")).replace(/\/+$/, "") + "/" + repo + ".git";
    lines.push(
        "export GIT_TERMINAL_PROMPT=0 GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=http.extraHeader",
        "export GIT_CONFIG_VALUE_0=" + sq("Authorization: token " + git.get("token")),
        "if ! git clone -q --depth 1 --branch " + sq(ref) + " " + sq(url) + " \"$WS/src\" 2>\"$VRO/git.err\"; then sed 's/token [0-9a-f]*/token ***/g' \"$VRO/git.err\" >&2; rm -f \"$VRO/git.err\"; exit 6; fi",
        "rm -f \"$VRO/git.err\"",
        "unset GIT_CONFIG_VALUE_0 GIT_CONFIG_KEY_0 GIT_CONFIG_COUNT",
        "COMMIT=$(git -C \"$WS/src\" rev-parse HEAD)",
        "rm -rf \"$WS/src/.git\"",
        "TFDIR=\"$WS/src/\"" + sq(path),
        "if [ ! -d \"$TFDIR\" ]; then echo \"stackPath " + path + " not found in " + repo + "@" + ref + "\" >&2; exit 4; fi",
        "SOURCE=" + sq("git " + repo + "@" + ref + " " + path) + "\" commit $COMMIT\""
    );
    sourceDesc = repo + "@" + ref + " " + path;
} else {
    if (tfMainHcl) { lines.push("echo '" + b64(tfMainHcl) + "' | base64 -d > \"$VRO/main.tf.saved\""); }
    lines.push(
        "if [ ! -s \"$VRO/main.tf.saved\" ]; then echo \"no main.tf given and none stored for this workspace\" >&2; exit 4; fi",
        "cp \"$VRO/main.tf.saved\" \"$WS/src/main.tf\"",
        "TFDIR=\"$WS/src\"",
        "COMMIT=hcl-$(sha256sum \"$VRO/main.tf.saved\" | cut -c1-12)",
        "SOURCE=\"hcl main.tf $COMMIT\""
    );
    sourceDesc = "inline HCL";
}
lines.push("if ls \"$TFDIR\"/*_override.tf >/dev/null 2>&1 || ls \"$TFDIR\"/override.tf >/dev/null 2>&1; then echo \"override files are not allowed in stacks\" >&2; exit 4; fi");

// ---------- saved plan rules ----------
if (cmd === "apply-plan") {
    lines.push(
        "if [ ! -s \"$VRO/tfplan\" ] || [ ! -s \"$VRO/plan.meta\" ]; then echo \"no saved plan for this workspace: run plan first\" >&2; exit 8; fi",
        "PLAN_COMMIT=$(sed -n 's/^commit=//p' \"$VRO/plan.meta\"); PLAN_TIME=$(sed -n 's/^created=//p' \"$VRO/plan.meta\")",
        "if [ \"$PLAN_COMMIT\" != \"$COMMIT\" ]; then echo \"saved plan was made from $PLAN_COMMIT, not $COMMIT\" >&2; exit 8; fi",
        "if [ $(( $(date +%s) - PLAN_TIME )) -gt 86400 ]; then echo \"saved plan is older than 24 hours: run plan again\" >&2; rm -f \"$VRO/tfplan\" \"$VRO/plan.meta\"; exit 8; fi"
    );
}

// ---------- files for the run ----------
lines.push(
    "cat > \"$TFDIR/zz_vro_backend_override.tf\" <<'BEOF'",
    "terraform {",
    "  backend \"s3\" {",
    "    bucket                      = \"" + state.get("stateBucket") + "\"",
    "    key                         = \"" + wsName + "/terraform.tfstate\"",
    "    region                      = \"" + state.get("region") + "\"",
    "    endpoints                   = { s3 = \"" + s3Base + "\" }",
    "    use_path_style              = true",
    "    use_lockfile                = true",
    "    skip_credentials_validation = true",
    "    skip_requesting_account_id  = true",
    "    skip_metadata_api_check     = true",
    "    skip_region_validation      = true",
    "    skip_s3_checksum            = true",
    "  }",
    "}",
    "BEOF"
);
if (tfVarsJson) { lines.push("echo '" + b64(tfVarsJson) + "' | base64 -d > \"$VRO/vars.json\""); }
// a saved plan already carries its variable values; Terraform refuses new ones
if (cmd !== "apply-plan" && tfSecretVarsJson) {
    lines.push("echo '" + b64(tfSecretVarsJson) + "' | base64 -d > \"$TFDIR/secret.auto.tfvars.json\"");
}
lines.push(
    "echo '" + b64(envLines.join("\n") + "\n") + "' | base64 -d > \"$VRO/env\"",
    "echo '" + b64(allowLines.join("\n") + "\n") + "' | base64 -d | sort -u > \"$VRO/allowed.txt\"",
    "printf '%s\\n' \"$SOURCE\" > \"$VRO/source.txt\""
);

// ---------- background run script ----------
var logKey = wsName + "/$(date -u +%Y%m%dT%H%M%SZ)-" + cmd + ".log";
var run = [
    "#!/bin/bash",
    "VRO=" + sq(ws + "/.vro"),
    "cd \"$1\" || exit 1",
    ". \"$VRO/env\"; rm -f \"$VRO/env\"",
    "export PATH=\"$HOME/bin:$PATH\" TF_IN_AUTOMATION=1 TF_INPUT=0",
    "rc=0",
    "echo \"=== source $(cat \"$VRO/source.txt\")\"",
    // non-secret variables: use the ones given now, else the copy kept next to the state in S3
    "if [ ! -s \"$VRO/vars.json\" ]; then",
    "  if curl -fs " + sigv4 + " -o \"$VRO/vars.json\" " + sq(varsUrl) + "; then echo \"=== variables restored from s3 " + wsName + "/vars.json\"; else rm -f \"$VRO/vars.json\"; fi",
    "fi"
];
if (cmd !== "apply-plan") {
    run.push("if [ -s \"$VRO/vars.json\" ]; then cp \"$VRO/vars.json\" terraform.tfvars.json; fi");
}
run.push(
    "echo \"=== provider allowlist check\"",
    // check on a copy without the backend override: 'terraform providers' needs no init with the local backend
    "CHECK=$(mktemp -d)",
    "find . -maxdepth 1 -name '*.tf' ! -name 'zz_vro_backend_override.tf' -exec cp {} \"$CHECK\"/ \\;",
    "if (cd \"$CHECK\" && terraform providers -no-color) > \"$VRO/providers.txt\" 2>&1; then",
    "  grep -o 'provider\\[[^]]*\\]' \"$VRO/providers.txt\" | sed 's/^provider\\[//; s/\\]$//' | sort -u > \"$VRO/required.txt\"",
    "  BLOCKED=$(comm -23 \"$VRO/required.txt\" \"$VRO/allowed.txt\" | tr '\\n' ' ')",
    "  if [ -n \"${BLOCKED// /}\" ]; then echo \"Error: providers not on the allowlist: $BLOCKED\"; rc=5; else echo \"ok: $(tr '\\n' ' ' < \"$VRO/required.txt\")\"; fi",
    "else cat \"$VRO/providers.txt\"; rc=5; fi",
    "rm -rf \"$CHECK\"",
    "if [ $rc -eq 0 ]; then echo \"=== terraform init $(date -u +%FT%TZ)\"; terraform init -input=false -no-color -reconfigure || rc=$?; fi",
    "if [ $rc -eq 0 ]; then echo \"=== terraform " + cmd + " $(date -u +%FT%TZ)\"; terraform " + tfArgs + " -no-color || rc=$?; fi"
);
if (cmd === "plan") {
    run.push("if [ $rc -eq 0 ]; then printf 'commit=%s\\ncreated=%s\\n' \"$2\" \"$(date +%s)\" > \"$VRO/plan.meta\"; else rm -f \"$VRO/tfplan\" \"$VRO/plan.meta\"; fi");
} else {
    run.push("if [ $rc -eq 0 ]; then terraform output -json -no-color > \"$VRO/outputs.json\" || true; fi");
    run.push("rm -f \"$VRO/tfplan\" \"$VRO/plan.meta\"");
}
run.push(
    "if [ $rc -eq 0 ] && [ -s \"$VRO/vars.json\" ]; then curl -fs -o /dev/null " + sigv4 + " -X PUT --data-binary @\"$VRO/vars.json\" " + sq(varsUrl) + " || echo \"Warning: could not back up vars.json to S3\"; fi",
    "rm -f secret.auto.tfvars.json",
    "echo \"=== finished rc=$rc $(date -u +%FT%TZ)\"",
    "KEY=\"" + logKey + "\"",
    "if curl -fs -o /dev/null " + sigv4 + " -X PUT --data-binary @\"$VRO/run.log\" " + sq(s3Base + "/" + state.get("logBucket") + "/") + "\"$KEY\"; then echo \"s3://" + state.get("logBucket") + "/$KEY\" > \"$VRO/logkey\"; fi",
    "echo $rc > \"$VRO/run.exit\"",
    "rm -f \"$VRO/run.pid\""
);
lines.push(
    "echo '" + b64(run.join("\n") + "\n") + "' | base64 -d > \"$VRO/run.sh\"",
    "chmod 700 \"$VRO/run.sh\"",
    "nohup setsid bash \"$VRO/run.sh\" \"$TFDIR\" \"$COMMIT\" > \"$VRO/run.log\" 2>&1 < /dev/null &",
    "echo $! > \"$VRO/run.pid\"",
    "echo \"$WS\""
);

var result = module.runRunnerScript(runner, lines.join("\n"), 120);
if (result.get("exitCode") != 0) {
    throw logPrefix + "could not start terraform " + cmd + " in " + wsName + " (exit " + result.get("exitCode") + "): " + ("" + result.get("error")).replace(/\s+$/, "");
}
System.log(logPrefix + "Started terraform " + cmd + " in " + wsName + " from " + sourceDesc);
return ws;
