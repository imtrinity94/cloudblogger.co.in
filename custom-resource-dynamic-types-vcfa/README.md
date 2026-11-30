# A custom resource in VCF Automation with Orchestrator Dynamic Types

Build a VCF Automation custom resource, `Custom.LAB.Credential`, on top of an Orchestrator Dynamic Type (`DynamicTypes:Sandbox.Credential`):

- a cloud template requests a lab service account (user name, system, owner, description, optional password)
- an Orchestrator workflow stores it in a configuration element, with the password as a SecureString (generated when left empty)
- three day-2 actions: **Rotate Password**, **Update Details** and **Reveal Password** (lab only)

Companion to the cloudblogger.co.in post *Custom resources in VCF Automation 9 with Orchestrator Dynamic Types: a real end-to-end example*.

**Tested on:** VCF Automation 9.1.1 (VM Apps organisation) with its embedded VCF Operations Orchestrator 9.1.1 (build 25643527), 30 Nov 2026.

## What's inside

| Path | What it is |
| --- | --- |
| `com.sandbox.credential_v1.0.0_20261130.package` | vRO package: action module `com.sandbox.credential` (4 finders, 6 helpers) and the 5 workflows |
| `cloud-template/lab-credential-standard.yaml` | Cloud template `LAB - Credential - Standard` |
| `orchestrator/setup-credential-dynamic-type.js` | One-time setup: configuration element, Dynamic Types namespace and type, finder bindings. Safe to run again |
| `orchestrator/action-*.js`, `orchestrator/workflow-*.js` | The scripts from the package, to read on GitHub |
| `vcfa/custom-resource-type.json` | Body for `POST /form-service/api/custom/resource-types` |
| `vcfa/resource-action-*.json` | Bodies for `POST /form-service/api/custom/resource-actions`, with request forms that hide the credential input |

Orchestrator objects in the package:

| Object | Name |
| --- | --- |
| Workflow | `LAB - Credential - Create Credential` 1.0.2 (folder `LAB/01 Catalog/Credential`) |
| Workflow | `LAB - Credential - Delete Credential` 1.0.0 (folder `LAB/01 Catalog/Credential`) |
| Workflow | `LAB - Credential - Rotate Password` 1.0.2 (folder `LAB/03 Day2/Credential`) |
| Workflow | `LAB - Credential - Update Details` 1.0.2 (folder `LAB/03 Day2/Credential`) |
| Workflow | `LAB - Credential - Reveal Password` 1.0.2 (folder `LAB/03 Day2/Credential`) |
| Actions | `com.sandbox.credential`: `findCredentialById`, `findAllCredentials`, `hasCredentialChildren`, `findCredentialRelation`, `makeCredentialObject`, `getCredentialStore`, `getCredentialRecord`, `saveCredentialRecord`, `removeCredentialRecord`, `generatePassword` |

The package does not include the configuration element or the Dynamic Type definition: run the setup script once after importing.

Peek inside the package without Orchestrator: [vRO Peekage](https://vro-peekage.vercel.app/?url=https%3A%2F%2Fgithub.com%2Fimtrinity94%2Fcloudblogger.co.in%2Fblob%2Fmain%2Fcustom-resource-dynamic-types-vcfa%2Fcom.sandbox.credential_v1.0.0_20261130.package)

## Setup

1. Import the package into Orchestrator.
2. Run `orchestrator/setup-credential-dynamic-type.js` once.
3. Create the custom resource and the three resource actions in VCF Automation (Design > Custom Resources / Resource Actions, or POST the `vcfa/*.json` bodies after replacing `<your-project-id>` and `<your-orchestrator-integration-id>`).
4. Import `cloud-template/lab-credential-standard.yaml` and deploy.

## Things to know

- Return `DynamicTypesManager.getObject()` from your create and day-2 workflows. On Orchestrator 9.1.1 an object from `makeObject()` or `Server.findForType()` is dropped from the workflow output, and the VCF Automation request fails with `status is empty ()`.
- Only `credential.*` on the deployed resource refreshes; the top-level properties are the create-time inputs.
- Reveal Password is for labs: while revealed, anyone who can see the deployment can read the password.
- Names follow my lab naming standard (`LAB`, `com.sandbox.*`). Rename before using them anywhere else.
