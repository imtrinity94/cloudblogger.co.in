# Changelog

## 1.3.0 - 2026-12-01
First release of this folder, companion to the cloudblogger.co.in post on GFS2 with a multi-writer disk.
- Cloud template `LAB - Ubuntu - Multi-Writer GFS2 Disk` 2.1.0:
  - IP addresses come from the network's IPAM (`assignment: static`) instead of IP, prefix, gateway and DNS server inputs; cloud-init writes them to netplan. Manually chosen addresses collided with addresses the VCF Automation appliance and the VCF services runtime hold in the same subnet. (2.0.0 also set `customizeGuestOs: false`; then the clone kept the template's cloud-init instance-id and `runcmd` never ran.)
  - New optional input `aptMirror`: another Ubuntu mirror for the archive and security pockets, for networks where `archive.ubuntu.com` is slow or unreachable.
  - `corosync.conf` is written at boot from `guestinfo.lab.gfs2.nodes`, which the workflow sets.
  - First boot installs only `linux-modules-extra` for the running kernel (no `linux-image-extra-virtual`, which pulled a whole new kernel), holds the kernel meta packages and retries apt up to three times.
  - Shared-disk detection only looks at SCSI / virtio / NVMe disks, because `lsblk` also lists the template's floppy (`/dev/fd0`) as a disk.
- Workflow `LAB - EBS - CompProv Post - Attach Multi-Writer Disk` 1.3.0: Linux path stops when another VM reports a node's IP address, and publishes the cluster members in `guestinfo.lab.gfs2.nodes` on both VMs before powering them on. Windows path unchanged.
- vRO package `in.co.cloudblogger.gfs2multiwriter_v1.3.0_20261201.package` with the workflow.
- VCFA Ledger package `multi-writer-gfs2-disk-for-two-ubuntu-vms-with-vcf-automation-and-orchestrator.vcfapkg` with the cloud template and the subscription.
