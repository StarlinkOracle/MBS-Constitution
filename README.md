# mbs-constitution

Sovereign **Constitution-as-Code** system governing the MBS Master Orchestrator, Marketing Operator, and OpenClaw runtime.

The Constitution is the highest authority in the system. It enforces governance at runtime — not just documentation. It fails closed, is deterministic, versioned, and supports safe self-evolution through proposals while preventing silent self-modification.

## Authority Hierarchy

```
1. Constitution    →  Governs ALL
2. Orchestrator    →  Decides
3. Marketing Op    →  Drafts
4. OpenClaw        →  Executes
```

No component may bypass the Constitution.

## Repository Structure

```
mbs-constitution/
├── constitution/
│   └── CONSTITUTION.md          # Human-readable supreme law
├── policies/
│   └── policy.json              # Machine-readable policy rules
├── schemas/
│   ├── event.lead_created.json  # Lead event schema
│   ├── metrics.snapshot.json    # Metrics snapshot schema
│   ├── flow_state.json          # Flow control state schema
│   ├── plan.weekly.json         # Weekly plan schema
│   ├── pack.manifest.json       # Marketing pack manifest
│   ├── bundle.manifest.json     # Export bundle manifest
│   ├── checks.json              # Gatekeeper result schema
│   ├── approval.json            # Approval record schema
│   ├── alerts.json              # Alert schema
│   └── proposal.json            # Self-improvement proposal schema
├── checks/
│   ├── gatekeeper.ts            # Runtime enforcement engine
│   └── invariants.ts            # Runtime invariant checks
├── runtime/
│   └── constitutionLoader.ts    # Load, validate, freeze policy
├── tests/
│   ├── gatekeeper.test.ts       # Gatekeeper rule tests
│   ├── invariants.test.ts       # Invariant enforcement tests
│   └── schema.test.ts           # Schema validation tests
├── version.json                 # Constitution version tracking
├── package.json
├── tsconfig.json
└── README.md
```

## Quick Start

```bash
npm install
npm run build
npm test
```

## Core Concepts

### Gatekeeper

Every action must pass through `authorize(action, context)` before execution:

```typescript
import { authorize } from "./checks/gatekeeper";
import { getPolicy, getConstitutionVersion } from "./runtime/constitutionLoader";

const result = authorize("plan.generate", {
  currentMonth: 7,
  flowState: { currentLoad: 3, maxCapacity: 10, waitlistActive: false },
  constitutionVersion: getConstitutionVersion(),
  callerConstitutionVersion: getConstitutionVersion(),
}, getPolicy());

if (result.decision === "BLOCK") {
  throw new Error(`BLOCKED: ${result.reasonCodes.join(", ")}`);
}
if (result.decision === "NEEDS_APPROVAL") {
  // Queue for human approval
}
```

**Default rule**: If an action is not explicitly allowed → **BLOCK**.

### Constitution Loader

Load and freeze the constitution on boot:

```typescript
import { loadConstitution, getPolicy, getConstitutionVersion } from "./runtime/constitutionLoader";

// On system boot — fails hard if constitution is invalid
const state = loadConstitution("/path/to/mbs-constitution");

// Policy is now frozen in memory
const policy = getPolicy();           // Read-only
const version = getConstitutionVersion(); // "1.0.0"
```

If the Constitution fails to load, the system **HALTS**.

### Invariants

Validate manifests before any publish or export:

```typescript
import { validateInvariants } from "./checks/invariants";

const result = validateInvariants(myManifest, "1.0.0", true);
if (!result.passed) {
  throw new Error(`Invariant violations: ${result.violations.join(", ")}`);
}
```

### Safe Self-Evolution

The system may propose changes to learned configs, ZIP weights, negative keywords, experiments, and content templates. It may **never** auto-modify runtime code, schemas, gatekeeper logic, or core policy.

All evolution follows: **Propose → Validate → Approve → Apply**

## Integration with mbs-master-orchestrator

The orchestrator must:

1. **Load constitution on boot** — halt if it fails
2. **Call Gatekeeper before** every: plan generation, pack draft, budget adjustment, ZIP weight change, bundle export, proposal apply
3. **Fail closed** if constitution is unavailable
4. **Include `constitutionVersion`** in all bundle manifests, weekly reports, and logs

```typescript
// orchestrator/boot.ts
import { loadConstitution } from "mbs-constitution/runtime/constitutionLoader";

try {
  loadConstitution(CONSTITUTION_PATH);
} catch (err) {
  console.error("FATAL: Constitution failed to load. System halting.", err);
  process.exit(1);
}
```

## Integration with mbs-marketing-operator

The marketing operator must:

1. **Validate all outputs** against the appropriate JSON schema
2. **Include `constitutionVersion`** in every `pack_manifest.json`
3. **Reject invalid schema output** — do not produce malformed packs
4. **Never bypass approval requirements** — all packs requiring approval must be gated

## Key Policy Rules

| Rule | Limit |
|------|-------|
| Max weekly budget increase | 10% |
| Max weekly budget decrease | 20% |
| Max service radius | 60 miles |
| Max new ZIPs per week | 3 |
| AC season months | Apr–Sep |
| Furnace season months | Oct–Mar |
| Auto-publish | Disabled |
| Fail-closed on missing flow | Yes |

## Failure Modes

| Condition | Behavior |
|-----------|----------|
| Constitution fails to load | **HALT** |
| Gatekeeper throws | **BLOCK** |
| Unknown action | **BLOCK** |
| Missing flow state | **BLOCK** |
| Schema validation fails | **BLOCK** |
| Version drift detected | **BLOCK** |

## Versioning

- Stored in `version.json`
- All manifests must include `constitutionVersion`
- Breaking changes require major version bump
- Backward compatibility required for minor versions
- Full test suite must pass before version changes

## License

Private — Unlicensed.
