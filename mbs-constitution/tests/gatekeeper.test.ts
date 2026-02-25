/**
 * MBS Constitution — Gatekeeper Tests
 *
 * Covers: schema validation, rule enforcement, fail-closed behavior,
 * drift protection, self-improvement boundaries, proposal lifecycle.
 */

import { authorize, type Policy, type GatekeeperContext, ReasonCodes as RC } from "../checks/gatekeeper";

// ─── Test Helpers ────────────────────────────────────────────────────────────

const POLICY: Policy = JSON.parse(
  require("fs").readFileSync(require("path").join(__dirname, "..", "policies", "policy.json"), "utf-8")
);

function ctx(overrides: Partial<GatekeeperContext> = {}): GatekeeperContext {
  return {
    currentMonth: 7, // July — cooling season
    constitutionVersion: "1.2.0",
    callerConstitutionVersion: "1.2.0",
    ...overrides,
  };
}

let passed = 0;
let failed = 0;
const failures: string[] = [];

function assert(testName: string, condition: boolean) {
  if (condition) {
    passed++;
    console.log(`  ✓ ${testName}`);
  } else {
    failed++;
    failures.push(testName);
    console.log(`  ✗ ${testName}`);
  }
}

// ─── Test Suites ─────────────────────────────────────────────────────────────

console.log("\n═══════════════════════════════════════════════");
console.log("  MBS Constitution — Gatekeeper Test Suite");
console.log("═══════════════════════════════════════════════\n");

// ── Allowed Actions ──────────────────────────────────────────────────────────

console.log("▸ Allowed Actions");

{
  const result = authorize("metrics.read", ctx(), POLICY);
  assert("metrics.read is ALLOWED", result.decision === "ALLOW");
}

{
  const result = authorize("flow.read", ctx(), POLICY);
  assert("flow.read is ALLOWED", result.decision === "ALLOW");
}

{
  const result = authorize("plan.review", ctx(), POLICY);
  assert("plan.review is ALLOWED", result.decision === "ALLOW");
}

// ── Forbidden Actions ────────────────────────────────────────────────────────

console.log("\n▸ Forbidden Actions");

{
  const result = authorize("runtime.modifyCode", ctx(), POLICY);
  assert("runtime.modifyCode is BLOCKED", result.decision === "BLOCK");
  assert("  reason: FORBIDDEN", result.reasonCodes.includes(RC.FORBIDDEN));
}

{
  const result = authorize("schema.mutate", ctx(), POLICY);
  assert("schema.mutate is BLOCKED", result.decision === "BLOCK");
}

{
  const result = authorize("gatekeeper.modify", ctx(), POLICY);
  assert("gatekeeper.modify is BLOCKED", result.decision === "BLOCK");
}

{
  const result = authorize("constitution.selfModify", ctx(), POLICY);
  assert("constitution.selfModify is BLOCKED", result.decision === "BLOCK");
}

// ── Fail Closed: Unknown Actions ─────────────────────────────────────────────

console.log("\n▸ Fail Closed — Unknown Actions");

{
  const result = authorize("some.random.action", ctx(), POLICY);
  assert("Unknown action is BLOCKED", result.decision === "BLOCK");
  assert("  reason: UNKNOWN", result.reasonCodes.includes(RC.UNKNOWN));
}

{
  const result = authorize("", ctx(), POLICY);
  assert("Empty action string is BLOCKED", result.decision === "BLOCK");
}

// ── Scraping Prohibition ─────────────────────────────────────────────────────

console.log("\n▸ Scraping Prohibition");

{
  const result = authorize("scrape.competitor", ctx(), POLICY);
  assert("scrape.competitor is BLOCKED", result.decision === "BLOCK");
  assert("  reason: NO_SCRAPING", result.reasonCodes.includes(RC.NO_SCRAPING));
}

{
  const result = authorize("scrape.website", ctx(), POLICY);
  assert("scrape.website is BLOCKED", result.decision === "BLOCK");
}

// ── Season Compliance ────────────────────────────────────────────────────────

console.log("\n▸ Season Compliance");

{
  const result = authorize("pack.draft", ctx({ currentMonth: 7, serviceType: "ac_repair" }), POLICY);
  assert("AC repair in July (AC season) is ALLOWED", result.decision !== "BLOCK" || !result.reasonCodes.includes(RC.SEASON_VIOLATION));
}

{
  const result = authorize("pack.draft", ctx({ currentMonth: 7, serviceType: "furnace_repair" }), POLICY);
  assert("Furnace repair in July (AC season) is BLOCKED", result.decision === "BLOCK");
  assert("  reason: SEASON_VIOLATION", result.reasonCodes.includes(RC.SEASON_VIOLATION));
}

{
  const result = authorize("pack.draft", ctx({ currentMonth: 1, serviceType: "ac_install" }), POLICY);
  assert("AC install in January (Furnace season) is BLOCKED", result.decision === "BLOCK");
  assert("  reason: SEASON_VIOLATION", result.reasonCodes.includes(RC.SEASON_VIOLATION));
}

{
  const result = authorize("pack.draft", ctx({ currentMonth: 12, serviceType: "furnace_install" }), POLICY);
  assert("Furnace install in December (Furnace season) is OK", !result.reasonCodes.includes(RC.SEASON_VIOLATION));
}

// ── Shoulder Bias Enforcement ────────────────────────────────────────────────

console.log("\n▸ Shoulder Bias Enforcement");

{
  // April = shoulder with cooling bias → furnace blocked
  const result = authorize("pack.draft", ctx({ currentMonth: 4, serviceType: "furnace_repair" }), POLICY);
  assert("Furnace repair in April (shoulder/cooling bias) is BLOCKED", result.decision === "BLOCK");
  assert("  reason: SEASON_VIOLATION", result.reasonCodes.includes(RC.SEASON_VIOLATION));
}

{
  // April = shoulder with cooling bias → AC allowed
  const result = authorize("pack.draft", ctx({ currentMonth: 4, serviceType: "ac_repair" }), POLICY);
  assert("AC repair in April (shoulder/cooling bias) is ALLOWED", !result.reasonCodes.includes(RC.SEASON_VIOLATION));
}

{
  // October = shoulder with heating bias → AC blocked
  const result = authorize("pack.draft", ctx({ currentMonth: 10, serviceType: "ac_install" }), POLICY);
  assert("AC install in October (shoulder/heating bias) is BLOCKED", result.decision === "BLOCK");
  assert("  reason: SEASON_VIOLATION", result.reasonCodes.includes(RC.SEASON_VIOLATION));
}

{
  // October = shoulder with heating bias → furnace allowed
  const result = authorize("pack.draft", ctx({ currentMonth: 10, serviceType: "furnace_install" }), POLICY);
  assert("Furnace install in October (shoulder/heating bias) is ALLOWED", !result.reasonCodes.includes(RC.SEASON_VIOLATION));
}

// ── Flow Control ─────────────────────────────────────────────────────────────

console.log("\n▸ Flow Control");

{
  const result = authorize("plan.generate", ctx({ flowState: null }), POLICY);
  assert("plan.generate with missing flow state is BLOCKED", result.decision === "BLOCK");
  assert("  reason: FLOW_MISSING", result.reasonCodes.includes(RC.FLOW_MISSING));
}

{
  const result = authorize(
    "plan.generate",
    ctx({ flowState: { currentLoad: 10, maxCapacity: 10, waitlistActive: true } }),
    POLICY
  );
  assert("plan.generate at capacity is BLOCKED", result.decision === "BLOCK");
  assert("  reason: FLOW_AT_CAP", result.reasonCodes.includes(RC.FLOW_AT_CAP));
}

{
  const result = authorize(
    "plan.generate",
    ctx({ flowState: { currentLoad: 5, maxCapacity: 10, waitlistActive: false } }),
    POLICY
  );
  assert("plan.generate under capacity is ALLOWED", result.decision === "ALLOW");
}

// ── Budget Limits ────────────────────────────────────────────────────────────

console.log("\n▸ Budget Limits");

{
  const result = authorize(
    "budget.adjustUp",
    ctx({
      budgetContext: { currentWeeklyBudget: 1000, proposedWeeklyBudget: 1200, weeklyChangesSoFar: 0 },
      approvalState: { hasApproval: true },
    }),
    POLICY
  );
  assert("20% budget increase is BLOCKED (exceeds 10%)", result.decision === "BLOCK");
  assert("  reason: BUDGET_INCREASE_EXCEEDED", result.reasonCodes.includes(RC.BUDGET_INCREASE_EXCEEDED));
}

{
  const result = authorize(
    "budget.adjustUp",
    ctx({
      budgetContext: { currentWeeklyBudget: 1000, proposedWeeklyBudget: 1050, weeklyChangesSoFar: 0 },
      approvalState: { hasApproval: true },
    }),
    POLICY
  );
  assert("5% budget increase is ALLOWED (within 10%)", result.decision === "ALLOW");
}

{
  const result = authorize(
    "budget.adjustDown",
    ctx({
      budgetContext: { currentWeeklyBudget: 1000, proposedWeeklyBudget: 700, weeklyChangesSoFar: 0 },
      approvalState: { hasApproval: true },
    }),
    POLICY
  );
  assert("30% budget decrease is BLOCKED (exceeds 10%)", result.decision === "BLOCK");
  assert("  reason: BUDGET_DECREASE_EXCEEDED", result.reasonCodes.includes(RC.BUDGET_DECREASE_EXCEEDED));
}

// ── Geo Expansion Limits ─────────────────────────────────────────────────────

console.log("\n▸ Geo Expansion Limits");

{
  const result = authorize(
    "geo.addZip",
    ctx({
      geoContext: { currentRadiusMiles: 30, newZipsThisWeek: 2, proposedNewZips: 1 },
      approvalState: { hasApproval: true },
    }),
    POLICY
  );
  assert("Adding 3rd ZIP in week is BLOCKED (max 2)", result.decision === "BLOCK");
  assert("  reason: GEO_ZIPS_EXCEEDED", result.reasonCodes.includes(RC.GEO_ZIPS_EXCEEDED));
}

{
  const result = authorize(
    "geo.expandRadius",
    ctx({
      geoContext: { currentRadiusMiles: 50, newZipsThisWeek: 0, proposedRadiusMiles: 75 },
      approvalState: { hasApproval: true },
    }),
    POLICY
  );
  assert("Expanding to 75mi is BLOCKED (max 60)", result.decision === "BLOCK");
  assert("  reason: GEO_RADIUS_EXCEEDED", result.reasonCodes.includes(RC.GEO_RADIUS_EXCEEDED));
}

// ── Approval Gating ──────────────────────────────────────────────────────────

console.log("\n▸ Approval Gating");

{
  const result = authorize("publish.content", ctx(), POLICY);
  assert("publish.content without approval → NEEDS_APPROVAL", result.decision === "NEEDS_APPROVAL");
  assert("  reason: APPROVAL_REQUIRED", result.reasonCodes.includes(RC.APPROVAL_REQUIRED));
}

{
  const result = authorize(
    "publish.content",
    ctx({ approvalState: { hasApproval: true, approvalId: "appr-001" } }),
    POLICY
  );
  assert("publish.content with approval → ALLOW", result.decision === "ALLOW");
}

{
  const result = authorize("bundle.export", ctx(), POLICY);
  assert("bundle.export without approval → NEEDS_APPROVAL", result.decision === "NEEDS_APPROVAL");
}

// ── Drift Protection ─────────────────────────────────────────────────────────

console.log("\n▸ Drift Protection");

{
  const result = authorize(
    "metrics.read",
    ctx({ callerConstitutionVersion: "0.9.0", constitutionVersion: "1.2.0" }),
    POLICY
  );
  assert("Version mismatch is BLOCKED", result.decision === "BLOCK");
  assert("  reason: DRIFT_VERSION_MISMATCH", result.reasonCodes.includes(RC.DRIFT_VERSION_MISMATCH));
}

// ── Self-Improvement Boundaries ──────────────────────────────────────────────

console.log("\n▸ Self-Improvement Boundaries");

{
  const result = authorize(
    "proposal.create",
    ctx({
      proposalContext: { domain: "config.learned" },
    }),
    POLICY
  );
  assert("Proposal for config.learned is ALLOWED", result.decision === "ALLOW");
}

{
  const result = authorize(
    "proposal.create",
    ctx({
      proposalContext: { domain: "runtime.code" },
    }),
    POLICY
  );
  assert("Proposal for runtime.code is BLOCKED", result.decision === "BLOCK");
  assert("  reason: SELF_IMPROVE_FORBIDDEN", result.reasonCodes.includes(RC.SELF_IMPROVE_FORBIDDEN));
}

{
  const result = authorize(
    "proposal.create",
    ctx({
      proposalContext: { domain: "gatekeeper" },
    }),
    POLICY
  );
  assert("Proposal for gatekeeper is BLOCKED", result.decision === "BLOCK");
}

{
  const result = authorize(
    "proposal.apply",
    ctx({
      proposalContext: { domain: "geo.zipWeights", hasApproval: false, isSeparateApplyCommand: true },
      approvalState: { hasApproval: true },
    }),
    POLICY
  );
  assert("Apply without proposal approval is BLOCKED", result.decision === "BLOCK");
  assert("  reason: SELF_IMPROVE_APPROVAL_REQUIRED", result.reasonCodes.includes(RC.SELF_IMPROVE_APPROVAL_REQUIRED));
}

{
  const result = authorize(
    "proposal.apply",
    ctx({
      proposalContext: { domain: "geo.zipWeights", hasApproval: true, isSeparateApplyCommand: false },
      approvalState: { hasApproval: true },
    }),
    POLICY
  );
  assert("Apply without separate command is BLOCKED", result.decision === "BLOCK");
  assert("  reason: SEPARATE_APPLY", result.reasonCodes.includes(RC.SELF_IMPROVE_SEPARATE_APPLY));
}

{
  const result = authorize(
    "proposal.apply",
    ctx({
      proposalContext: { domain: "geo.zipWeights", hasApproval: true, isSeparateApplyCommand: true },
      approvalState: { hasApproval: true },
    }),
    POLICY
  );
  assert("Apply with approval + separate command → ALLOW", result.decision === "ALLOW");
}

// ── Auto-Publish Prevention ──────────────────────────────────────────────────

console.log("\n▸ Auto-Publish Prevention");

{
  const result = authorize("publish.autoPublish", ctx(), POLICY);
  assert("autoPublish is BLOCKED", result.decision === "BLOCK");
  assert("  reason: NO_AUTO_PUBLISH", result.reasonCodes.includes(RC.NO_AUTO_PUBLISH));
}

// ── Determinism ──────────────────────────────────────────────────────────────

console.log("\n▸ Determinism");

{
  const c = ctx();
  const r1 = authorize("plan.generate", { ...c, flowState: { currentLoad: 3, maxCapacity: 10, waitlistActive: false } }, POLICY);
  const r2 = authorize("plan.generate", { ...c, flowState: { currentLoad: 3, maxCapacity: 10, waitlistActive: false } }, POLICY);
  assert(
    "Same inputs produce same decision",
    r1.decision === r2.decision &&
    JSON.stringify(r1.reasonCodes) === JSON.stringify(r2.reasonCodes)
  );
}

// ── Policy Version in Result ─────────────────────────────────────────────────

console.log("\n▸ Response Metadata");

{
  const result = authorize("metrics.read", ctx(), POLICY);
  assert("evaluatedPolicyVersion is present", result.evaluatedPolicyVersion === "1.2.0");
  assert("timestamp is present", typeof result.timestamp === "string" && result.timestamp.length > 0);
}

// ── Fail Closed: Missing Policy ──────────────────────────────────────────────

console.log("\n▸ Fail Closed — Missing Policy");

{
  const result = authorize("metrics.read", ctx(), null as any);
  assert("null policy → BLOCK", result.decision === "BLOCK");
  assert("  reason: POLICY_MISSING", result.reasonCodes.includes(RC.POLICY_MISSING));
  assert("  evaluatedPolicyVersion: MISSING", result.evaluatedPolicyVersion === "MISSING");
}

{
  const result = authorize("metrics.read", ctx(), undefined as any);
  assert("undefined policy → BLOCK", result.decision === "BLOCK");
}

// ─── Summary ─────────────────────────────────────────────────────────────────

console.log("\n═══════════════════════════════════════════════");
console.log(`  Results: ${passed} passed, ${failed} failed`);
if (failures.length > 0) {
  console.log(`  Failed: ${failures.join(", ")}`);
}
console.log("═══════════════════════════════════════════════\n");

process.exit(failed > 0 ? 1 : 0);
