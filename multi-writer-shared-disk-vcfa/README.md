# Multi-writer shared disk for two VMs with VCF Automation and Orchestrator

VCF Automation will not attach one `Cloud.vSphere.Disk` to two machines (it fails with "Shared Disk is not supported"). This folder has a VCF Automation 9 (VM Apps) cloud template and an Orchestrator Compute Post Provision subscription that do it anyway:

- the cloud template creates one eager zeroed thick disk on SCSI 1:0 and attaches it to node A only
- node B carries custom properties that name node A as its peer
- the vRO workflow waits for sysprep on both VMs, prepares the guests through VMware Tools (Guest OS Script Engine), shuts both VMs down, turns on multi-writer (independent persistent) on node A's disk, attaches the same VMDK to node B at SCSI 1:0, adds a mandatory VM-VM anti-affinity rule and powers both VMs on

On Windows, NTFS is not cluster-aware: node A reads and writes, node B mounts the disk read-only and needs a refresh (offline, then online) to see new writes. The blog post explains this in detail.

Companion to the cloudblogger.co.in post *Multi-Writer Shared Disk for Two VMs with VCF Automation and Orchestrator*.

## What's inside

| Path | What it is |
| --- | --- |
| `cloud-template/lab-windows-multi-writer-shared-disk.yaml` | Cloud template `LAB - Windows - Multi-Writer Shared Disk` (1.0.0) |
| `workflow/attach-multi-writer-disk.js` | Script of the workflow `LAB - EBS - CompProv Post - Attach Multi-Writer Disk` (1.2.0) |
| `guest-scripts/lab-shared-disk-guest.ps1` | Guest script; `LAB_MODES` selects the steps (`sanpolicy`, `list`, `init`, `online`, `readonly`, `refresh`, `write`, `flush`, `read`, `offline`) |
| `package/in.co.cloudblogger.multiwriterdisk_v1.2.0_20261130.package` | vRO package (config element exported without the password) |

Orchestrator objects in the package:

| Object | Name |
| --- | --- |
| Workflow | `LAB - EBS - CompProv Post - Attach Multi-Writer Disk` 1.2.0 (folder `LAB/02 Subscriptions/Storage`) |
| Workflow | `Guest OS Script Engine` 1.2.0: runs a script from a resource element in the guest through VMware Tools |
| Action | `com.vmware.coe.vcenter.vm.guest/getVmGuestFamily` (used by Guest OS Script Engine) |
| Resource elements | `LAB/Scripts/lab-shared-disk-guest.ps1` 1.0.0, `cmdANSI.exe` (used by Guest OS Script Engine) |
| Config element | `LAB/Storage/LAB_MultiWriterDisk` 1.0.0 (`guestUsername`, `guestPassword`, `scriptCategory`, `scriptName`; the password is not exported) |

## Setup

1. Import the package in Orchestrator (**Assets > Packages > Import**).
2. Set `guestPassword` in `LAB/Storage/LAB_MultiWriterDisk` to the local Administrator password your customization spec sets.
3. Create a cloud template from `cloud-template/lab-windows-multi-writer-shared-disk.yaml`. Change `imageRef`, the `customizationSpec` name and the network tag for your environment, then version and release it.
4. Create the subscription:

   | Setting | Value |
   | --- | --- |
   | Event topic | Compute post provision |
   | Blocking | Yes, timeout 60 minutes or more (sysprep can take a while) |
   | Workflow | `LAB - EBS - CompProv Post - Attach Multi-Writer Disk` |
   | Condition | `event.data.customProperties['labSharedDiskRole'] === 'secondary'` |
   | Project | the project of the template |

5. Request the template. Node A gets the shared disk as `S:` (label SHARED); on node B the disk is attached but stays offline until you bring it online read-only.

## Tested on

VCF Automation 9.1.1 (VM Apps organization) with its embedded VCF Operations Orchestrator 9.1.1 (build 25643527), vSAN datastore on VCF 9.x, two Windows Server 2022 VMs from a template with VMware Tools and no Cloudbase-Init. Final test of workflow 1.2.0: a clean request of the template on 30 Nov 2026.

## Notes

- Multi-writer needs an eager zeroed thick disk. On vSAN, a disk created as eager zeroed thick by VCF Automation worked without changing the storage policy.
- VMs that share a multi-writer disk cannot power on on the same ESXi host; the workflow adds a mandatory anti-affinity rule named `LAB-MultiWriter-<nodeA>-<nodeB>`.
- In Orchestrator 9.1.1, `instanceof VcVirtualSCSIController` is false for real controllers; the workflow finds controllers by their `sharedBus` property.
- Before deleting a deployment: both VMs reference the same VMDK. Destroying node B deletes the shared disk too, which can make node A's delete fail, and the DRS rule stays behind. Detach the disk from node B first and remove the rule.
- The workflow also has a Linux path (`labSharedDiskOs: linux`) for a GFS2 template where both nodes write: see [gfs2-multi-writer-disk-vcfa](../gfs2-multi-writer-disk-vcfa) (workflow 1.3.0 there; the Windows path is the same).
- Disclaimer: provided as is, without warranty. Test in a lab before using in production.
