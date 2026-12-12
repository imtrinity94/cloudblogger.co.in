# Cloud template for the two VMs

Both VMs in the post come from this one VCF Automation (VM Apps) cloud template, `LAB - Docker Host - Ubuntu` version 1.2.0,
with different inputs. It is the same version that built the VMs for the final test (VCF Automation 9.1.2, December 2026).

What it does:

- Clones the Ubuntu 24.04 cloud image straight from its OVA URL (`imageRef`), so no image mapping is needed.
- Sizes the VM from inputs (`cpuCount`, memory, boot disk), so no flavor mapping is needed.
- Takes a static IP from the VCF Automation IP range of the network tagged `net:lab-vm-mgmt`. Guest customization is off;
  cloud-init applies the IP itself (`cloud-init/static-ip-setup.sh`).
- Creates a non-root user with the password you enter, and installs Docker (`cloud-init/docker-host-setup.sh`).

## Inputs used in the post

| Input | Runner VM | Platform VM |
|-------|-----------|-------------|
| `hostName` | `tfrunner` | `tfplat` |
| `cpuCount` | 2 | 2 |
| `memoryGb` | 4 | 4 |
| `diskSizeGb` | 30 | 40 |
| `userName` | `tfuser` | `tfadmin` |
| `userPassword` | your own | your own |
| `enableRemoteApi` | false | false |
| `deployTestPage` | false | false |

The runner does not need Docker, but it does no harm; it needs git, curl, python3 and flock, which the Ubuntu cloud image
already has. Terraform itself is installed on the runner by the `LAB - Terraform - Sync Provider Mirror` workflow.
The platform VM needs Docker for SeaweedFS and Gitea (`../platform/setup-platform.sh`).

## Change before you use it

- `variables.networkTag`: a tag on your vSphere network. That network needs an IP range in VCF Automation
  (or an IPAM integration), because the template asks for `assignment: static`.
- `variables.dnsDomain`: your DNS suffix (only used for the host name in `/etc/hosts` and the overview).
- The VM must be able to reach `cloud-images.ubuntu.com` at deploy time (or point `imageOva` at your own copy).
- Keep `enableRemoteApi` false outside a lab: it opens the Docker API without TLS or authentication.

Files:

| Path | What it is |
|------|------------|
| `lab-docker-host-ubuntu.yaml` | The cloud template, as tested. Paste it into a new template in your project |
| `cloud-init/static-ip-setup.sh` | Readable copy of the static IP script inside the template |
| `cloud-init/docker-host-setup.sh` | Readable copy of the Docker install script inside the template |
