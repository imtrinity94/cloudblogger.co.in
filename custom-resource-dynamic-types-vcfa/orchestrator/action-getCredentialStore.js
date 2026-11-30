var STORE_PATH = "LAB/Credentials";
var STORE_NAME = "LAB_CredentialStore";

var category = Server.getConfigurationElementCategoryWithPath(STORE_PATH);
if (!category) {
    throw "[LAB][getCredentialStore] Configuration element folder not found: " + STORE_PATH;
}
var elements = category.configurationElements;
for (var i = 0; i < elements.length; i++) {
    if (elements[i].name == STORE_NAME) {
        return elements[i];
    }
}
throw "[LAB][getCredentialStore] Configuration element not found: " + STORE_PATH + "/" + STORE_NAME;
