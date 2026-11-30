var LOG = "[LAB][LAB - Credential - Create Credential] ";
if (!name || !String(name).trim()) {
    throw LOG + "name is required";
}
if (!username || !String(username).trim()) {
    throw LOG + "username is required";
}
var module = System.getModule("com.sandbox.credential");

var existing = module.findAllCredentials("Credential", "");
for (var i = 0; i < existing.length; i++) {
    if (String(existing[i].name).toLowerCase() == String(name).trim().toLowerCase()) {
        throw LOG + "A credential named '" + name + "' already exists (" + existing[i].id + ")";
    }
}

var requester = "";
try {
    requester = System.getContext().getParameter("__metadata_userName") || "";
} catch (e) {
    requester = "";
}

var now = new Date().toISOString();
var record = {
    id: "cred-" + System.nextUUID(),
    name: String(name).trim(),
    username: String(username).trim(),
    system: system ? String(system) : "",
    owner: owner ? String(owner) : String(requester),
    description: description ? String(description) : "",
    createdAt: now,
    updatedAt: now,
    passwordRotatedAt: now,
    passwordRevealed: false
};

var secret = password;
if (!secret) {
    secret = module.generatePassword(passwordLengthChars || 20);
    System.log(LOG + "No password given, generated one");
}
module.saveCredentialRecord(JSON.stringify(record), secret);

// getObject() returns a proxy (type + id) that is serialised in the execution output.
// makeObject()/findForType() objects are dropped from the output on vRO 9.1.1, so VCFA would see no result.
credential = DynamicTypesManager.getObject("Sandbox", "Credential", record.id);
System.log(LOG + "Created " + record.id + " (" + record.name + ") owner=" + record.owner);
