/**
 * @action commitResourceElementContent (1.3.1)
 * @module in.co.cloudblogger.resource
 * @param {ResourceElement} resourceElement - Resource element to update
 * @param {string} content - New text content
 * @param {string} mimeType - Optional MIME type, e.g. text/yaml. Defaults to the element's current one
 * @param {string} version - Optional new version x.y.z. Defaults to the current version
 * @returns {void}
 * @description Saves the content through the vRO REST API (vRA plug-in Default host), so the
 *   change is committed to version history like a UI update, and optionally sets a new
 *   MIME type and version. Keeps the element's description. With no default vRA host, or if the REST
 *   call fails, it falls back to the scripting API with a warning: the content is saved, but
 *   the save does not appear in version history and the version is not changed.
 *   Prints the previous and the updated content with System.debug.
 */
var logPrefix = "[CB][commitResourceElementContent] ";

if (!resourceElement) {
    throw logPrefix + "resourceElement is required";
}
if (content === null || content === undefined) {
    throw logPrefix + "content is required";
}
if (version && !/^\d+\.\d+\.\d+$/.test(version)) {
    throw logPrefix + "version must look like x.y.z, got: " + version;
}

// resourceElement.id is undefined in scripting; use the object id
var resourceId = String(System.getObjectId(resourceElement));
var basePath = "/vco/api/resources/" + resourceId;

// Prints the stored content at debug level: once before the save (previous) and once after it (updated).
// Remove the calls to this function if your resource elements hold passwords or other secrets.
function debugStoredContent(label) {
    try {
        resourceElement.reload();
        var stored = resourceElement.getContentAsMimeAttachment();
        System.debug(logPrefix + label + " content of '" + resourceElement.name + "':\n" +
            (stored && stored.content ? stored.content : "(empty)"));
    } catch (debugError) {
        System.warn(logPrefix + label + " content could not be read for the debug log (" + debugError + ").");
    }
}

// Fallback: scripting API. Saves the content, but creates no version history entry
// and cannot change the version.
function saveWithScripting(reason) {
    System.warn(logPrefix + reason + " Falling back to the scripting API: the content is saved, " +
        "but this save will not appear in the version history" +
        (version ? " and the version is not changed to " + version : "") + ".");
    var attachment = new MimeAttachment();
    attachment.name = resourceElement.name;
    attachment.mimeType = mimeType ? mimeType : (resourceElement.mimeType ? resourceElement.mimeType : "text/plain");
    attachment.content = content;
    resourceElement.setContentFromMimeAttachment(attachment);
    System.log(logPrefix + "Content saved for '" + resourceElement.name + "' (scripting API)");
    debugStoredContent("Updated");
}

debugStoredContent("Previous");

// 1. Find the vRA plug-in Default host (handles auth and certificates)
var client = null;
try {
    var vraHost = VraHostManager.defaultHostData;
    if (vraHost) {
        client = vraHost.createRestClient();
    }
} catch (hostError) {
    System.debug(logPrefix + "vRA plug-in not usable: " + hostError);
}
if (!client) {
    saveWithScripting("No default vRA host found in the vRA plug-in.");
    return;
}

function executeOrThrow(request, step) {
    var response = client.execute(request);
    var statusCode = response.statusCode;
    if (statusCode < 200 || statusCode >= 300) {
        throw step + " failed, HTTP " + statusCode + ": " + response.contentAsString;
    }
    return response;
}

function readMetadata() {
    var getRequest = client.createRequest("GET", basePath, null);
    getRequest.setHeader("Accept", "application/vnd.o11n.resource.metadata+json;charset=UTF-8");
    return JSON.parse(executeOrThrow(getRequest, "Reading metadata").contentAsString);
}

// 2. Read metadata and upload the new content through REST (creates a version history commit)
var metadata;
var effectiveMimeType;
try {
    metadata = readMetadata();

    effectiveMimeType = mimeType ? mimeType : metadata["mime-type"];
    if (!effectiveMimeType) {
        effectiveMimeType = "text/plain";
    }

    var boundary = "vroResourceBoundary" + System.nextUUID().replace(/-/g, "");
    var crlf = "\r\n";
    var body = "--" + boundary + crlf +
        "Content-Disposition: form-data; name=\"file\"; filename=\"" + metadata.name + "\"" + crlf +
        "Content-Type: " + effectiveMimeType + crlf +
        crlf +
        content + crlf +
        "--" + boundary + "--" + crlf;

    // Without charset=UTF-8 the REST client sends the body as ISO-8859-1 and damages non-ASCII characters
    var postRequest = client.createRequest("POST", basePath, body);
    postRequest.setHeader("Content-Type", "multipart/form-data; boundary=" + boundary + "; charset=UTF-8");
    executeOrThrow(postRequest, "Uploading content");
} catch (restError) {
    saveWithScripting("REST save failed (" + restError + ").");
    return;
}
System.log(logPrefix + "Content committed for '" + metadata.name + "' (" + resourceId + ")");

// 3. Set the MIME type. The upload ignores the Content-Type sent and derives the type from the
// file name (.ps1 becomes application/octet-stream), and the metadata PUT cannot change it.
// Do this before the PUT, so that its commit can include the new type.
try {
    resourceElement.reload();
    resourceElement.mimeType = effectiveMimeType;
} catch (mimeError) {
    System.warn(logPrefix + "Content is committed, but the MIME type could not be set to " + effectiveMimeType + " (" + mimeError + ").");
}

// 4. Restore the description (the upload overwrites it) and set the version
var targetVersion = version ? version : metadata.version;
var newMetadata = {
    "id": resourceId,
    "name": metadata.name,
    "version": targetVersion,
    "description": metadata.description ? metadata.description : "",
    "category-id": metadata["category-id"],
    "mime-type": effectiveMimeType
};
try {
    var putRequest = client.createRequest("PUT", basePath, JSON.stringify(newMetadata));
    putRequest.setHeader("Content-Type", "application/json");
    executeOrThrow(putRequest, "Updating metadata");

    // Read back, so the log shows what is really stored
    var saved = readMetadata();
    System.log(logPrefix + "Version " + metadata.version + " -> " + saved.version +
        ", MIME type " + metadata["mime-type"] + " -> " + saved["mime-type"]);
    if (saved["mime-type"] !== effectiveMimeType) {
        System.warn(logPrefix + "Requested MIME type " + effectiveMimeType + ", but Orchestrator stored " + saved["mime-type"] + ".");
    }
} catch (metadataError) {
    System.warn(logPrefix + "Content is committed, but the version and description could not be updated or verified (" + metadataError + ").");
}
debugStoredContent("Updated");
