# Bulk delete VCF Automation deployments from Orchestrator

A VCF Operations Orchestrator workflow that lists the VCF Automation deployments and deletes the ones you pick, in one run.
It works from the Orchestrator client and as a VCF Automation catalog item.

Tested on VCF Operations Orchestrator 9.1.2 (build 25907470) embedded in VCF Automation 9.1.2 (December 2026):
a dry run and a real delete of two throwaway deployments, both from the Orchestrator API and as catalog requests.

| Path | What it is |
|------|------------|
| `LAB-Deployments-BulkDelete_v1.2.1_20261217.package` | vRO package: workflow `LAB - Deployments - Bulk Delete Deployments` (folder `LAB/Deployments`) with its input form, and 4 actions in `com.sandbox.deployments`. [Peek inside in vRO Peekage](https://vro-peekage.vercel.app/?url=https%3A%2F%2Fgithub.com%2Fimtrinity94%2Fcloudblogger.co.in%2Fblob%2Fmain%2Fbulk-delete-deployments%2FLAB-Deployments-BulkDelete_v1.2.1_20261217.package) |
| `workflow/bulk-delete-deployments.js` | The workflow's only script step, as plain JavaScript |
| `actions/*.js` | Every action as plain JavaScript, for reading without importing |

## How it works

- **Form, page 1:** an optional **Project** dropdown (`getProjectNames`) and a **Deployments to delete** multi-select (`getDeploymentChoices`).
  Each entry reads `name | project | status | owner`; the value is the deployment id. Changing the project reloads the list.
- **Form, page 2:** **Dry run** (on by default, only logs what would be deleted), **I confirm** (shown and required when dry run is off),
  **Wait for the deletes to finish** and **Timeout (minutes)**.
- The workflow checks every picked id against the deployments the running user can see, then submits the
  `Deployment.Delete` day-2 action for each one (`deleteDeployment`; falls back to `DELETE /deployment/api/deployments/{id}`).
  One failed delete does not stop the others. With waiting on, it polls each delete request every 10 s until it finishes or the timeout runs out.
- Outputs: `deletedNames`, `failedNames` and a one-line `summary`. The run fails at the end if any delete failed.
- All REST calls go through the VRA plug-in `Default` host with a per-user session, so the workflow lists and deletes **as the user who starts it**,
  with that user's own rights. Nothing is stored in configuration elements and there are no credentials in the package.

## Use it

1. Import the package into Orchestrator (the embedded one in VCF Automation, or an external one with the VRA plug-in `Default` host set to per-user session).
2. Run the workflow from the Orchestrator client, or publish it in VCF Automation:
   add the workflow to a content source of type Automation Orchestrator Workflow, then share that source with your project in a content sharing policy.

Always start with a dry run.

## Notes from building it

- **Why a multi-select and not a datagrid.** Version 1.0.0 used a datagrid with a tick column, which works in the Orchestrator client.
  As a catalog item it does not: when VCF Automation imports the form, every datagrid column becomes a list (`isMultiple: true`),
  and the catalog can't hand the rows to the workflow. A multi-select bound to an `Array/string` input works in both places.
- **Catalog items read a cached copy of the workflow's inputs.** After you change a workflow's inputs, re-importing the content source updates the form,
  but VCF Automation keeps its own copy of the workflow's input list until the next data collection of the Orchestrator integration.
  Until then, catalog requests can arrive with new inputs empty. Check `GET /vro/workflows/{id}?expand=true` in VCF Automation,
  wait for it to show the new inputs, then test the catalog item.
- **No conditional visibility in the form (1.2.1).** In VCF Automation 9.1 a vRO form field with a "show only when" condition
  (for example `confirmDelete` shown only when `dryRun` is false) crashes the catalog request page: the browser console shows
  `TypeError: Cannot convert undefined or null to object` in `registerConditionalContext`, and the page stays on "Loading..." with Submit disabled.
  The same form works in the Orchestrator client. 1.2.1 shows all fields; the workflow itself still refuses a real delete without `confirmDelete`.
- Every catalog request of an Orchestrator workflow item leaves a deployment record behind (it has no resources). Delete them when you are done testing.

Not affiliated with VMware by Broadcom. Provided as is: test it in a lab first, and run a dry run before any real delete.
