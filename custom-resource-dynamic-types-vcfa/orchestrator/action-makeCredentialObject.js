if (!recordJson) {
    throw "[LAB][makeCredentialObject] recordJson is required";
}
var record = JSON.parse(recordJson);
var propNames = ["username", "system", "owner", "description", "createdAt", "updatedAt", "passwordRotatedAt", "revealedPassword"];

var obj = DynamicTypesManager.makeObject("Sandbox", "Credential", record.id, record.name, propNames);
for (var i = 0; i < propNames.length; i++) {
    var value = record[propNames[i]];
    obj.setProperty(propNames[i], (value === undefined || value === null) ? "" : String(value));
}

if (record.passwordRevealed === true) {
    var store = System.getModule("com.sandbox.credential").getCredentialStore();
    var pwdAttribute = store.getAttributeWithKey(record.id + "_password");
    obj.setProperty("revealedPassword", (pwdAttribute && pwdAttribute.value) ? String(pwdAttribute.value) : "");
} else {
    obj.setProperty("revealedPassword", "");
}
return obj;
