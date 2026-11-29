# Windows Cloudbase-Init template for VCF Automation, fully automated

![Build a Windows Cloudbase-Init template for VCF Automation, fully automated](cloudblogger-banner-14117-cloudbase-init-template.png)

Build a Windows Server 2022 vSphere template with Cloudbase-Init for VCF Automation 9 (VM Apps) without logging in to the VM:

- a VCF Automation cloud template deploys a builder VM with a static IP
- one Orchestrator workflow installs and configures Cloudbase-Init inside it through VMware Tools, applies guest settings, cleans it up, clones it to a template and refreshes the VCF Automation image list

Templates built this way run a cloud template's `cloudConfig` (`#ps1_sysnative`) on first boot, through Cloudbase-Init's `OvfService` metadata service.

Companion to the cloudblogger.co.in post *Build a Windows Cloudbase-Init template for VCF Automation, fully automated*.

## What's inside

| Path | What it is |
| --- | --- |
| `in.co.cloudblogger.cbinit_v1.0.0_20261129.package` | vRO package: the build workflow, Guest OS Script Engine, the prep script and the guest credentials config element (password not included) |
| `cloud-template/lab-windows-cloudbase-init-builder.yaml` | Cloud template `LAB - Windows - Cloudbase-Init Builder` |
| `guest-scripts/lab-cloudbaseinit-template-prep.ps1` | The prep script, one mode per step: `check`, `cbinit`, `guestprep`, `status`, `finalize` |
| `orchestrator/1-validate-inputs.js` … `4-refresh-images.js` | The four scriptable tasks of the build workflow |

Orchestrator objects in the package:

| Object | Name |
| --- | --- |
| Workflow | `CloudBlogger - Windows - Build Cloudbase-Init Template` 1.0.0 (folder `CloudBlogger/Cloudbase-Init Template`) |
| Workflow | `Guest OS Script Engine` 1.2.0: runs a script from a resource element inside the VM through VMware Tools |
| Action | `com.vmware.coe.vcenter.vm.guest/getVmGuestFamily` (used by Guest OS Script Engine) |
| Resource elements | `LAB/Scripts/lab-cloudbaseinit-template-prep.ps1`, `cmdANSI.exe` (Windows output helper) |
| Configuration element | `LAB/Windows/LAB_WindowsGuest` with `guestUsername` and `guestPassword` (SecureString, empty in the package) |

## Setup

1. Import the package in Orchestrator (**Assets > Packages > Import**).
2. Open `LAB/Windows/LAB_WindowsGuest` and set `guestPassword` to the local Administrator password of your plain Windows Server 2022 template.
3. Create a cloud template from `cloud-template/lab-windows-cloudbase-init-builder.yaml`. Change `imageRef` to your plain Windows template and the `net:lab-vm-mgmt` tag to your network, then version and release it.
4. Deploy it. Wait until the VM is up with VMware Tools running.
5. Run `CloudBlogger - Windows - Build Cloudbase-Init Template`:

   | Input | Value |
   | --- | --- |
   | `vm` | The builder VM |
   | `templateName` | Default `windows2022_cbinit_template`; the run stops if the name is taken |
   | `templateFolder` | Optional; empty = the builder VM's folder |
   | `refreshImages` | Default on |

6. Use the template with `imageRef: <templateName>`, `customizationSpec` and a `cloudConfig` whose first line is `#ps1_sysnative`.

The image refresh runs with the rights of the user who runs the workflow (the VRA plug-in host uses a per-user session). Without rights on the vSphere cloud account it reports a 403 and the run still completes; click **Sync images** on the cloud account in that case.

## Tested on

- VCF Automation 9.1.1 (VM Apps organization)
- VCF Operations Orchestrator 9.1.1 (embedded)
- Windows Server 2022 Standard
- Cloudbase-Init 1.1.8 (stable x64 MSI)

Peek inside the package without Orchestrator: [vRO Peekage](https://vro-peekage.vercel.app/?url=https%3A%2F%2Fgithub.com%2Fimtrinity94%2Fcloudblogger.co.in%2Fblob%2Fmain%2Fcloudbase-init-template-vcfa%2Fin.co.cloudblogger.cbinit_v1.0.0_20261129.package)
