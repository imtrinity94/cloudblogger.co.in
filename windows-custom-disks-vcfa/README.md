# Custom disks with drive letters and labels in VCF Automation (no Cloudbase-Init)

A VCF Automation 9 (VM Apps) cloud template and an Orchestrator Compute Post Provision subscription that give every extra Windows disk its own drive letter and NTFS volume label at request time, without Cloudbase-Init in the template:

- one row per disk on the request: SCSI controller, unit number, size, drive letter, label
- VCF Automation creates each disk on the SCSI address of its row
- the vRO workflow checks each disk at its SCSI address, waits for sysprep, and runs a PowerShell script in the guest through VMware Tools (Guest OS Script Engine)
- disks are matched inside Windows by SCSI address and size, not by order
- a CD/DVD drive holding a requested letter is moved out of the way
- safe to run again: existing volumes only get their letter and label corrected

Companion to the cloudblogger.co.in post *Custom disks with drive letters and labels in VCF Automation, without Cloudbase-Init*. Based on the idea in [How to add custom disks with drive letters and labels in Aria Automation](https://cosmin.us/how-to-add-custom-disks-with-drive-letters-and-labels-in-aria-automation-vmware-by-broadcom/) (cosmin.us), which does the same with Cloudbase-Init.

## What's inside

| Path | What it is |
| --- | --- |
| `cloud-template/lab-windows-custom-disks.yaml` | Cloud template `LAB - Windows - Custom Disks` (1.0.1) |
| `workflow/configure-windows-disks.js` | Script of the workflow `LAB - EBS - CompProv Post - Configure Windows Disks` (1.1.0) |
| `guest-scripts/lab-windows-custom-disks.ps1` | Guest script: matches disks by SCSI address, sets letter and label |
| `guest-scripts/lab-windows-disk-check.ps1` | Read-only check: volumes, labels, disk states, last boot |
| `package/in.co.cloudblogger.windowscustomdisks_v1.2.0_20270101.package` | vRO package for both variants (config element exported without the password). v1.1.0 holds only the first variant |

Orchestrator objects in the package:

| Object | Name |
| --- | --- |
| Workflow | `LAB - EBS - CompProv Post - Configure Windows Disks` (folder `LAB/02 Subscriptions/Storage`) |
| Workflow | `LAB - EBS - CompProv Post - Prepare Windows Disks` (same folder, for the simpler variant) |
| Workflow | `Guest OS Script Engine`: runs a script from a resource element in the guest through VMware Tools |
| Action | `com.vmware.coe.vcenter.vm.guest/getVmGuestFamily` (used by Guest OS Script Engine) |
| Resource elements | `LAB/Scripts/lab-windows-custom-disks.ps1`, `LAB/Scripts/lab-windows-prepare-disks.ps1`, `LAB/Scripts/lab-windows-disk-check.ps1`, `cmdANSI.exe` |
| Config element | `LAB/Windows/LAB_WindowsGuest` (`guestUsername`, `guestPassword`; the password is not exported) |

## Simpler variant: bigger C: and any number of data disks

Two inputs only, a boot disk size and a list of data disks. The guest script extends C: (when a Recovery partition is in the way, it is moved to the end of the disk) and brings every data disk online. Use it when nobody needs a fixed SCSI address, letter or label.

| Path | What it is |
| --- | --- |
| `cloud-template/lab-windows-boot-and-data-disks.yaml` | Cloud template `LAB - Windows - Boot and Data Disks` |
| `workflow/prepare-windows-disks.js` | Script of the workflow `LAB - EBS - CompProv Post - Prepare Windows Disks` |
| `guest-scripts/lab-windows-prepare-disks.ps1` | Guest script: extends C:, prepares the data disks, no inputs |

The workflow and the guest script are in the vRO package from v1.2.0. To set it up:

1. Import the package and set `guestPassword` in `LAB/Windows/LAB_WindowsGuest`.
2. Create a cloud template from `cloud-template/lab-windows-boot-and-data-disks.yaml`. Change the VM name, `imageRef`, the `customizationSpec` name and the network tag for your environment.
3. Create a blocking Compute post provision subscription (timeout 60 minutes) for the workflow `LAB - EBS - CompProv Post - Prepare Windows Disks`, with the condition `event.data.customProperties['labPrepareDisks'] === 'windows'`.

Tested end to end on Orchestrator 9.1.2 (build 25907470) with new Windows Server 2022 VMs: a 90 GB boot disk with two data disks, a 100 GB boot disk with ten data disks (two VMs), and a second run on the same VM.

- Drive letters follow the order in which Windows finds the disks, not the order on the form. Use the first variant when a disk needs a specific letter.
- The script stops starting new disks after four minutes. Ten disks took 101 seconds on one VM and 195 on another. Run the script again for the rest.
- Not tested: Windows Server 2019 and 2025, BitLocker, MBR boot disks.

## Setup

1. Import the package in Orchestrator (**Assets > Packages > Import**).
2. Set `guestPassword` in `LAB/Windows/LAB_WindowsGuest` to the local Administrator password your customization spec sets.
3. Create a cloud template from `cloud-template/lab-windows-custom-disks.yaml`. Change `imageRef`, the `customizationSpec` name and the network tag for your environment, then version and release it.
4. Create the subscription:

   | Setting | Value |
   | --- | --- |
   | Event topic | Compute post provision |
   | Blocking | Yes, timeout 60 minutes |
   | Workflow | `LAB - EBS - CompProv Post - Configure Windows Disks` |
   | Condition | `event.data.customProperties['labCustomDisks'] === 'windows'` |
   | Project | the project of the template |

5. Request the template with one row per disk.

## Tested on

VCF Automation 9.1.1 (VM Apps organization) with its embedded VCF Operations Orchestrator 9.1.1 (build 25643527), Windows Server 2022 template with VMware Tools and no Cloudbase-Init. Final test: a clean request of template 1.0.1 with F: AppData on SCSI 1:0 (25 GB) and T: TempDB on SCSI 2:0 (12 GB). Earlier tests: three disks on two controllers (D:, E:, L:), a reboot, a second run on the same VM, and nine bad-input cases.

## Notes

- Keep `allocatePerInstance: true` on the disk resource. Without it every disk gets the first row's controller, unit and size, and the request fails with "SCSIController ... and UnitNumber ... is already assigned".
- Windows does not number disks in vSphere order, and its SCSI port numbers are not the vSphere bus numbers. The script matches each guest port to the bus with the same unit:size layout; two controllers with an identical layout cannot be told apart and are reported as an error.
- Unit 7 is reserved on SCSI controllers, and 0:0 is the OS disk.
- Labels: 1-32 letters, digits, space, dot, dash or underscore.
- Disclaimer: provided as is, without warranty. Test in a lab before using in production.
