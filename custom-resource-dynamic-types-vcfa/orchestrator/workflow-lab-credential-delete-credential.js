var LOG = "[LAB][LAB - Credential - Delete Credential] ";
if (!credential) {
    System.warn(LOG + "No credential given (already removed?), nothing to do");
} else {
    System.getModule("com.sandbox.credential").removeCredentialRecord(credential.id);
    System.log(LOG + "Deleted " + credential.id + " (" + credential.name + ")");
}
