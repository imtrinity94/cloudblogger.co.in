var LOG = "[LAB][LAB - Credential - Reveal Password] ";
if (!credential) {
    throw LOG + "credential is required";
}
var module = System.getModule("com.sandbox.credential");
var record = JSON.parse(module.getCredentialRecord(credential.id));
record.passwordRevealed = (reveal !== false);
record.updatedAt = new Date().toISOString();
module.saveCredentialRecord(JSON.stringify(record), null);
credentialOut = DynamicTypesManager.getObject("Sandbox", "Credential", record.id);
System.log(LOG + record.id + " password " + (record.passwordRevealed ? "revealed" : "hidden"));
