# Security policy

Thank you for helping keep needcode.in and its users safe.

## Reporting a vulnerability

**Please don't open a public issue, discussion or pull request for a security problem.**

Report it privately through GitHub instead: on this repository, open **Security → Report a vulnerability** ([direct link](https://github.com/extinctsion/needcodein/security/advisories/new)). Only the maintainers can see the report.

Please include:

- what the problem is and what an attacker could do with it;
- steps to reproduce, or a proof of concept;
- the affected URL, route or file, and the commit if you tested locally.

## What to expect

- We aim to acknowledge a report within **3 working days** and to give you an assessment within **10 working days**.
- We'll keep you updated while we work on a fix, and agree with you when to publish details.
- We're happy to credit you in the advisory, unless you'd rather stay anonymous.

This is a volunteer-run open-source project, so there is no paid bug bounty.

## Scope

In scope: this repository and the site it runs, **needcode.in** (and its Netlify deploy previews).

Out of scope:

- Denial of service, load or volume testing, and spam.
- Social engineering, and physical attacks.
- Reports from automated scanners with no demonstrated impact.
- Missing best-practice headers or settings with no practical exploit.
- Vulnerabilities in third-party services (Google, Netlify, Neon, Cloudflare): please report those to the vendor.

## Testing safely

- Test only against your own accounts, or a local copy started with `docker compose up -d` and `pnpm dev` (see [`docs/local-setup.md`](docs/local-setup.md)). Seed data includes users with every role.
- Don't access, change or delete other people's data, and stop as soon as you reach any.
- Don't degrade the service for others.

We won't pursue legal action against good-faith research that follows this policy.

## Supported versions

Only the latest deploy of `main` is supported. Fixes are not backported.

## How the site is protected

Our security controls are documented in [`docs/security.md`](docs/security.md) (headers, CSP, CSRF, rate limits) and [`docs/auth.md`](docs/auth.md) (sign-in and sessions).
