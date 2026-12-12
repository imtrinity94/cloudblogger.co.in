# Changelog - com.sandbox.autoscale (LAB vertical autoscaling)

Newest first.

## 1.1.0 - 2026-12-12

Alert-driven end-to-end run in the lab (VCF Automation 9.1.2 with embedded VCF Operations Orchestrator 9.1.2, VCF Operations 9.1.2).

- New workflow LAB - Autoscale - Dispatch VCF Ops Alerts 1.0.0. A vRO scheduled task runs it every 5 minutes. It reads active alerts for the definitions in LAB_Autoscale.alertWorkflowMap and starts the mapped scale-up workflow once per alert. It replaces the VCF Operations Orchestrator management pack. Switch it off with LAB_Autoscale.dispatcherEnabled.
- New actions findVmByVcfOpsResource 1.0.0 (VCF Operations resource to vCenter VM) and prepareVmForAutoscale 1.0.0 (CPU/Memory Hot Add and disk.EnableUUID).
- getAlertFilesystems 1.1.0: VCF Operations 9.1.2 returns only symptom ids for an alert's contributing symptoms. The action now looks the ids up in the VM's active symptoms to read the filesystem metric key. Before this fix, alert-driven disk runs finished without extending anything.
- VCF Operations content:
  - The tag symptom and the custom group use summary|tagJson. summary|tag stays empty for vSphere tags.
  - Import-LabAutoscaleOpsContent.ps1 enables the four alerts in a policy (the default policy, or -PolicyName). New alert definitions are not evaluated until they are enabled in the policy.
  - The importer prints the alert ids for alertWorkflowMap.
- Guest scripts rewritten with -ErrorAction Stop and try/catch, so a failure prints RESULT=1 and exits 1 instead of a false RESULT=0.
- New test-only resource elements: lab-autoscale-test-init-data-disk.ps1, lab-autoscale-test-guest-info.ps1, lab-autoscale-test-fill-disk.ps1, lab-autoscale-test-clear-fill.ps1.
- Ubuntu test template 1.1.2:
  - The data-disk setup skips the floppy device (lsblk -e 2,11).
  - A udev rule brings hot-added vCPUs online.

## 1.0.0 - 2026-11-30

First lab build, plain ES5.

- Workflows in LAB/Autoscale: LAB - Autoscale - Scale Up CPU 1.0.1, Scale Up Memory 1.0.1, Scale Up Disk 1.0.0.
- 15 actions in com.sandbox.autoscale, all 1.0.0.
- Config elements in LAB/Autoscale: LAB_Autoscale, LAB_VcfOps, LAB_Awx, LAB_GuestCredentials.
- Resource elements in LAB/Scripts: lab-autoscale-get-disk-serial.ps1, lab-autoscale-resize-partition.ps1. Windows in-guest steps run through the Guest OS Script Engine 1.2.0.
- AWX playbook lab-autoscale-extend-linux.yml (LVM extend after a new VMDK is added).
- Sizing:
  - CPU +25% rounded up to whole cores and to a multiple of cores per socket.
  - Memory +25% rounded up to whole GB, at least +1 GB.
  - Disk step table: <=500 GB +50, <=1000 +100, <=2000 +200, else +400.
  - Caps: maxCpu, maxMemoryMb.
- Each VM and resource type scales at most once a day (ISO date in a vCenter custom attribute).
