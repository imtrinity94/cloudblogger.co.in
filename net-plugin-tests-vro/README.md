# Net plug-in end-to-end tests for VCF Operations Orchestrator

Test suites for the Orchestrator Net plug-in classes `FTPClient`, `IMAPClient`, `POP3Client` + `POP3Message` and `TelnetClient`, plus a VCF Automation cloud template that builds a test server for them (FTP, FTPS, IMAP, IMAPS, POP3, POP3S, Telnet and Telnet over TLS on one Ubuntu VM).

279 cases in total: the normal paths, edge cases (empty, huge, binary and Unicode data, missing files and mailboxes, bad arguments, double calls, closed sessions) and the SSL behaviour of every class. Each suite returns a JSON report with PASS, FAIL or INFO per case.

Companion to the cloudblogger.co.in post *Testing the Orchestrator Net plug-in end to end: FTP, IMAP, POP3 and Telnet*.

## What's inside

| Path | What it is |
| --- | --- |
| `package/com.sandbox.net.tests_v1.1.0_20261130.package` | vRO package: the four test actions and the runner workflow |
| `cloud-template/lab-net-test-server.yaml` | Cloud template `LAB - Net Test Server - Ubuntu`: the test server |
| `actions/*.js` | Scripts of the four test actions, as in the package |
| `snippets/*.js` | The five tested snippets from the blog post |
| `screenshots/` | A full run of the runner workflow: log and summary output |

Orchestrator objects in the package:

| Object | Name | Version |
| --- | --- | --- |
| Workflow | `LAB - Net - Run Plugin Tests` (folder `LAB/Net`) | 1.0.3 |
| Action | `com.sandbox.net.tests/testFtpClient` | 1.1.0 |
| Action | `com.sandbox.net.tests/testImapClient` | 1.1.1 |
| Action | `com.sandbox.net.tests/testPop3Client` | 1.1.0 |
| Action | `com.sandbox.net.tests/testTelnetClient` | 1.0.1 |

The config element is not in the package because it holds passwords. Create it yourself (step 3 below).

## Setup

1. Create a cloud template from `cloud-template/lab-net-test-server.yaml`. Change the defaults for `imageRef` (an Ubuntu 24.04 cloud-init image), the network tag, IP, gateway, DNS and NTP for your environment. Request it and set the four user inputs: `testUsername`/`testPassword` (FTP, mail and Telnet user) and `osUsername`/`osPassword` (sudo user for SSH). Setup takes a few minutes; progress shows in the VM advanced setting `guestinfo.nettest.status`.
2. Import the package in Orchestrator (**Assets > Packages > Import**).
3. Create the config element `LAB_NetTestServer` in folder `LAB/NetTest`:

   | Attribute | Type | Value |
   | --- | --- | --- |
   | `host` | string | IP of the test server |
   | `ftpPort` | number | 21 |
   | `ftpsImplicitPort` | number | 990 |
   | `imapPort` | number | 143 |
   | `imapsPort` | number | 993 |
   | `pop3Port` | number | 110 |
   | `pop3sPort` | number | 995 |
   | `telnetPort` | number | 23 |
   | `telnetTlsPort` | number | 992 |
   | `testUsername` | string | same as the template input |
   | `testPassword` | SecureString | same as the template input |
   | `osUsername` | string | same as the template input |
   | `osPassword` | SecureString | same as the template input |

4. Optional, for the SSL cases: run **Library > Configuration > SSL Trust Manager > Import a certificate from URL** with `<host>:993` (one import covers all ports, they share the certificate). Without it the SSL cases are recorded as INFO with `certificate_unknown`.
5. Run `LAB - Net - Run Plugin Tests` and tick the classes you want. A full run takes about 2 minutes. The `summary` output lists pass/fail/info counts; the four report outputs hold the JSON for every case.

![Run of LAB - Net - Run Plugin Tests](screenshots/01-run-logs.png)

![Summary output](screenshots/02-summary-output.png)

To get the seeded data back after your own experiments, SSH to the server and run `sudo nettest-reseed`.

## Tested on

VCF Automation 9.1.1 (VM Apps organization) with its embedded VCF Operations Orchestrator 9.1.1 (build 25643527), Ubuntu 24.04 test server (vsftpd, Dovecot, inetutils-telnetd, stunnel).

## Notes

- Failed-login cases run last on purpose: after an authentication failure Dovecot slows every later login from the same IP (up to 15 s each).
- The POP3 suite reads message bodies, which sets `\Seen` on the server. The IMAP suite clears it before the case that depends on it.
- Disclaimer: provided as is, without warranty. Run the suites against a test server only, never against a production mail or FTP server.
