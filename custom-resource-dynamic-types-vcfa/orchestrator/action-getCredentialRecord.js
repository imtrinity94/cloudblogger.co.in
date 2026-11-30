if (!credentialId) {
    throw "[LAB][getCredentialRecord] credentialId is required";
}
var store = System.getModule("com.sandbox.credential").getCredentialStore();
var attribute = store.getAttributeWithKey(credentialId);
if (!attribute || !attribute.value) {
    throw "[LAB][getCredentialRecord] Credential not found: " + credentialId;
}
return String(attribute.value);
