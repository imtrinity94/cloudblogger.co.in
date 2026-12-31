# Bulk delete VCF Automation deployments from Orchestrator

A VCF Operations Orchestrator workflow that lists the VCF Automation deployments and deletes the ones you pick, in one run.
It works from the Orchestrator client and as a VCF Automation catalog item.

Tested on VCF Operations Orchestrator 9.1.2 (build 25907470) embedded in VCF Automation 9.1.2 (December 2026):
a dry run and a real delete of two throwaway deployments, both from the Orchestrator API and as catalog requests.

| Path | What it is |
|------|------------|
| `Bulk-Delete-Deployments_v1.2.6_20261223.package` | vRO package: workflow `Bulk Delete Deployments` (folder `LAB/Deployments`) with its input form, and 6 actions in `com.sandbox.deployments`. [Peek inside in vRO Peekage](https://vro-peekage.vercel.app/?url=https%3A%2F%2Fgithub.com%2Fimtrinity94%2Fcloudblogger.co.in%2Fblob%2Fmain%2Fbulk-delete-deployments%2FBulk-Delete-Deployments_v1.2.6_20261223.package) |
| `form/bulk-delete-deployments.form.json` | The VCF Automation catalog custom form (layout and schema), including the read-only Request name field |
| `form/bulk-delete-deployments.css` | CSS for the VCF Automation catalog custom form: big Dual List boxes labelled Available / Will be deleted, taller or shorter by dragging their bottom-right corner |
| `workflow/bulk-delete-deployments.js` | The workflow's only script step, as plain JavaScript |
| `actions/*.js` | Every action as plain JavaScript, for reading without importing |

## How it works

- **Request name** (catalog only, read-only, `getRequestName`): `Bulk Delete - <date time> - Dry run|Delete`, so each request's record in Deployments has a readable name instead of `deployment_<uuid>`.
- **Show deployments from project** dropdown (`getProjectChoices`): **All projects** by default, or one project to narrow the list. It only filters the list; it is not the project the request is recorded under (1.2.6 renamed it from "Project" for that reason).
- **Deployments to delete (Ctrl+click or Shift+click to pick several, then move them to the right box)**, a Dual List (`getDeploymentChoices`): move each deployment to delete into the right-hand box. Ctrl+click picks scattered entries, Shift+click a range.
  That box is exactly what will be deleted, so you can check it before you submit.
  Each entry is the deployment name, plus `(project)` when All projects is picked; the value is the deployment id. Changing the project reloads the list.
- **Dry run** (on by default, only logs what would be deleted). **I confirm** appears, and is required, only when dry run is off.
- **Wait for the deletes to finish**, with **Timeout (minutes)** shown only while waiting is on.
- The workflow checks every picked id against the deployments the running user can see, then submits the
  `Deployment.Delete` day-2 action for each one (`deleteDeployment`; falls back to `DELETE /deployment/api/deployments/{id}`).
  One failed delete does not stop the others. With waiting on, it polls each delete request every 10 s until it finishes or the timeout runs out.
  It also refuses a real delete without `confirmDelete`, whatever the form shows.
- Outputs: `deletedNames`, `failedNames` and a one-line `summary`. The run fails at the end if any delete failed.
- All REST calls go through the VRA plug-in `Default` host with a per-user session, so the workflow lists and deletes **as the user who starts it**,
  with that user's own rights. Nothing is stored in configuration elements and there are no credentials in the package.

## Use it

1. Import the package into Orchestrator (the embedded one in VCF Automation, or an external one with the VRA plug-in `Default` host set to per-user session).
2. Run the workflow from the Orchestrator client, or publish it in VCF Automation:
   add the workflow to a content source of type Automation Orchestrator Workflow, then share that source with your project in a content sharing policy.
3. In the catalog item's custom form, paste `form/bulk-delete-deployments.css` into the form's CSS (or send it as the `styles` property of the form).
   Without it the Dual List works, but its boxes are narrow.
   `form/bulk-delete-deployments.form.json` is the whole custom form, if you'd rather paste it than build it (it adds the Request name field).
4. Optional: set `delete-vms-in-bulk-256.png` as the catalog item's icon.

Always start with a dry run.

## Notes from building it

- **Why not a datagrid.** Version 1.0.0 used a datagrid with a tick column, which works in the Orchestrator client.
  As a catalog item it does not: when VCF Automation imports the form, every datagrid column becomes a list (`isMultiple: true`),
  and the catalog can't hand the rows to the workflow. A list field bound to an `Array/string` input works in both places.
- **No tick-box list display.** VCF Automation 9.1 has no "checkbox list" display for an array of strings.
  `checkbox` on an array renders one single tick box, and `valuePicker` on plain strings is just a text box.
  **Dual list** shows every entry at once and you move the ones you want across. Out of the box its two boxes are narrow (about 22 characters)
  and the field has no width or height setting. 1.2.2 used it, 1.2.3 went back to a multi-select with short labels.
- **Why the Dual List came back (1.2.4).** In a multi-select a plain click replaces the selection and Ctrl+click adds to it,
  so it is easy to submit with one more entry selected than you meant, and nothing on screen lists the selection on its own.
  With a Dual List the right-hand box is the delete list. The catalog custom form's own CSS (`styles`) fixes the size:
  `form/bulk-delete-deployments.css` makes the field full width with two equal boxes about 26 rows tall,
  labels them "Available" and "Will be deleted" (red border), and adds zebra rows, hover and a selected-row highlight.
  The custom form adds `cf-renderer-main` in front of each selector, and the field's host element (`cf-dual-list#deploymentIds`)
  needs `!important` on its width to get past the form grid.
- **Conditional visibility: write every case, no catch-all.** The usual vRO condition
  `[{"equals":{"dryRun":false},"value":true},{"value":false}]` (the last entry is the "otherwise" case) crashes the VCF Automation 9.1
  catalog request page: the console shows `TypeError: Cannot convert undefined or null to object` in `registerConditionalContext`,
  and the page stays on "Loading..." with Submit disabled. The catch-all entry has no condition key, and the catalog page tries to read one.
  Writing an explicit case per value works in both the catalog and the Orchestrator client:
  `[{"equals":{"dryRun":false},"value":true},{"equals":{"dryRun":true},"value":false}]`.
  The same applies to conditional **required** (1.2.1 dropped the conditions; 1.2.2 brings them back in this format).
- **A non-required dropdown gets a blank first entry** in the catalog. The Show deployments from project field is required with the default `*` ("All projects"), so there is no blank.
- **Catalog items read a cached copy of the workflow.** After you change a workflow's inputs, name or version, VCF Automation keeps its own copy
  until the next data collection of the Orchestrator integration; check `GET /vro/workflows/{id}` in VCF Automation before re-importing the content source.
  Every re-import (even with nothing changed) switches the custom request form off and puts the Orchestrator form back in its place, CSS included,
  and VCF Automation also re-imports the source by itself (as `system-user`, seen a few times a day in my lab). Enable the custom form again afterwards
  (Customize form > Enable > Save, or POST `form/bulk-delete-deployments.form.json` and the CSS to `/form-service/api/forms` with `status: on`).
  If it keeps happening, one option is a small scheduled workflow (e.g. every 15 minutes): it reads the form from /form-service/api/forms/{id} and, if it is off,
  POSTs the saved form body (form JSON, CSS, status: on, kept in a resource element) back. The schedule runs as the user who created it,
  so that user needs rights to edit catalog custom forms, and its saved copy must be updated whenever you change the form.
  With the custom form off, the catalog shows its own **Deployment Name** (empty) and **Project** fields next to the workflow's inputs and the Dual List loses its CSS.
- Every catalog request of an Orchestrator workflow item leaves a deployment record behind (it has no resources). Without a name it is called `deployment_<uuid>`.
  1.2.5 gives the custom form's built-in `deploymentName` field a computed value from `getRequestName` (date, time to the second, and Dry run or Delete), read-only.
  Delete the records when you no longer need them.

Not affiliated with VMware by Broadcom. Provided as is: test it in a lab first, and run a dry run before any real delete.
