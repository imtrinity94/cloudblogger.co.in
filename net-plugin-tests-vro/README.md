# Net plug-in end-to-end tests for VCF Operations Orchestrator

Test suites for the Orchestrator Net plug-in classes `FTPClient`, `IMAPClient`, `POP3Client` + `POP3Message` and `TelnetClient`, plus a VCF Automation cloud template that builds a test server for them (FTP, FTPS, IMAP, IMAPS, POP3, POP3S, Telnet and Telnet over TLS on one Ubuntu VM).

279 cases in total: the normal paths, edge cases (empty, huge, binary and Unicode data, missing files and mailboxes, bad arguments, double calls, closed sessions) and the SSL behaviour of every class. Each suite returns a JSON report with PASS, FAIL or INFO per case.

Companion to the cloudblogger.co.in post *The Net Plug-in in Orchestrator: FTP, IMAP, POP3 and Telnet Classes Explained with Use Cases*.

## What's inside

| Path | What it is |
| --- | --- |
| `package/com.sandbox.net.tests_v1.1.0_20261130.package` | vRO package: the four test actions and the runner workflow |
| `cloud-template/lab-net-test-server.yaml` | Cloud template `LAB - Net Test Server - Ubuntu`: the test server |
| `actions/*.js` | Scripts of the four test actions, as in the package |
| `snippets/*.js` | The five use-case snippets from the blog post (see below) |
| `snippets/workarounds/*.js` | Smaller tested snippets that work around specific plug-in issues |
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

## Use-case snippets

Plain ES5 scripts for a scriptable task or action. Each one takes `host`, `username` and `password` (SecureString) as inputs.

| File | Class | What it does |
| --- | --- | --- |
| `snippets/ftp-drop-folder.js` | `FTPClient` | Reads `vm-requests.csv` from an FTP folder, writes a report back and renames the input to `.done` |
| `snippets/imap-approvals.js` | `IMAPClient` | Finds unread `APPROVE REQ-…` / `REJECT REQ-…` replies, reads the decision and moves them to `Archive` |
| `snippets/pop3-alert-poller.js` | `POP3Client`, `POP3Message` | Handles mails whose subject starts with `ALERT` and deletes them (committed on `logout()`) |
| `snippets/telnet-commands.js` | `TelnetClient` | Logs in over Telnet, sets a known prompt and runs a list of commands |
| `snippets/telnet-port-check.js` | `TelnetClient` | Uses Telnet as a plain TCP client to check a port and read its banner |

All five were run against the test server on 2026-11-30 after `sudo nettest-reseed`, exactly as published.

## Results

Full run on 2026-11-30, with the server certificate imported:

| Class | Cases | Pass | Fail | Info |
| --- | --- | --- | --- | --- |
| FTPClient | 94 | 59 | 5 | 30 |
| IMAPClient | 98 | 78 | 2 | 18 |
| POP3Client + POP3Message | 47 | 34 | 2 | 11 |
| TelnetClient | 40 | 28 | 0 | 12 |
| **Total** | **279** | **199** | **9** | **71** |

FAIL means the plug-in did something wrong; INFO records behaviour the documentation doesn't describe. The main findings:

- **FTPClient**: `putString` appends to an existing file instead of replacing it. Uploads always run in ASCII mode, so LF becomes CRLF and binary files are corrupted (`getFile` downloads are binary-safe). File names are decoded as Latin-1. FTPS works only with implicit TLS (port 990), and you must send `PBSZ 0` and `PROT P` yourself or every transfer fails with 522.
- **IMAPClient**: message text in `getReply()` is decoded as Latin-1, and RFC 2047 subjects are not decoded. `searchCharset` drops its charset argument. `append` can't upload a mail, and the third argument of `appendWithOptions` is sent unframed, so CR/LF in it runs as extra IMAP commands. Mailbox names must be modified UTF-7. No STARTTLS.
- **POP3Client / POP3Message**: `deleteFromServer()` only marks the mail; it's removed on `logout()`, not on `disconnect()`. `body` is the whole raw message, fetched again on every read and decoded as Latin-1. `getHeader` is case-sensitive.
- **TelnetClient**: a remote close isn't detected (`isConnected()` stays `true`). Terminal escape codes come through unchanged. `timeout` doesn't cap `waitForData`. UTF-8 is handled correctly.
- **SSL, all classes**: `enableSSL(true)` must be called before `connect()` (afterwards it's silently ignored), it means implicit TLS only, and only Orchestrator's own trust store is used, so even public CAs fail with `certificate_unknown` until the certificate is imported.
- **Orchestrator 9.1.1**: scripts can still write to `/var/run/vco`.

## Tested on

VCF Automation 9.1.1 (VM Apps organization) with its embedded VCF Operations Orchestrator 9.1.1 (build 25643527), Ubuntu 24.04 test server (vsftpd, Dovecot, inetutils-telnetd, stunnel).

## Notes

- Failed-login cases run last on purpose: after an authentication failure Dovecot slows every later login from the same IP (up to 15 s each).
- The POP3 suite reads message bodies, which sets `\Seen` on the server. The IMAP suite clears it before the case that depends on it.
- Disclaimer: provided as is, without warranty. Run the suites against a test server only, never against a production mail or FTP server.
