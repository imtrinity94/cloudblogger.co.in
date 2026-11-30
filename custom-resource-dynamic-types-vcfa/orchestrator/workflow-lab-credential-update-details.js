var LOG = "[LAB][LAB - Credential - Update Details] ";
if (!credential) {
    throw LOG + "credential is required";
}
var module = System.getModule("com.sandbox.credential");
var record = JSON.parse(module.getCredentialRecord(credential.id));
var changed = [];
if (system && String(system) != record.system) {
    record.system = String(system);
    changed.push("system");
}
if (owner && String(owner) != record.owner) {
    record.owner = String(owner);
    changed.push("owner");
}
if (description && String(description) != record.description) {
    record.description = String(description);
    changed.push("description");
}
if (changed.length > 0) {
    record.updatedAt = new Date().toISOString();
    module.saveCredentialRecord(JSON.stringify(record), null);
}
credentialOut = DynamicTypesManager.getObject("Sandbox", "Credential", record.id);
System.log(LOG + record.id + " changed: " + (changed.length > 0 ? changed.join(", ") : "nothing"));
