var LOG = "[LABOPS][exportWorkflowRuns] ";
var CATEGORY_PATH = "Lab Ops/Monitoring";
var ELEMENT_NAME = "labops-workflow-runs.json";
var SELF_WORKFLOW_NAME = "Lab Ops - Monitoring - Export Workflow Runs";
var MAX_ERROR_LENGTH = 500;

function toEpoch(dateObj) {
    if (!dateObj) {
        return null;
    }
    try {
        return dateObj.getTime();
    } catch (e) {
        return null;
    }
}

function pad(n) {
    return n < 10 ? "0" + n : String(n);
}

function toText(epoch) {
    if (epoch === null) {
        return "";
    }
    var d = new Date(epoch);
    return d.getUTCFullYear() + "-" + pad(d.getUTCMonth() + 1) + "-" + pad(d.getUTCDate()) + " " +
        pad(d.getUTCHours()) + ":" + pad(d.getUTCMinutes()) + ":" + pad(d.getUTCSeconds()) + " UTC";
}

function firstLine(text) {
    if (!text) {
        return "";
    }
    var s = String(text);
    var nl = s.indexOf("\n");
    if (nl !== -1) {
        s = s.substring(0, nl);
    }
    if (s.length > MAX_ERROR_LENGTH) {
        s = s.substring(0, MAX_ERROR_LENGTH);
    }
    return s;
}

var tokens = Server.findAllForType("WorkflowToken", "");
if (!tokens) {
    tokens = [];
}
var runs = [];
for (var i = 0; i < tokens.length; i++) {
    var t = tokens[i];
    if (t.name === SELF_WORKFLOW_NAME) {
        continue;
    }
    var workflowId = "";
    try {
        workflowId = t.rootWorkflow ? t.rootWorkflow.id : "";
    } catch (e1) {
        workflowId = "";
    }
    var startMs = toEpoch(t.startDateAsDate);
    var endMs = toEpoch(t.endDateAsDate);
    runs.push({
        id: t.id,
        name: t.name,
        workflowId: workflowId,
        state: t.state,
        startedOn: toText(startMs),
        completedOn: toText(endMs),
        startedOnMs: startMs,
        startedBy: t.runningUserName || "",
        error: firstLine(t.exception)
    });
}

var mime = new MimeAttachment();
mime.name = ELEMENT_NAME;
mime.mimeType = "application/json";
mime.content = JSON.stringify({total: runs.length, generatedOn: new Date().getTime(), runs: runs});

var element = null;
var category = Server.getResourceElementCategoryWithPath(CATEGORY_PATH);
if (category) {
    var elements = category.allResourceElements;
    for (var j = 0; j < elements.length; j++) {
        if (elements[j].name === ELEMENT_NAME) {
            element = elements[j];
            break;
        }
    }
}
try {
    if (element) {
        element.setContentFromMimeAttachment(mime);
    } else {
        Server.createResourceElement(CATEGORY_PATH, ELEMENT_NAME, mime, "application/json");
    }
} catch (e2) {
    throw LOG + "Could not write " + CATEGORY_PATH + "/" + ELEMENT_NAME + ": " + e2;
}
System.log(LOG + "Wrote " + runs.length + " runs to " + CATEGORY_PATH + "/" + ELEMENT_NAME);
return runs.length;
