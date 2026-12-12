# Vertical autoscaling with VCF Operations and VCF Operations Orchestrator

Files for the cloudblogger.co.in post on scaling up VM CPU, memory and disk automatically when a VCF Operations alert fires.

| Folder | What is in it |
|---|---|
| `ansible/` | AWX playbook that extends an LVM-backed Linux filesystem onto a newly added VMDK |
| `guest-scripts/` | PowerShell scripts run inside Windows guests through the Guest OS Script Engine |
| `cloud-templates/` | VCF Automation test templates (Windows 2022 and Ubuntu 24.04) tagged `autoscale:scalable` |
| `orchestrator/` | vRO package `com.sandbox.autoscale` (workflows, actions, config elements, resource elements) |
| `vcf-operations/` | Symptom and alert definitions used in the post |

Full walkthrough: see the blog post on https://cloudblogger.co.in.
