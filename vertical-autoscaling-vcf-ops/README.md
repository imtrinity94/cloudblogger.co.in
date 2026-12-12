# Vertical autoscaling with VCF Operations and VCF Operations Orchestrator

Files for the cloudblogger.co.in post on scaling up VM CPU, memory and disk automatically when a VCF Operations alert fires.

Tested on VCF Automation 9.1.2 (embedded VCF Operations Orchestrator 9.1.2) and VCF Operations 9.1.2.

| Folder | What is in it |
|---|---|
| `ansible/` | AWX playbook that extends an LVM-backed Linux filesystem onto a newly added VMDK |
| `guest-scripts/` | PowerShell scripts run inside Windows guests through the Guest OS Script Engine (`lab-autoscale-test-*` are test helpers only) |
| `cloud-templates/` | VCF Automation test templates (Windows 2022 and Ubuntu 24.04) tagged `autoscale:scalable` |
| `orchestrator/` | vRO package `com.sandbox.autoscale` 1.1.0: 4 workflows (Scale Up CPU, Memory, Disk and the alert dispatcher), 17 actions, 4 config elements, 6 resource elements. Passwords and tokens are not included; fill them in after import |
| `vcf-operations/` | Symptom definitions, alert definitions and the custom group, plus `Import-LabAutoscaleOpsContent.ps1`, which creates them, enables the alerts in a policy and prints the alert ids for `alertWorkflowMap` |

Notes:

- New alert definitions do nothing until they are enabled in the policy that applies to your VMs. The importer handles this. If you create the alerts by hand, enable them in the policy yourself.
- The alert dispatcher workflow needs a vRO scheduled task (every 5 minutes) to run it.
- See `CHANGELOG.md` for versions.

Full walkthrough: see the blog post on https://cloudblogger.co.in.
