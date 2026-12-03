var LOG = "[CB][Keep State Between Runs] ";
var mime = new MimeAttachment();
mime.name = stateElementName;
mime.mimeType = "application/json";
mime.content = stateJson;

var element = null;
var category = Server.getResourceElementCategoryWithPath(stateCategoryPath);
if (category) {
    var elements = category.resourceElements;
    for (var i = 0; i < elements.length; i++) {
        if (elements[i].name === stateElementName) {
            element = elements[i];
            break;
        }
    }
}
if (element) {
    element.setContentFromMimeAttachment(mime);
} else {
    Server.createResourceElement(stateCategoryPath, stateElementName, mime, "application/json");
}
newState = stateJson;
System.log(LOG + "Run count is now " + JSON.parse(stateJson).runCount);
