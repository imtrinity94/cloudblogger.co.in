# Guest OS Script Engine

![Guest OS Script Engine: one Orchestrator workflow for scripts inside any VM](https://cloudblogger.co.in/wp-content/uploads/2026/11/cloudblogger-banner-14539-guest-os-script-engine.png)

One Orchestrator (vRO) workflow that runs Bash, PowerShell or Batch scripts inside Linux and Windows VMs through VMware Tools. It copies the script into the guest, runs it, waits for it to finish and returns the output and the exit code. No SSH, WinRM or network path to the VM is needed.

Companion to the cloudblogger.co.in post [Guest OS Script Engine: one Orchestrator workflow for scripts inside any VM](https://cloudblogger.co.in/?p=14539).

## What's inside

Package: `in.co.cloudblogger.guestosscriptengine_v1.2.0_20261129.package`

### Workflow: `Guest OS Script Engine` 1.2.0 (folder `Automation Library/Guest Operations`)

| Input | Type | Required | What it's for |
| --- | --- | --- | --- |
| `vm` | VC:VirtualMachine | Yes | The VM to run the script in. Powered on, with VMware Tools running |
| `scriptType` | string | Yes | `bash`, `sh`, `shell`, `powershell`, `batch` or `bat`. Checked against the guest OS |
| `vmUsername` | string | Yes | Guest OS account |
| `vmPassword` | SecureString | Yes | Guest OS password. Keep it in a configuration element, not in code |
| `resourceElement` | ResourceElement | Yes | The script body, nothing else |
| `scriptVariables` | Properties | No | Values for `[KEY]` placeholders in the script, inserted exactly as given. `[hostname]` defaults to the VM name |
| `toolsErrorRetryMax` | string | No | How often to re-check VMware Tools readiness (default 5) |
| `debug` | boolean | No | Extra logging. Variable values are never logged |
| `scriptTimeoutSec` | number | No | Maximum run time in seconds. Empty or 0 means 360 |
| `scriptWorkingDirectory` | string | No | Guest folder for the temporary files. Empty means `C:\Windows\Temp` or `/tmp` |

| Output | Type | What it is |
| --- | --- | --- |
| `scriptOutputTextOut` | string | stdout and stderr together |
| `scriptExitCodeOut` | string | The script's exit code. A non-zero exit code does **not** fail the workflow |

### Also in the package

| Item | What it is |
| --- | --- |
| Action `com.vmware.coe.vcenter.vm.guest/getVmGuestFamily` | Returns `vm.guest.guestFamily` |
| Resource element `cmdANSI.exe` | Windows helper that cleans up the output encoding |

### Plain files

| Path | What it is |
| --- | --- |
| `workflows/Guest OS Script Engine.xml` | Workflow schema |
| `workflows/consolidated-task.js` | The scriptable task as plain JavaScript (ES5) |
| `actions/getVmGuestFamily.js` | The action script |
| `scripts/lab-gse-demo.sh` | Demo script used in the post |
| `CHANGELOG.md` | Version history and open issues |

## Screenshots

From real runs on VCF Automation 9.1.1.

| | |
| --- | --- |
| ![Workflow summary](screenshots/00-workflow-summary.png) | **Workflow summary:** version, folder and description with the flow |
| ![Inputs and outputs](screenshots/02-workflow-inputs-outputs.png) | **Inputs and outputs** |
| ![Successful run](screenshots/01-successful-run-log.png) | **Successful run:** the demo script on a Linux VM |
| ![Failed run](screenshots/03-failed-run-type-mismatch.png) | **Failed run:** PowerShell asked for on a Linux VM, stopped before anything touches the guest |

## How it works

1. Validate the inputs (`vm` and `resourceElement` are required).
2. Concurrency guard: wait while another run is active on the same VM (30 s, up to 12 times).
3. Readiness check: VM powered on and VMware Tools ready, retried `toolsErrorRetryMax` times.
4. Detect the guest OS family and check that `scriptType` matches it, before anything is copied.
5. Replace `[KEY]` placeholders from `scriptVariables`.
6. Log in to the guest, upload the script, run it with bash, powershell.exe or cmd.exe, and poll every 5 seconds until it ends or times out (the guest process is terminated on timeout).
7. Download the output and return it with the exit code.
8. Clean up the guest and Orchestrator temporary files, on success and on failure.

## Quick example

```javascript
// Inside any scriptable task. vm, guestUsername, guestPassword and scriptElement are your own inputs.
var engine = Server.getWorkflowWithId("83a44b2f-24fa-40cc-b786-a805ba7e3f89"); // Guest OS Script Engine
var vars = new Properties();
vars.put("GREETING", "Hello from Orchestrator");

var params = new Properties();
params.put("vm", vm);
params.put("scriptType", "bash");
params.put("vmUsername", guestUsername);
params.put("vmPassword", guestPassword);
params.put("resourceElement", scriptElement);
params.put("scriptVariables", vars);
params.put("scriptTimeoutSec", 120);

var token = engine.execute(params);
// Wait with a deadline, then check token.state and scriptExitCodeOut. The post has the full version.
```

## Tested on

VCF Operations Orchestrator 9.1.1 (build 25643527) embedded in VCF Automation 9.1.1, against an Ubuntu VM (Bash) and a Windows Server 2022 VM (PowerShell and Batch) on vSphere 9. The post lists every scenario tested.

## Notes

- Always check `scriptExitCodeOut`: the workflow only fails when it can't run the script.
- PowerShell output starts with a UTF-8 byte order mark; strip `\uFEFF` before parsing.
- Look the workflow up by ID, not by name; the ID stays the same after a package import.
- `cmdANSI.exe` comes from the original VMware workflow this one grew out of.
- Open issues are listed at the end of `CHANGELOG.md`.
- Disclaimer: not affiliated with VMware by Broadcom. Provided as is, without warranty. Test in a lab before using in production.
