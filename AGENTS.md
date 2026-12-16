# OpenMontage

**MANDATORY: Read `AGENT_GUIDE.md` before responding to ANY user message.**

Do not act on the user's request until you have read AGENT_GUIDE.md.
It contains routing rules that determine your first action based on what the user asked.
Skipping it WILL cause you to take the wrong action.

There are no instructions in this file. All instructions are in AGENT_GUIDE.md.

## Ponytail (mode: FULL)

Ponytail is installed for this repository as a Kilo Code plugin
(`@dietrichgebert/ponytail` v5.3.2, skills sourced from the fork
`deangilmoreremix/ponytail` @ `09c434a`). The plugin injects the Ponytail
ruleset into every turn at level **full**.

The rules themselves are not duplicated here. Read and follow the
**Ponytail Coding Standards (mode: FULL)** section of
[`AGENT_GUIDE.md`](AGENT_GUIDE.md) before changing code in this repository: it
holds the reuse-first workflow, the constraints for this repository (preserve
the studios and editors, preserve authentication and integrations, follow the
browser-only architecture, and leave the Timeline Editor alone unless the task
requires it) and the repository-wide rules.

Switch level with `/ponytail lite|full|ultra|off`. `/ponytail-review`,
`/ponytail-audit`, `/ponytail-debt` and `/ponytail-gain` are available as
one-shot commands.
