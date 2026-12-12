/**
 * com.sandbox.terraform/getConfigElementValues
 * @param {string} categoryPath
 * @param {string} elementName
 */
var logPrefix = "[LAB][getConfigElementValues] ";
if (!categoryPath || !elementName) { throw logPrefix + "categoryPath and elementName are required"; }
var category = Server.getConfigurationElementCategoryWithPath("" + categoryPath);
if (!category) { throw logPrefix + "config element folder " + categoryPath + " not found"; }
var element = null;
var elements = category.configurationElements;
for (var i = 0; i < elements.length; i++) {
    if (elements[i].name === "" + elementName) { element = elements[i]; break; }
}
if (!element) { throw logPrefix + "config element " + categoryPath + "/" + elementName + " not found"; }
var values = new Properties();
var attributes = element.attributes;
for (var j = 0; j < attributes.length; j++) {
    values.put(attributes[j].name, attributes[j].value);
}
return values;
