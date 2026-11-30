if (!credentialId) {
    throw "[LAB][removeCredentialRecord] credentialId is required";
}
var store = System.getModule("com.sandbox.credential").getCredentialStore();
if (store.getAttributeWithKey(credentialId)) {
    store.removeAttributeWithKey(credentialId);
}
if (store.getAttributeWithKey(credentialId + "_password")) {
    store.removeAttributeWithKey(credentialId + "_password");
}
System.log("[LAB][removeCredentialRecord] Removed credential " + credentialId);
