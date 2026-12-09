# Security Policy

hinano runs inside other people's pages. A flaw in its page isolation, script loading, Content Security Policy handling or release pipeline can affect every site that loads it, so please report one privately.

## Supported versions

All `@hinano/*` packages are released together under one version. Security fixes go into the latest release line.

| Version | Supported |
| ------- | --------- |
| 1.x     | Yes       |

## Reporting a vulnerability

Please do not open a public issue for a security problem.

Report it privately through GitHub Security Advisories: open the [Security tab](https://github.com/effx13/hinano/security/advisories/new) of this repository and choose **Report a vulnerability**. Only the maintainers can see the report.

Include as much of the following as you can:

- The affected package and version, and how hinano was loaded (script tag, npm import, bundler plugin or bookmarklet).
- The browser and device.
- Steps to reproduce, ideally with a minimal page.
- What an attacker could do, and what they need to control to do it.

## What to expect

- We aim to acknowledge a report within 7 days.
- We will confirm the problem, agree on a fix and a disclosure date with you, and keep you updated in the advisory thread.
- Once a fix is released, we publish the advisory and credit you unless you prefer otherwise.

## Scope

hinano is a development tool that evaluates code and exposes page state by design, to whoever can already use the page. Reports are in scope when hinano weakens the page it runs in, for example by letting another origin run code or read data, by breaking the page's CSP guarantees, or by loading code that does not match its integrity hash. Problems that need an attacker who already controls the page or the developer's machine are generally out of scope.
