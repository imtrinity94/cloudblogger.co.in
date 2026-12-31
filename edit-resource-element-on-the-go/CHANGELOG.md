# Changelog

All changes to Edit Resource Element On-The-Go, newest first.

## 1.3.1 (2026-12-31)

- The version field now shows the resource element's current version, like the MIME type does. Change it to set a new version, or leave it as it is to keep it. The label is now **Version (x.y.z)**.
- New action `getResourceElementVersion` 1.0.0, used to prefill that field.
- `commitResourceElementContent` 1.3.1 prints the previous and the updated content with `System.debug`. **The full content goes into the run log**, so remove the `debugStoredContent(...)` calls if your resource elements hold secrets.
- The resource element field on the form is now a value picker instead of a tree picker.
- Workflow "Edit Resource Element On-The-Go" updated to 1.2.0.
- Version history entries checked on the Orchestrator 9.1.2 embedded in VCF Automation.
- 1.3.0 was not published.

## 1.2.2 (2026-12-30)

- Fixed: non-ASCII characters in the content (for example `é`, `₹`, `日本`) were damaged by the REST save. The upload is now sent as UTF-8. **This affects 1.1.0 and 1.2.0: if you saved such content with them, check it and save it again.**
- Fixed: the MIME type could not be changed. The REST upload ignores the type it is given and picks one from the file name, so a `.ps1` always went back to `application/octet-stream`. The action now sets the MIME type after the upload.
- The run log now shows the version and MIME type that are really stored, read back after the save, and warns if the MIME type differs from the one you asked for.
- `text/yaml` now stays `text/yaml` instead of becoming `application/x-yaml`.
- Only `commitResourceElementContent` changed. The workflow (1.1.1) and its form are the same.
- Tested on the Orchestrator 9.1.2 embedded in VCF Automation.

## 1.2.0 (2026-11-20)

- `commitResourceElementContent` 1.2.0: falls back to the scripting API (`setContentFromMimeAttachment`) when there is no default vRA host in the vRA plug-in, or when the REST save fails (for example a standalone Orchestrator whose vRA host points to a different instance). The content is still saved; a warning in the run log says the save won't appear in version history and the version is not changed.
- If the content is committed but the metadata update fails, the action now logs a warning instead of failing the workflow.
- Everything now lives in the `edit-resource-element-on-the-go/` folder: package `in.co.cloudblogger.editresourceelementonthego_v1.2.0_20261120.package`, README, this changelog, the action scripts in `actions/` and the workflow schema in `workflows/`.

## 1.1.0 (2026-11-18)

- Saves now go through the vRO REST API (via the vRA plug-in Default host), so every save creates a commit in the resource element's version history. The scripting API (`setContentFromMimeAttachment`) changes content without history, and `saveToVersionRepository()` is deprecated and no longer functional.
- New optional **New Version (x.y.z)** input to set the resource element's version on save.
- The element's description and MIME type are kept after a save (a REST content upload overwrites the description).
- Actions moved to module `in.co.cloudblogger.resource`: `commitResourceElementContent`, `getResourceElementContent`, `getResourceElementMimeType`.
- Workflow "Edit Resource Element On-The-Go" updated to 1.1.1.
- Tested on VCF Automation 9.1.1 embedded Orchestrator; should work on embedded Orchestrator in vRA / Aria Automation 8.x.

## 1.0.0 (2022-12-14)

- First release: edit a text-based resource element from a workflow form.
