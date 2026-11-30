var module = System.getModule("com.sandbox.credential");
var store = module.getCredentialStore();
var filter = query ? String(query).toLowerCase() : "";
var result = [];

// An empty configuration element returns null instead of an empty array
var attributes = store.attributes || [];
for (var i = 0; i < attributes.length; i++) {
    var key = attributes[i].name;
    if (key.indexOf("_password") !== -1 || !attributes[i].value) {
        continue;
    }
    var record = JSON.parse(attributes[i].value);
    if (filter) {
        var haystack = (record.name + " " + record.username + " " + record.system).toLowerCase();
        if (haystack.indexOf(filter) === -1) {
            continue;
        }
    }
    result.push(module.makeCredentialObject(attributes[i].value));
}
return result;
