# Changelog

## 1.2.1 - 2027-01-01
- `lab-windows-prepare-disks.ps1`: a Recovery partition behind C: is now moved to the end of the disk. Before, it was removed and the recovery tools ran from C:.
- Added the vRO package `in.co.cloudblogger.windowscustomdisks_v1.2.0_20270101.package` with both variants, including the new guest script.

## 1.2.0 - 2027-01-01
- Added a simpler variant that extends C: and brings any number of data disks online: cloud template, workflow script and guest script. Not in the vRO package.

## 1.1.0 - 2026-11-29
- Added the vRO package `in.co.cloudblogger.windowscustomdisks_v1.1.0_20261129.package` (workflow, Guest OS Script Engine, guest scripts, config element without the password).

## 1.1.0 - 2026-11-20
- Workflow `LAB - EBS - CompProv Post - Configure Windows Disks` 1.1.0: runs the guest script through Guest OS Script Engine instead of Run Script in Linux or Windows (Consolidated).
- Added the read-only check script `lab-windows-disk-check.ps1`.

## 1.0.1 - 2026-11-18
- Cloud template: `allocatePerInstance: true` on the data disks, so each disk gets its own row's SCSI controller, unit and size.

## 1.0.0 - 2026-11-18
- First version: cloud template, Compute Post Provision workflow and guest script.
