# Security policy

Penny stores personal financial records on the device. Please do not include
real expense data, backup files, credentials, or signing-key material in public
issues or pull requests.

## Reporting a vulnerability

Please report suspected vulnerabilities using GitHub's **Report a
vulnerability** feature for this repository (Security → Advisories), if it is
enabled. If private vulnerability reporting is unavailable, contact the
maintainer privately through a verified channel listed on the repository
profile before disclosing details publicly. Do not open a public issue for an
unfixed vulnerability.

Include affected versions, impact, and reproducible steps where possible. Do
not attach actual user financial data.

## Scope and support

Security fixes are considered for the current maintained version. Penny is an
offline-first app, but its local database is not encrypted by Penny itself;
users should protect their device and handle exported JSON backups as sensitive
data.
