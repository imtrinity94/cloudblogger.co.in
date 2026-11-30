var LOG = "[LAB][LAB - Credential - Rotate Password] ";
if (!credential) {
    throw LOG + "credential is required";
}
var module = System.getModule("com.sandbox.credential");
var record = JSON.parse(module.getCredentialRecord(credential.id));

var secret = newPassword;
if (!secret) {
    secret = module.generatePassword(passwordLengthChars || 20);
    System.log(LOG + "No password given, generated one");
}
var now = new Date().toISOString();
record.passwordRotatedAt = now;
record.updatedAt = now;
record.passwordRevealed = false;
module.saveCredentialRecord(JSON.stringify(record), secret);

credentialOut = DynamicTypesManager.getObject("Sandbox", "Credential", record.id);
System.log(LOG + "Rotated password of " + record.id + " (" + record.name + ")");
