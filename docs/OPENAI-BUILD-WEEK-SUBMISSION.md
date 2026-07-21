# OpenAI Build Week 2026 — submission pack

This file is the ready-to-paste source for the Devpost submission and the demo recording.

## Required fields

**Project name**

Neuribrain WATCH

**Tagline**

Turn raw VPS logs into understandable, evidence-backed incidents with GPT-5.6.

**Track**

Developer Tools

**Public demo**

https://neuribrain.com/watch/

**Code repository**

https://github.com/patmail/neuribrain-watch

**Release tested by the judges**

https://github.com/patmail/neuribrain-watch/releases/tag/v0.19.0

**One-command install**

```bash
curl -fsSL https://raw.githubusercontent.com/patmail/neuribrain-watch/main/install.sh | sudo bash
```

**License**

MIT

**Codex `/feedback` session ID**

`TO BE COPIED FROM THE CODEX FEEDBACK DIALOG BEFORE SUBMISSION`

**Public YouTube demo**

`TO BE ADDED AFTER UPLOAD — PUBLIC OR UNLISTED IS NOT ENOUGH IF DEVPOST REQUIRES PUBLIC`

## Short description

Neuribrain WATCH is a privacy-minded observability assistant for people who run a VPS but do not
have a full SRE team. It passively reads a dedicated Nginx or Apache access log, keeps events and
SQLite on the server, and turns traffic, errors, latency, threats, automation and new origins into
clear incident dossiers. The dashboard separates live health from historical incidents that still
need acknowledgement, then lets the operator drill from a signal to its cause and supporting HTTP
events. GPT-5.6 receives only bounded, sanitized evidence and returns facts, impact and actionable
recommendations. WATCH installs on a fresh Ubuntu or Debian VPS in one command and includes a
public synthetic demo for immediate judging.

## Full project description

### Inspiration

Small VPS operators usually choose between raw web-server logs, complex enterprise observability
stacks, and hosting dashboards that show charts without explaining what happened. We wanted the
first screen to answer a simpler question: **is my server healthy, and if not, what exactly should I
look at?**

### What it does

WATCH passively ingests a dedicated JSON access log from Nginx or Apache and stores normalized
events in local SQLite. Its WATCH Center combines six operational axes: traffic, HTTP errors,
latency, hostile patterns, automated clients and new network origins. Each tile has two distinct
meanings: a current five-minute value and the number of archived incidents that remain
unacknowledged. Clicking a warning follows a coherent three-level path from overview, to focused
diagnostic, to the exact IPs, routes and HTTP events used as evidence.

GPT-5.6 turns a bounded incident dossier into a structured explanation with observed facts, impact
and recommendations. Query strings, authorization data, cookies and request bodies are never sent.
Point analyses are cached and require explicit cost confirmation before a new API request. The
public demo contains synthetic events and preloaded reports so judges can explore every workflow
without credentials or API cost; the production release excludes all demo producers and seeds.

### How we used GPT-5.6

GPT-5.6 is used as the reasoning layer after deterministic detection, not as the collector or the
source of truth. WATCH first computes and bounds the evidence locally, then asks the model to explain
the likely cause, impact and next actions. This keeps the model grounded in inspectable events,
limits token cost and preserves the VPS as the authoritative data store. Calls use `store: false`.

### How we used Codex

Codex was the engineering control plane for the Build Week. It helped us translate repeated UI
reviews into a coherent three-level navigation model, audit authentication and API routes, separate
simulation-only data producers from the production archive, create regression tests, and validate
the one-command installer in clean Ubuntu virtual machines with both Nginx and Apache. Codex also
reviewed resource usage, privacy boundaries, failure modes, rollback procedures and the public
release. Important product decisions are recorded in the repository instead of being hidden in a
prototype.

### Technical implementation

- Node.js service bound only to `127.0.0.1`, published by Nginx or Apache over HTTPS;
- local SQLite event and incident store with passive log ingestion;
- MapLibre-based local world map and local IP geolocation assets;
- one-time pairing codes hashed with scrypt, hashed session tokens, CSRF protection and secure
  cookies;
- OpenAI analysis endpoint with bounded sanitized input, server-side API key, cache and explicit
  cost consent;
- systemd hardening, preflight report, backup, rollback and conservative uninstall;
- 76 automated tests, reproducible build and zero known production dependency vulnerabilities at
  release time.

### Challenges

The hardest design problem was separating synchronous telemetry from asynchronous incident review.
A live metric can return to green while a serious historical incident still needs acknowledgement.
We therefore stopped coloring tiles from the currently selected chart period and split each tile
into a live value plus an independent open-incident count. The other major challenge was producing a
judge-friendly demo without allowing synthetic data to leak into the production artifact. Demo
generation is isolated in dedicated scripts and excluded from the signed release archive.

### What we are proud of

WATCH is a runnable product rather than a static dashboard: it installs on a blank VPS, supports both
Nginx and Apache, collects real logs, exposes evidence behind every alert, and remains useful if the
OpenAI API is unavailable. The public demo is intentionally transparent about which Build Week
features are implemented and which are safe previews.

### What is next

Next we will add persistent scheduled reports, per-day API budgets, a read-only Codex worker for
local investigations, and a tightly controlled remediation queue with explicit human approval,
backup, verification and rollback. The current “execute actions” experience previews that safety
contract but does not mutate a real VPS.

## Demo video — target duration 2:25

The video must be a public YouTube upload, under three minutes, with spoken audio that explicitly
explains how both Codex and GPT-5.6 were used.

### 00:00–00:15 — problem and promise

Show the WATCH Center.

> Raw VPS logs tell you what happened, but not what deserves attention. Neuribrain WATCH turns them
> into understandable, evidence-backed incidents for operators without a full SRE team.

### 00:15–00:40 — live versus archived

Point to two tiles and the live map.

> Every tile separates the current five-minute value from historical incidents that are still open.
> Changing the map or chart period never makes an unacknowledged incident disappear.

### 00:40–01:05 — drill down to evidence

Click an alert tile, then the focused indicator, then open its evidence.

> The navigation is deliberately three levels deep: overview, focused diagnosis, then the exact IP,
> route and HTTP events behind the signal. Deterministic detection always comes before AI analysis.

### 01:05–01:35 — GPT-5.6

Open **Reports**, select a priority report and show facts, impact and recommendation.

> GPT-5.6 receives a bounded dossier, not the raw database. WATCH strips query strings and never
> sends cookies, authorization headers or request bodies. The model explains observed facts, impact
> and recommended actions. Point analyses are cached and require explicit confirmation before a paid
> API call.

### 01:35–02:05 — Codex and installation

Show the GitHub README and the one-command installer, then return to WATCH.

> Codex helped us turn iterative UI feedback into this coherent product, audit routes and pairing
> authentication, create the tests, isolate demo data from production, and validate the installer in
> clean Ubuntu VMs with both Nginx and Apache. A judge can install WATCH with one command or use this
> public synthetic demo immediately.

### 02:05–02:25 — honest close

Show the remediation preview, then the main dashboard.

> Scheduled reports and automatic remediation are the next step. This Build Week version previews
> the approval, backup, verification and rollback contract but never pretends to execute changes it
> does not yet perform. WATCH makes small-server operations clear, local-first and actionable.

## Recording checklist

- record at 1920×1080 with browser zoom at 100%;
- disable notifications and hide bookmarks or personal tabs;
- use the public demo, not localhost;
- keep the pointer still while speaking;
- show the product working before showing GitHub;
- say “GPT-5.6” and “Codex” explicitly;
- keep the final export below 2:50;
- upload to YouTube as **Public** and verify it in a private window;
- paste the YouTube URL and `/feedback` session ID into this file and Devpost.

## Honest limitations for judges

- the public demo uses synthetic events and preloaded GPT-style reports so it is safe and free to
  explore;
- point analysis is implemented but requires the installer’s own server-side OpenAI API key;
- free-form chat and scheduled reports are previews in v0.19.0;
- “Execute actions” demonstrates the guarded approval workflow but does not mutate a VPS;
- the Codex worker described in the roadmap is not bundled in v0.19.0.

## Final Devpost order

1. Join the OpenAI Build Week challenge with the submitting account.
2. Create the project in the **Developer Tools** track.
3. Paste the short and full descriptions above.
4. Add the public demo, repository and v0.19.0 release links.
5. Add the public YouTube URL.
6. Open `/feedback` in the main Codex build session and paste the returned session ID.
7. Preview every link in a private window.
8. Submit before **22 July 2026, 02:00 CEST**.
