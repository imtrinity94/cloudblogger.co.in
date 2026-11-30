if (!id) {
    return null;
}
var module = System.getModule("com.sandbox.credential");
var store = module.getCredentialStore();
var attribute = store.getAttributeWithKey(id);
if (!attribute || !attribute.value) {
    return null;
}
return module.makeCredentialObject(attribute.value);
