# MBS Constitution v1.0.0

## Preamble

This Constitution is the **supreme governing authority** for the MBS system,
including the Master Orchestrator, Marketing Operator, and OpenClaw Runtime.

Every action, plan, pack, bundle, and mutation in the system is subject to
this Constitution. No component may bypass, override, or silently modify
the rules defined herein.

**Failure mode: FAIL CLOSED.** If in doubt, BLOCK.

---

## Article I — Authority Hierarchy

The following hierarchy governs all decision-making. Each layer is subordinate
to the layer above it. No lower layer may override a higher layer.

| Rank | Component              | Role                                      |
|------|------------------------|--------------------------------------------|
| 1    | **Constitution**       | Governs ALL. Defines policy, schema, gates.|
| 2    | Master Orchestrator    | Decides. Plans. Coordinates.               |
| 3    | Marketing Operator     | Drafts. Proposes. Creates content.         |
| 4    | OpenClaw Runtime       | Executes. Follows instructions.            |

- OpenClaw **executes**.
- Master Orchestrator **decides**.
- Marketing Operator **drafts**.
- Constitution **governs ALL**.

No component may bypass the Constitution under any circumstances.

---

## Article II — Side-Effect Doctrine

All system actions are classified as:

1. **Pure reads** — Always allowed without gating.
2. **Mutations** — Require Gatekeeper authorization before execution.
3. **External side-effects** (publishing, API calls, spend changes) — Require
   Gatekeeper authorization AND may require explicit human approval.

No action with external side-effects may execute without passing through the
Gatekeeper. No silent side-effects are permitted.

---

## Article III — Season Enforcement

The system operates under seasonal rules for HVAC marketing:

- **AC Season**: April (4) through September (9)
- **Furnace Season**: October (10) through March (3)
- **Shoulder Mode**: Transition months where upgrade campaigns receive bias

### Rules

- Plans, packs, and bundles MUST align with the current season.
- Off-season content MUST NOT be published.
- During shoulder months, upgrade-focused campaigns receive priority.
- Season determination is based on the calendar month at plan generation time.

---

## Article IV — Flow Caps & Waitlist Doctrine

To protect small-team HVAC operations from being overwhelmed:

- **Flow caps are enforced.** The system respects maximum lead/job capacity.
- **Waitlist mode** is available when capacity is reached.
- If flow state is missing or unreadable, the system **fails closed** — no new
  lead generation actions are permitted.

### Rules

- `enforceCaps: true` — Always active.
- `waitlistMode: true` — Redirect overflow to waitlist rather than dropping.
- `failClosedOnMissingFlowState: true` — If flow state cannot be determined,
  BLOCK all lead generation actions.

---

## Article V — Budget Protection Rules

Budget changes are rate-limited to prevent runaway spend:

- **Maximum weekly increase**: 10% of current budget.
- **Maximum weekly decrease**: 20% of current budget.

No single action may exceed these limits. Compound changes within a week
are aggregated and checked against the weekly limit.

---

## Article VI — Geo Targeting Constraints

Geographic expansion is throttled to prevent overextension:

- **Maximum service radius**: 60 miles.
- **Maximum new ZIP codes per week**: 3.

Expansion beyond these limits requires an explicit proposal and approval.

---

## Article VII — Upgrade Prioritization Doctrine

During shoulder seasons and when system capacity allows:

- Upgrade campaigns (e.g., "Replace your aging AC unit") receive priority
  over repair-focused campaigns.
- This bias is configurable but defaults to ON.

---

## Article VIII — Approval Gating Doctrine

Certain actions are never auto-executed:

- **Publishing** any content externally requires approval.
- **Budget changes** exceeding thresholds require approval.
- **Geo expansion** beyond current boundaries requires approval.
- **Proposal application** always requires approval.
- **Schema or policy changes** always require approval (and a version bump).

The `autoPublish` flag is set to `false` by default. Changing it requires
a constitutional amendment (major version bump).

---

## Article IX — Drift Protection Doctrine

The system must detect and prevent configuration drift:

- All manifests include `constitutionVersion`.
- All packs include `deterministicHash`.
- If a manifest's `constitutionVersion` does not match the running
  Constitution, the action is BLOCKED.
- Runtime schema validation is mandatory.
- No schema mutation at runtime.
- No policy mutation at runtime.

---

## Article X — Privacy Doctrine

- No PII shall appear in analytics or logs.
- IP addresses must be hashed before storage.
- User agents must be hashed before storage.

---

## Article XI — Safe Self-Evolution Model

The system MAY evolve within strict boundaries.

### Allowed Self-Improvement Domains

The system may propose changes to:

- `config.learned` — Learned configuration values
- `geo.zipWeights` — ZIP code priority weights
- `ads.negatives` — Negative keyword lists
- `experiments` — A/B test configurations
- `content.templates` — Content/copy templates

### Forbidden Self-Modification Domains

The system MUST NEVER auto-modify:

- `runtime.code` — Any runtime source code
- `schemas` — JSON Schema definitions
- `gatekeeper` — Gatekeeper logic or rules
- `policy.core` — Core policy.json values

### Evolution Protocol

All self-evolution MUST follow this protocol:

```
Propose → Validate → Approve → Apply
```

1. **Propose**: Generate a proposal artifact with deterministic diff.
2. **Validate**: Gatekeeper validates proposal against boundaries.
3. **Approve**: Human reviews and creates `approval.json`.
4. **Apply**: Separate explicit command applies the approved change.

- `proposalRequired: true`
- `approvalRequired: true`
- `applyRequiresSeparateCommand: true`

---

## Article XII — Self-Modification Prohibition

No component of the system may modify:

- This Constitution
- The Gatekeeper
- JSON Schemas
- Core Policy

...without a formal Constitutional Amendment, which requires:

1. A written proposal with rationale
2. Human review and approval
3. A major version bump (if breaking) or minor version bump (if additive)
4. Full test suite passing
5. Explicit deployment

**Silent self-modification is absolutely prohibited.**

---

## Article XIII — Failure Behavior

### Constitution fails to load
→ **System HALTS.** No plans. No packs. No execution. Error logged.

### Gatekeeper throws an exception
→ Treat as **BLOCK**. Log the error. Do not proceed.

### Unknown action submitted
→ **BLOCK**. If an action is not explicitly in `allowedActions`, it is denied.

### Missing flow state
→ **BLOCK** all lead generation actions.

### Schema validation fails
→ **BLOCK** the output. Do not publish or transmit.

---

## Article XIV — Version Upgrade Protocol

- Constitution version is stored in `/version.json`.
- All manifests MUST include `constitutionVersion`.
- Breaking schema changes require a **major** version bump.
- Additive schema changes require a **minor** version bump.
- Backward compatibility is required for minor versions.
- All version changes require full test suite passing.

---

## Article XV — Scraping Prohibition

The system MUST NOT perform web scraping of any kind.
Competitor data must come from approved API sources only.

---

## Signatures

This Constitution is effective as of version 1.0.0.
All components loading this Constitution agree to be bound by its terms.

**Constitution Hash**: (computed at load time)
**Version**: 1.0.0
