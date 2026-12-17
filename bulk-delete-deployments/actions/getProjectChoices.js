/**
 * com.sandbox.deployments/getProjectChoices (1.0.0)
 * Value list of the projectName dropdown. First entry: value "*", label "All projects";
 * then every project the running user can see (value and label = project name).
 * @return {Array/Properties}
 */
var names = System.getModule("com.sandbox.deployments").getProjectNames();
var choices = [];
var all = new Properties();
all.put("value", "*");
all.put("label", "All projects");
choices.push(all);
for (var i = 0; i < names.length; i++) {
    var n = "" + names[i];
    if (n === "") {
        continue;
    }
    var p = new Properties();
    p.put("value", n);
    p.put("label", n);
    choices.push(p);
}
return choices;
