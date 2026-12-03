var LOG = "[CB][Keep State Between Runs] ";
previousState = "";
var category = Server.getResourceElementCategoryWithPath(stateCategoryPath);
if (category) {
    var elements = category.resourceElements;
    for (var i = 0; i < elements.length; i++) {
        if (elements[i].name === stateElementName) {
            previousState = String(elements[i].getContentAsMimeAttachment().content);
            break;
        }
    }
}
System.log(LOG + (previousState ? "Found saved state: " + previousState : "No saved state yet, first run"));
