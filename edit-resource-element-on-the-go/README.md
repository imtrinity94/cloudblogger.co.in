# Edit Resource Element On-The-Go

![Edit text-based Resource Elements On-The-Go](https://cloudblogger.co.in/wp-content/uploads/2022/12/cloudblogger-banner-3357-resource-editor.png)

Edit a text-based resource element (`.yaml`, `.json`, `.xml`, `.sh`, `.ps1`, ...) right from an Orchestrator (vRO) workflow form, without exporting, editing in a text editor and importing it back. Every save lands in the resource element's version history, and you can set a new version from the form.

Companion to the cloudblogger.co.in post [Edit text-based Resource Elements On-The-Go](https://cloudblogger.co.in/2022/12/14/edit-text-based-resource-elements-on-the-go-cb10103/).

## What's inside

Package: `in.co.cloudblogger.editresourceelementonthego_v1.2.2_20261230.package`

### Workflow: `Edit Resource Element On-The-Go` (folder `CB`)

| Input | What it does |
| --- | --- |
| `RES_ELEM` | Resource element to edit |
| `MIME_TYPE` | Prefilled with the element's MIME type. For text files use `text/<extension>`, e.g. `text/yaml`, so the content shows in vRO |
| `VERSION` | Optional new version `x.y.z`. Leave empty to keep the current version |
| `CONTENT` | Prefilled with the current content on the second page; edit it and run |

### Module: `in.co.cloudblogger.resource`

| Action | Returns | What it does |
| --- | --- | --- |
| `commitResourceElementContent` | void | Saves the content through the vRO REST API so it lands in version history, optionally sets the MIME type and version, keeps the description. Falls back to the scripting API when it can't use REST (see below) |
| `getResourceElementContent` | string | Current content, used to prefill the form |
| `getResourceElementMimeType` | string | Current MIME type, used to prefill the form |

The `actions/` folder has every script as a plain `.js` file, and `workflows/` has the workflow schema, so you can read them without importing anything.

## Screenshots

From a real run on VCF Automation 9.1.1: `lab-vm-settings.yaml` saved at 1.0.0 with `flavor: large`, then changed to `flavor: small` at 1.0.1.

| | |
| --- | --- |
| ![Run form, Resource Properties](screenshots/01-run-form-properties.png) | **Form, page 1:** pick the resource element, MIME type, optional new version |
| ![Run form, Edit here](screenshots/02-run-form-edit-content.png) | **Form, page 2:** edit the content |
| ![Run log](screenshots/03-run-log.png) | **Run log:** content committed, version 1.0.0 -> 1.0.1 |
| ![Resource element after the save](screenshots/04-resource-general.png) | **Resource element:** new content, version 1.0.1, description kept |
| ![Version history](screenshots/05-resource-version-history.png) | **Version History:** every save is there (two entries per run: content, then version and description) |

## How saving works

1. **Default vRA host found** (Orchestrator embedded in VCF Automation or Aria Automation): the action calls Orchestrator's own REST API through the vRA plug-in's Default host, which handles the login (as the user running the workflow) and the certificate. `POST /vco/api/resources/{id}` uploads the content and creates a version history commit. The action then sets the MIME type with `resourceElement.mimeType`, and `PUT /vco/api/resources/{id}` sets the version and puts the description back.
2. **No default vRA host, or the REST call fails** (for example a standalone Orchestrator whose vRA host points to a different instance): it falls back to the scripting API, `setContentFromMimeAttachment`. The content is saved, but the save does not appear in version history and the version is not changed. The run log shows a warning saying so.

Why REST: a scripting API update changes the content but creates no version history entry, and `saveToVersionRepository()` is deprecated and no longer functional (Orchestrator logs exactly that on 9.1.1).

## Quick example

```javascript
// Inside any scriptable task
var res = Server.getResourceElementCategoryWithPath("LAB/Text").resourceElements[0];
System.getModule("in.co.cloudblogger.resource")
    .commitResourceElementContent(res, "flavor: small\n", "text/yaml", "1.0.1");
```

## Tested on

Version 1.2.2: VCF Operations Orchestrator 9.1.2 (build 25907470) embedded in VCF Automation: changing the MIME type on `.ps1`, `.sh`, `.json`, `.xml`, `.yaml`, `.txt` and extensionless elements, keeping it when the field is empty, non-ASCII content, and both fallback paths. The version history entries were checked on 9.1.1 with version 1.2.0; the REST calls that create them are the same.

Version 1.2.0: VCF Operations Orchestrator 9.1.1 (build 25643527) embedded in VCF Automation 9.1.1: REST path with and without a version bump, and both fallback paths (no default host, REST failure). Should also work on the Orchestrator embedded in Aria Automation 8.x.

## Notes

- `resourceElement.id` is undefined in scripting, so the action uses `System.getObjectId(resourceElement)`.
- The metadata `PUT` needs `category-id` and `mime-type` in the body, otherwise it fails with "The target folder does not exist".
- The REST upload ignores the `Content-Type` you send for the file and picks the MIME type from the file name: `.ps1` becomes `application/octet-stream`, `.yaml` becomes `application/x-yaml`. The metadata `PUT` can't change it. Setting `resourceElement.mimeType` after the upload does. (The screenshots are from 1.2.0, so they show `application/x-yaml`.)
- The upload request needs `charset=UTF-8` in its `Content-Type` header. Without it, characters such as `é` or `₹` are damaged.
- Each REST save creates two commits: one for the content, one for the metadata.
- Disclaimer: provided as is, without warranty. Test in a lab before using in production.
