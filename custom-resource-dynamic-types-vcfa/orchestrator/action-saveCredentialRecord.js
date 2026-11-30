if (!recordJson) {
    throw "[LAB][saveCredentialRecord] recordJson is required";
}
var record = JSON.parse(recordJson);
if (!record.id) {
    throw "[LAB][saveCredentialRecord] record has no id";
}
var store = System.getModule("com.sandbox.credential").getCredentialStore();
store.setAttributeWithKey(record.id, JSON.stringify(record), "string");
if (password) {
    store.setAttributeWithKey(record.id + "_password", password, "SecureString");
}
System.log("[LAB][saveCredentialRecord] Saved credential " + record.id + " (" + record.name + ")");
