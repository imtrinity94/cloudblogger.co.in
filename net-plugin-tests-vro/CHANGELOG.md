# Changelog: Net plug-in tests

Package `com.sandbox.net.tests`, workflow `LAB - Net - Run Plugin Tests` and cloud template `LAB - Net Test Server - Ubuntu`.
Author: Mayank Goyal (mayankgoyalmax@gmail.com). Newest first.

## Snippets update (2026-11-30)
- Added five use-case snippets to `snippets/`: FTP drop folder, IMAP approvals, POP3 alert poller, Telnet commands, Telnet port check.
- Moved the earlier workaround snippets to `snippets/workarounds/`.
- README: results table and findings per class; companion post retitled. Package unchanged.

## Package 1.1.0 (2026-11-30)
- testImapClient 1.1.1: I68 clears `\Seen` first, so POP3 reads from earlier runs no longer break it.
- testFtpClient 1.1.0: `debug` input; workaround cases (DELE before put, TYPE I, PBSZ/PROT P, FileWriter comparison) and temp file cleanup.
- testImapClient 1.1.0: CR/LF injection probes on their own connection; `searchCharset` probes.
- testPop3Client 1.1.0: `debug` input; failed-login cases moved last (Dovecot auth penalty).
- testTelnetClient 1.0.1: drains leftover prompts before each command; reads bytes after the echo.
- LAB - Net - Run Plugin Tests 1.0.3: runner workflow for the four suites.

## 1.0.0 (2026-11-30)
- First release of all four suites against the test server.
