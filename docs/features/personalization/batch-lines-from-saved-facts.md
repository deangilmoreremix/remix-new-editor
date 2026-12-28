---
name: Batch spoken lines the saved contacts can speak
area: personalization
status: beta
added: 2026-12-13
pr: deangilmoreremix/remix-new-editor#502
route: Personalization window > options > Batch spoken lines
code:
  - src/features/personalization/shared/personalization/localAI/batch/clientRecords.ts
  - src/features/personalization/shared/personalization/guided/BatchSpeechPanel.tsx
---

## What it does
Each saved contact is one record for the existing batch speech queue, with its own values. The panel offers ready-made lines (Introduction, Product, Service, Offer, Call to action), each showing how many contacts can speak it ("Offer · 3 of 12"). A line no contact can fill is left out, so choosing one never starts a batch that fails on every record. A contact missing a value the chosen line uses fails with a plain message and the others still speak.

Speech is made by the free local voice in the browser, one contact at a time, and only while the page stays open.

## Depends on
The existing batch queue, local voice and saved contacts. No AI credits.

Status: built and unit-tested, not live-verified.
