/**
 * com.sandbox.terraform/runRunnerScript
 * @param {Properties} runner
 * @param {string} script
 * @param {number} timeoutSec
 */
var logPrefix = "[LAB][runRunnerScript] ";
if (!runner) { throw logPrefix + "runner is required"; }
if (!script) { throw logPrefix + "script is required"; }

var category = Server.getConfigurationElementCategoryWithPath("" + runner.get("configPath"));
var element = null;
if (category) {
    var elements = category.configurationElements;
    for (var i = 0; i < elements.length; i++) {
        if (elements[i].name === "" + runner.get("configName")) { element = elements[i]; break; }
    }
}
if (!element) { throw logPrefix + "runner config element " + runner.get("configPath") + "/" + runner.get("configName") + " not found"; }
var passwordAttr = element.getAttributeWithKey("password");
if (!passwordAttr || !passwordAttr.value) { throw logPrefix + "runner password is not set"; }

var module = System.getModule("com.sandbox.terraform");
var command = "echo '" + module.encodeBase64Utf8(script) + "' | base64 -d | bash";
return module.execSshCommand(
    runner.get("host"), runner.get("port"), runner.get("username"), passwordAttr.value,
    command, timeoutSec);
