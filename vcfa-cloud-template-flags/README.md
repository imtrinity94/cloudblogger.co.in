# 16 lesser-known cloud template properties in VCF Automation, tested with and without

![16 lesser-known cloud template properties in VCF Automation](cloudblogger-banner-14836-cloud-template-flags.png)

Sample cloud templates for the cloudblogger.co.in post *16 lesser-known cloud template properties in VCF Automation, tested with and without*. Tested on VCF Automation 9.1.1 (VM Apps organization).

Every template takes the image mapping (or an OVA URL) and a network constraint tag as inputs, so it runs in any VM Apps organization without edits.

## What's inside

| Path | What it shows |
| --- | --- |
| `cloud-templates/update-behaviour.yaml` | Five identical VMs, each with a different update flag: none, `ignoreChanges`, `ignorePropertiesOnUpdate`, `recreatePropertiesOnUpdate` + `createBeforeDelete`, `preventDelete` |
| `cloud-templates/per-instance-sizing.yaml` | `allocatePerInstance` and `dependsOnPreviousInstances` with `count.index` sizing from an array input |
| `cloud-templates/special-properties.yaml` | `createTimeout`, `awaitIp`, `awaitHostName`, `customizeGuestOs` and `snapshotLimit` |
| `cloud-templates/linked-clone.yaml` | `cloneStrategy: LINKED` from a VM snapshot (`imageRef: vmName/snapshotName`) |
| `cloud-templates/ova-ovf-properties.yaml` | An OVA deployed straight from a URL, with `ovfProperties` and `checkImageSSLCertificate` |
| `cloud-templates/cloud-config-settings.yaml` | `cloudConfigSettings.deploymentFailOnCloudConfigRuntimeError` with a deliberately broken cloud-config (static IP) |

## Try the update flags

1. Request **update-behaviour.yaml** with `cpuCount` 1 and your network tag.
2. Run **Update** on the deployment with `cpuCount` 2. `vm-plain` and `vm-protect` are reconfigured, `vm-keep` and `vm-cpuonly` stay at 1 vCPU, and `vm-rebuild` is rebuilt (new VM first).
3. Run **Update** again with a different image mapping. The request is refused because of `vm-protect`.

The `awaitIp: false` / `awaitHostName: false` lines are there for networks without DHCP. Remove them if your VMs get an IP while provisioning.
