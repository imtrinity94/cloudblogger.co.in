# Changelog

## 1.2.0 - 2026-11-30
- Workflow `LAB - EBS - CompProv Post - Attach Multi-Writer Disk` 1.2.0: guest steps run through Guest OS Script Engine instead of Run Script in Linux or Windows (Consolidated).
- Resource element `lab-shared-disk-guest.ps1` and config element `LAB_MultiWriterDisk` baselined at 1.0.0; cloud template released as 1.0.0.
- Added the vRO package `in.co.cloudblogger.multiwriterdisk_v1.2.0_20261130.package` (workflow, Guest OS Script Engine, guest script, config element without the password).

## 1.1.0 - 2026-11-19
- Workflow: added a Linux path (`labSharedDiskOs: linux`) for a GFS2 template, waiting on the cloud-init status in `guestinfo.lab.gfs2.status`.

## 1.0.1 - 2026-11-14
- Workflow: SCSI controllers are found by their `sharedBus` property, because `instanceof VcVirtualSCSIController` is false in Orchestrator 9.1.1.

## 1.0.0 - 2026-11-14
- First version: cloud template, Compute Post Provision workflow and guest script.
