# Run Terraform from VCF Operations Orchestrator over SSH

Files for the cloudblogger.co.in post *Run Terraform from VCF Operations Orchestrator over SSH*.

Tested end to end on VCF Operations Orchestrator 9.1.2 (build 25907470) embedded in VCF Automation 9.1.2,
Terraform 1.17.2 on Ubuntu 24.04, SeaweedFS 4.57 and Gitea 28.4.0 (December 2026).

| Path | What it is |
|------|------------|
| `com.sandbox.terraform_v2.1.0.package` | vRO package: 5 workflows (folder `LAB/Terraform`: Run Module, Run Configuration, Sync Provider Mirror, and the two catalog workflows Catalog Plan and Catalog Apply), 10 actions in `com.sandbox.terraform`, configuration elements (SecureString values are empty, set your own). [Peek inside in vRO Peekage](https://vro-peekage.vercel.app/?url=https%3A%2F%2Fgithub.com%2Fimtrinity94%2Fcloudblogger.co.in%2Fblob%2Fmain%2Fterraform-from-orchestrator%2Fcom.sandbox.terraform_v2.1.0.package) |
| `actions/*.js` | Every action as plain JavaScript, for reading without importing |
| `cloud-template/` | VCF Automation cloud template that builds both VMs (runner and platform), with the inputs for each and readable copies of its cloud-init scripts |
| `platform/setup-platform.sh` | Sets up the platform VM: SeaweedFS (S3 state and logs) and Gitea (module repository). Fill in the five values at the top first |
| `stacks/demo-pet/main.tf` | Demo stack (random provider only) with one secret variable |
| `vmapps-org_20261213.vcfapkg` | VCFA Ledger package of the VCF Automation side: the cloud template, the Plan and Apply catalog items with their forms, the content source, and the sharing and approval policies. Browse it at [VCFA Ledger](https://vcfa-ledger.vercel.app/?url=https%3A%2F%2Fgithub.com%2Fimtrinity94%2Fcloudblogger.co.in%2Fblob%2Fmain%2Fterraform-from-orchestrator%2Fvmapps-org_20261213.vcfapkg). It is for reference: recreate the objects in your own org |

Order: deploy both VMs from the cloud template → set up the platform VM → push and tag the demo stack → import the package and fill in the configuration elements →
run `LAB - Terraform - Sync Provider Mirror` → run `LAB - Terraform - Run Module` (`plan`, then `apply-plan`, then `destroy`) → optionally publish `LAB - Terraform - Catalog Plan` and `LAB - Terraform - Catalog Apply` as VCF Automation catalog items, with an approval policy on the Apply item (see the `.vcfapkg`).

Not affiliated with VMware by Broadcom. Provided as is: test it in a lab first.
