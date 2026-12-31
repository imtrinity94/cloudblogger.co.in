# Git and Orchestrator: automated sync with a remote repository

A VCF Operations Orchestrator workflow that pulls from and pushes to the Git repository that is active in Orchestrator.
Run it by hand or on a schedule. It replaces the 2024 package `in.co.cloudblogger.automatedSyncWithGit.package`,
which writes the bearer token to the workflow logs.

Tested on VCF Operations Orchestrator 9.1.2 (build 25907470) embedded in VCF Automation, against a private GitHub repository over SSH.

Article: https://cloudblogger.co.in/2024/05/11/git-orchestrator-automated-synchronization-with-remote-repo/

| Path | What it is |
|------|------------|
| `com.sandbox.git_v1.0.0_20261224.package` | vRO package: workflow `LAB - Git - Sync With Remote Repository` (folder `LAB/Git`) and 3 actions in `com.sandbox.git`. [Peek inside in vRO Peekage](https://vro-peekage.vercel.app/?url=https%3A%2F%2Fgithub.com%2Fimtrinity94%2Fcloudblogger.co.in%2Fblob%2Fmain%2Fgit-orchestrator-sync%2Fcom.sandbox.git_v1.0.0_20261224.package) |
| `gitignore-lab-only.txt` | Allowlist `.gitignore`: ignores everything except one workflow folder and one action module |
| `actions/*.js` | The actions as plain JavaScript, for reading without importing |
| `workflow/*.xml` | The workflow as Orchestrator writes it to Git |

## Before you use it

- **Pulling a `.gitignore` erases history.** The first pull rewrites Orchestrator's local repository. Version History of every
  ignored object, and the Deleted Items list, are gone afterwards. The content itself stays. Back up the appliance first.
- Commit the `.gitignore` before you connect Orchestrator, and pull before you push. Until it is pulled, it has no effect.
- Change the paths in the `.gitignore` and in the workflow's `allowedPaths` variable to your own folders and modules.

## Inputs

- `dryRun`: only report how far ahead and behind Orchestrator is.
- `commitMessage`: message for the push. Empty means `Automated sync` plus the time.

The run fails, and names the files, when a pull ends in a merge conflict or when a changed file is outside `allowedPaths`.
