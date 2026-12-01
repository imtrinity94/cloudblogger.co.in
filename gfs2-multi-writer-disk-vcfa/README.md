# GFS2 on a multi-writer disk for two Ubuntu VMs with VCF Automation and Orchestrator

The Linux follow-up to [multi-writer-shared-disk-vcfa](../multi-writer-shared-disk-vcfa). VCF Automation will not attach one `Cloud.vSphere.Disk` to two machines, so a cloud template and an Orchestrator Compute Post Provision subscription do it, and this time the guests run **GFS2**, a cluster file system: both nodes mount the disk read-write at the same time and see each other's writes immediately.

- The cloud template creates one eager zeroed thick disk on SCSI 1:0 and attaches it to node A only. Both nodes get their IP addresses from the network's IPAM (`assignment: static`); cloud-init writes them to netplan on first boot.
- cloud-init installs corosync, dlm-controld, gfs2-utils and the gfs2 kernel module for the running kernel, and reports progress in the VM advanced setting `guestinfo.lab.gfs2.status`.
- The vRO workflow waits for `4/4 prepared` on both nodes, stops if another VM uses either node's IP address, shuts both VMs down, turns on multi-writer (independent persistent) on node A's disk, attaches the same VMDK to node B, adds a mandatory VM-VM anti-affinity rule, writes the cluster members to `guestinfo.lab.gfs2.nodes` on both VMs and powers them on.
- At boot, `lab-gfs2.service` writes `corosync.conf` from `guestinfo.lab.gfs2.nodes`, waits for quorum, formats the disk once on node A (`lock_dlm`, 2 journals) and mounts it on both nodes. The workflow finishes when both report `ready`.

Lab only: there is no Pacemaker and no STONITH fencing (`enable_fencing=0` in `/etc/dlm/dlm.conf`). Do not use this as is for data you care about.

Companion to the cloudblogger.co.in post [Multi-Writer GFS2 Disk for Two Ubuntu VMs with VCF Automation and Orchestrator](https://cloudblogger.co.in/multi-writer-gfs2-disk-for-two-ubuntu-vms-with-vcf-automation-and-orchestrator/).

## What's inside

| Path | What it is |
| --- | --- |
| `cloud-template/lab-ubuntu-multi-writer-gfs2-disk.yaml` | Cloud template `LAB - Ubuntu - Multi-Writer GFS2 Disk` (2.1.0) with the full cloud-init for both nodes |
| `workflow/attach-multi-writer-disk.js` | Script of the workflow `LAB - EBS - CompProv Post - Attach Multi-Writer Disk` (1.3.0) |
| `package/in.co.cloudblogger.gfs2multiwriter_v1.3.0_20261201.package` | vRO package with the workflow |
| `multi-writer-gfs2-disk-for-two-ubuntu-vms-with-vcf-automation-and-orchestrator.vcfapkg` | VCFA Ledger package: the cloud template, the subscription and the workflow it calls, for browsing in [VCFA Ledger](https://vcfa-ledger.vercel.app) (a reference, not an import format) |

The workflow is the same one as in the Windows folder; 1.3.0 adds the Linux cluster-member handling and the duplicate IP check, the Windows path is unchanged. Importing this package over the Windows package (1.2.0) is fine.

## Setup

1. Import the package in Orchestrator (**Assets > Packages > Import**). The Linux path needs no configuration element and no guest password.
2. Create a cloud template from `cloud-template/lab-ubuntu-multi-writer-gfs2-disk.yaml`. Change the image (an Ubuntu 24.04 image with cloud-init and open-vm-tools), the network tag, the DNS domain and NTP defaults for your environment. The network needs an IP range or an IPAM integration for `assignment: static`. Version and release it.
3. Create the subscription:

   | Setting | Value |
   | --- | --- |
   | Event topic | Compute post provision |
   | Blocking | Yes, timeout 90 minutes (the package install on first boot can be slow) |
   | Workflow | `LAB - EBS - CompProv Post - Attach Multi-Writer Disk` |
   | Condition | `event.data.customProperties['labSharedDiskRole'] === 'secondary'` |
   | Project | the project of the template |

4. Request the template. When the request completes, both nodes have GFS2 mounted read-write at the mount point (default `/shared`). Check with `df -h /shared` and `sudo corosync-quorumtool -s`.

The guests need internet access on first boot for the packages. If `archive.ubuntu.com` is slow or unreachable from your network, set the optional `aptMirror` input to another Ubuntu mirror (for example `http://mirrors.edge.kernel.org/ubuntu`) or to a local one; it is used for both the archive and the security pockets.

## Tested on

VCF Automation 9.1.1 (VM Apps organization) with its embedded VCF Operations Orchestrator 9.1.1 (build 25643527), vSAN datastore on VCF 9.x, Ubuntu 24.04 cloud image, IPAM through phpIPAM. Final test of template 2.1.0 and workflow 1.3.0: a clean request on 1 Dec 2026 (with `aptMirror` set, because the Canonical mirrors were timing out from the lab that day).

## Notes

- Multi-writer needs an eager zeroed thick disk; VMs that share it cannot power on on the same ESXi host, hence the mandatory anti-affinity rule `LAB-MultiWriter-<nodeA>-<nodeB>`.
- `lsblk` reports the template's floppy drive as a disk; the mount script only considers `/dev/sd*`, `/dev/vd*` and `/dev/nvme*`.
- The kernel meta packages are put on hold so unattended-upgrades cannot boot a kernel without the gfs2 module; the boot script reinstalls the module for the running kernel if `modprobe gfs2` fails.
- Do not set `customizeGuestOs: false`: without guest customization a clone keeps the template's cloud-init instance ID, and cloud-init then skips `runcmd`.
- Use IPAM or check addresses against every VM in vCenter: platform appliances can hold extra addresses in the same subnet that no deployment shows.
- Before deleting a deployment: both VMs reference the same VMDK. Destroying node B deletes the shared disk too, which can make node A's delete fail, and the DRS rule stays behind. Detach the disk from node B first and remove the rule.
- Disclaimer: provided as is, without warranty. Test in a lab before using in production.
