# MongoDB as a self-service catalog item in VCF Automation

A VCF Automation 9 (VM Apps) cloud template that builds an Ubuntu 24.04 VM with MongoDB on its own data disk, and an Orchestrator workflow that holds the request until the database really works:

- cloud-init sets the static IP and installs MongoDB from the MongoDB package repository
- the admin password is generated inside the VM and never passes through the request
- the install script reports each step in the VM setting `guestinfo.mongodb.status`
- a blocking Compute post provision subscription reads that status and finishes the request, or fails it with the reason
- the firewall opens the database port for one client network, or for nobody

Companion to the cloudblogger.co.in post *MongoDB as a self-service catalog item in VCF Automation, end to end*.

## What's inside

| Path | What it is |
| --- | --- |
| `cloud-template/lab-mongodb-ubuntu.yaml` | Cloud template `LAB - MongoDB - Ubuntu` (1.0.0), with both guest scripts inside `cloudConfig` |
| `cloud-template/custom-form.yaml` | Request form with four tabs: General, Database, Storage, Network |
| `guest-scripts/install-mongodb.sh` | The install script on its own, easier to read than inside the template |
| `guest-scripts/set-static-ip.sh` | The netplan script on its own |
| `workflow/wait-for-mongodb.js` | Script of the workflow `LAB - EBS - CompProv Post - Wait for Database` (1.0.0) |
| `subscription/wait-for-database.json` | The subscription settings, as sent to the API |
| `package/in.co.cloudblogger.mongodbcatalog_v1.0.0_20270101.package` | vRO package with the workflow (folder `LAB/02 Subscriptions/Database`) |

## What you need

- VCF Automation 9 with a VM Apps organization and its embedded Orchestrator, with the vCenter added to the vCenter plug-in
- an Ubuntu 24.04 template with cloud-init and open-vm-tools, and an image mapping for it
- a CPU with AVX visible to the VM (MongoDB does not start without it; check the cluster's EVC mode)
- VMs that can reach `repo.mongodb.org`, `pgp.mongodb.com` and the Ubuntu archive, or a mirror of them

## Setup

1. Import the package in Orchestrator (**Assets > Packages > Import**).
2. Create a cloud template from `cloud-template/lab-mongodb-ubuntu.yaml`. Change the image mapping (`Ubuntu 24`) and the network tag (`net:lab-vm-mgmt`) for your environment, then version and release it to the catalog.
3. Create the subscription:

   | Setting | Value |
   | --- | --- |
   | Event topic | Compute post provision |
   | Condition | `event.data.customProperties['waitForDatabase'] === 'mongodb'` |
   | Workflow | `LAB - EBS - CompProv Post - Wait for Database` |
   | Blocking | Yes, timeout 60 minutes |

4. Optional: open the catalog item's custom form and import `cloud-template/custom-form.yaml`.
5. Request the item. When it is finished, log in with your SSH key and read the password with `sudo cat /root/mongodb-credentials.txt`.

## Tested on

VCF Operations Orchestrator 9.1.2 (build 25907470) embedded in VCF Automation (VM Apps organization), Ubuntu 24.04, on 1 January 2027. All tests were catalog requests of template 1.0.0:

| Test | Result |
| --- | --- |
| MongoDB 8.0 with a client network | Passed in 6.5 minutes (MongoDB 8.0.40, no startup warnings), port 27017 reachable from that network |
| SSH login, `mongosh` login with the generated password | Passed |
| Reboot | MongoDB, data disk, memory settings and data all came back |
| MongoDB 9.0 without a client network | Passed in 13 minutes, 4 of them for the package download (MongoDB 9.0.9, no startup warnings), port 27017 not reachable from outside the VM |
| Wrong repository key address | Request failed after 7 minutes with "cannot download the repository key ..." and VCF Automation removed the VM |

Not tested: an install from an internal mirror, importing the package in another environment, and the form in a browser.

## Notes

- Without the subscription the request still works, but it turns green while MongoDB is still installing.
- The repository addresses are template inputs that are not on the form. Point `dbRepoUrl`, `dbKeyUrl` and `ubuntuMirrorUrl` at your own mirror by changing their defaults. The key is read from `<dbKeyUrl>/server-8.0.asc` or `server-9.asc`.
- The memory settings (transparent huge pages on) are for MongoDB 8.0 and later. Version 7.0 and earlier need the opposite.
- There is one MongoDB server per request: no replica set, TLS or backup.
- Disclaimer: provided as is, without warranty. Test in a lab before using in production.
