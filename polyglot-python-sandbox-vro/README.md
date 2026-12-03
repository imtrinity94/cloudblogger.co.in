# Python Polyglot sandbox in VCF Operations Orchestrator

![Inside the Python Polyglot sandbox in VCF Operations Orchestrator 9.1](cloudblogger-banner-14793-polyglot-sandbox.png)

Six Python actions and one workflow that show how a Python Polyglot run behaves on Orchestrator 9.1.1: who it runs as, where it runs, what happens to files in `/tmp` between runs, how to run scripts with `subprocess`, what the `context` object holds, and how to keep state between runs in a resource element.

Companion to the cloudblogger.co.in post *Inside the Python Polyglot sandbox in VCF Operations Orchestrator 9.1*.

## What's inside

Package: `in.co.cloudblogger.polyglot_v1.0.0_20261203.package`
Action module: `in.co.cloudblogger.polyglot` (runtime `python:3.14`)

| Action | Returns | What it does |
| --- | --- | --- |
| `inspectPolyglotSandbox` | Properties | Python version, runner user, working directory, temp directory and free space, CPU count, memory limit, and which appliance paths are reachable |
| `testSandboxPersistence` | Properties | Lists marker files earlier runs left in `/tmp` and the working directory (owner, mode, readable or not), then writes its own marker |
| `runScriptInSandbox` | Properties | Writes a shell script and a Python script to a private temp folder, runs both with `subprocess`, returns output and exit codes, and checks which tools are on the path |
| `benchmarkSandbox` | Properties | Bounded CPU (1 vs N processes), memory and disk check (inputs `processes`, `memoryMb`, `diskMb`) |
| `describePolyglotContext` | Properties | Keys of the handler's `context` object and the type of each value (no values, some are tokens) |
| `updateRunState` | string | Takes the previous state as a JSON string, adds this run, returns the new state as a JSON string |

Workflow: `CB - Polyglot - Keep State Between Runs` (folder `CloudBlogger/Polyglot`). Reads the state from resource element `CB/State/cb-polyglot-state.json`, runs `updateRunState`, and saves the result back. The resource element and its folder are created on the first run.

The `actions/` folder has the Python sources and `workflows/` the two scriptable tasks as plain files, so you can read them without importing anything.

## How to use

1. Import the package in Orchestrator (Assets > Packages > Import).
2. Run any action from the action editor and read its result.
3. Run the workflow twice and watch the run count carry on in the log.

On an Orchestrator without the `python:3.14` runtime, switch the actions to the Python runtime you have.

## Tested on

VCF Operations Orchestrator 9.1.1 (build 25643527), embedded in VCF Automation 9.1.1, `python:3.14` runtime (Python 3.14.5).

## Notes

- `testSandboxPersistence` leaves its marker files in `/tmp`, and no later run can delete them (sticky `/tmp`, different runner users). Run it a few times only.
- `benchmarkSandbox` caps its inputs (8 processes, 1024 MB, 512 MB), but it still uses the CPU, memory and `/tmp` that every Polyglot run shares with Orchestrator. Don't run it on a busy production Orchestrator.
- Disclaimer: provided as is, without warranty. Test in a lab before using in production.
