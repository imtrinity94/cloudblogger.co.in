/**
 * com.sandbox.terraform/prepareTerraformRunner
 * @param {Properties} runner
 */
var logPrefix = "[LAB][prepareTerraformRunner] ";
if (!runner) { throw logPrefix + "runner is required"; }
var version = "" + runner.get("terraformVersion");
if (!/^[0-9]+\.[0-9]+\.[0-9]+$/.test(version)) { throw logPrefix + "terraformVersion must be x.y.z, got " + version; }
var platform = "" + runner.get("platform");
if (!/^[a-z0-9]+_[a-z0-9]+$/.test(platform)) { throw logPrefix + "platform must look like linux_amd64"; }
var workRoot = "" + runner.get("workRoot");
var mirrorPath = "" + runner.get("mirrorPath");

var lines = [
    "set -e",
    "V='" + version + "'; P='" + platform + "'",
    "BIN=\"$HOME/bin\"",
    "mkdir -p \"$BIN\" \"$HOME/.terraform.d/plugin-cache\" '" + workRoot + "' '" + mirrorPath + "'",
    "cat > \"$HOME/.terraformrc\" <<'RCEOF'",
    "plugin_cache_dir = \"" + "/home/" + runner.get("username") + "/.terraform.d/plugin-cache\"",
    "provider_installation {",
    "  filesystem_mirror {",
    "    path    = \"" + mirrorPath + "\"",
    "    include = [\"*/*/*\"]",
    "  }",
    "}",
    "RCEOF",
    "if [ -x \"$BIN/terraform\" ] && \"$BIN/terraform\" version | head -n 1 | grep -q \"v$V\\$\"; then",
    "  echo \"Terraform $V already installed\" >&2",
    "else",
    "  TMP=$(mktemp -d)",
    "  BASE=\"https://releases.hashicorp.com/terraform/$V\"",
    "  curl -fsSL -o \"$TMP/tf.zip\" \"$BASE/terraform_${V}_${P}.zip\"",
    "  curl -fsSL -o \"$TMP/SHA256SUMS\" \"$BASE/terraform_${V}_SHA256SUMS\"",
    "  EXPECTED=$(grep \" terraform_${V}_${P}.zip\\$\" \"$TMP/SHA256SUMS\" | cut -d' ' -f1)",
    "  ACTUAL=$(sha256sum \"$TMP/tf.zip\" | cut -d' ' -f1)",
    "  if [ -z \"$EXPECTED\" ] || [ \"$EXPECTED\" != \"$ACTUAL\" ]; then echo \"SHA256 mismatch for terraform $V\" >&2; rm -rf \"$TMP\"; exit 7; fi",
    "  python3 -c \"import zipfile,sys; zipfile.ZipFile(sys.argv[1]).extract('terraform', sys.argv[2])\" \"$TMP/tf.zip\" \"$TMP\"",
    "  install -m 0755 \"$TMP/terraform\" \"$BIN/terraform\"",
    "  rm -rf \"$TMP\"",
    "  echo \"Terraform $V installed (sha256 verified)\" >&2",
    "fi",
    "\"$BIN/terraform\" version | head -n 1"
];
var result = System.getModule("com.sandbox.terraform").runRunnerScript(runner, lines.join("\n"), 300);
if (result.get("exitCode") != 0) {
    throw logPrefix + "prepare failed (exit " + result.get("exitCode") + "): " + result.get("error");
}
var installed = ("" + result.get("output")).replace(/\s+$/, "");
System.log(logPrefix + ("" + result.get("error")).replace(/\s+$/, "") + " -> " + installed);
return installed;
