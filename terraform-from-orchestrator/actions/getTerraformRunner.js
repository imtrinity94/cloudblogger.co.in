/**
 * com.sandbox.terraform/getTerraformRunner
 */
var logPrefix = "[LAB][getTerraformRunner] ";
var categoryPath = "LAB/Terraform";
var elementName = "LAB_TerraformRunner";
var values = System.getModule("com.sandbox.terraform").getConfigElementValues(categoryPath, elementName);

function required(name) {
    var value = values.get(name);
    if (value === null || value === undefined || value === "") { throw logPrefix + "attribute " + name + " is empty in " + elementName; }
    return value;
}
function optional(name, fallback) {
    var value = values.get(name);
    return (value === null || value === undefined || value === "") ? fallback : value;
}

var runner = new Properties();
runner.put("host", "" + required("host"));
var port = optional("port", 22);
runner.put("port", port > 0 ? port : 22);
runner.put("username", "" + required("username"));
required("password"); // only check it is set
runner.put("workRoot", "" + optional("workRoot", "/home/" + runner.get("username") + "/tfwork"));
runner.put("terraformVersion", "" + optional("terraformVersion", "1.17.2"));
runner.put("mirrorPath", "" + optional("mirrorPath", "/home/" + runner.get("username") + "/tf-mirror"));
runner.put("platform", "" + optional("platform", "linux_amd64"));
runner.put("configPath", categoryPath);
runner.put("configName", elementName);
System.log(logPrefix + "Runner " + runner.get("username") + "@" + runner.get("host") + ", Terraform " + runner.get("terraformVersion"));
return runner;
