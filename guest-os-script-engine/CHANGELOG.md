# Changelog: Guest OS Script Engine

Orchestrator workflow `Guest OS Script Engine`, folder `Automation Library/Guest Operations`.
Author: Mayank Goyal (mayankgoyalmax@gmail.com). Newest first.

## 1.2.0 (2026-11-19)
- New optional input `scriptTimeoutSec` (number): maximum run time in seconds. Empty or 0 = 360. A negative or non-numeric value fails with a clear error.
- New optional input `scriptWorkingDirectory` (string): guest folder for the temporary script and output files. Empty = `C:\Windows\Temp` (Windows) or `/tmp` (Linux).
- Removed the legacy serialized Resource Element format (`#[#...#]#`). It could not work on any version, because `Properties` has no `fromStringRepresentation` method. Resource Element content is now always the raw script body.
- Existing callers need no change: both new inputs are optional and default to the old behaviour.

## 1.1.0 (2026-11-19)
Bug fixes, no change to inputs or outputs:
- `$` in `scriptVariables` values is now substituted literally (`Pa$$word` used to reach the guest as `Pa$word`).
- Debug mode no longer logs variable values or the substituted script.
- Guest and Orchestrator temporary files are removed on failure as well as on success.
- On timeout the guest process is terminated.
- A real exit code of -1 is no longer reported as a timeout.
- Script type is checked against the guest OS before any file is copied to the guest.
- `typeLower` is set before it is first used.
- Script header corrected for the timeout and working directory settings.

## 1.0.1 (2026-11-19)
- Copied from `Run Script in Linux or Windows (Consolidated)` 1.0.0 and renamed to `Guest OS Script Engine`.
- Moved to `Automation Library/Guest Operations`.
- Description now lists the flow, author, version and date. No logic change.

## 1.0.0
- Initial version, as `Run Script in Linux or Windows (Consolidated)`.

## Known issues (open)
- A powered-off VM waits through the VMware Tools retries and then reports "VM Tools not ready" instead of "powered off".
- Windows: the cmdAnsi step leaves one 0-byte `vro-out-*.txt.clean` file in the working directory per run.
- Linux: on timeout only the top-level shell is terminated; commands it started keep running.
- PowerShell: output starts with a UTF-8 byte order mark.
