# VCF Orchestrator Workflow Runs dashboard for VCF Operations

A VCF Operations dashboard that lists every VCF Orchestrator workflow run with its status, who started it, start and end time, and the error message. It sits on top of the VCF Orchestrator management pack built with [vcf-ops-mpb-mcp](https://github.com/imtrinity94/vcf-ops-mpb-mcp).

Companion to the cloudblogger.co.in post [A Workflow Runs dashboard for VCF Orchestrator in VCF Operations, built with vcf-ops-mpb-mcp](https://cloudblogger.co.in/?p=15041).

Tested on VCF Operations 9.1.1 and VCF Operations Orchestrator 9.1.1 embedded in VCF Automation.

## What's inside

| Path | What it is |
| --- | --- |
| `package/com.labops.monitoring_v1.1.0_20261211.package` | Orchestrator package: action `com.labops.monitoring/exportWorkflowRuns` 1.1.0, workflow `Lab Ops - Monitoring - Export Workflow Runs` and resource element `Lab Ops/Monitoring/labops-workflow-runs.json` |
| `actions/exportWorkflowRuns.js` | Readable source of the action |
| `vcf-operations/vcf-orchestrator-mpb-design.json` | Management Pack Builder design of the VCF Orchestrator pack (no credentials) |
| `vcf-operations/vro-workflow-runs-content.zip` | VCF Operations content: the two views and the dashboard |

## How it works

1. The workflow, scheduled every 10 minutes, reads every workflow token on the Orchestrator server and writes them as flat JSON into the resource element.
2. The management pack reads that element with one `GET /vco/api/resources/{id}` and creates a Workflow Run object per run.
3. The dashboard lists the runs for the Orchestrator server you select.

## Setup

1. Import the package into Orchestrator and schedule the workflow every 10 minutes. Keep the resource element's id: the pack reads it by id.
2. Import the design into Management Pack Builder, add the VCF Automation account, then build and install the pack.
3. Import the content ZIP in VCF Operations (Operations > Configurations > Import content).
4. Open the dashboard **VCF Orchestrator - Workflow Runs** and click your Orchestrator server.

## Known limits

- Run-log events and the server's failed, running and waiting counts still come from VCF Automation's `/vro/runs`, so they only cover runs started through VCF Automation.
- Dates are shown in UTC.
