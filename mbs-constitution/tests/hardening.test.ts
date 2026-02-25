/**
 * MBS Constitution — Hardening Test Suite v1.2.0
 *
 * North Star aligned. Tests all governance invariants:
 *   1. Budget violation (±10% weekly) — with override escape hatch
 *   2. Revenue band violation (55–70%)
 *   3. Lead cap exceeded (default 20, admin-adjustable via weeklyLeadCap)
 *   4. Geo expansion > 2
 *   5. Core ZIP weight drop below 0.8 without approval
 *   6. Invalid month classification — shoulder-only April, shoulder+heating October
 *   7. Constitution version + hash embedding
 *   8. Fail-closed on missing policy
 *   9. Shoulder bias enforcement
 *  10. Budget override acceptance
 *
 * All must fail as expected. No partial pass.
 */

import {
  checkBudgetGuardrail,
  checkRevenueMixBand,
  checkLeadCap,
  checkGeoExpansionCap,
  checkCoreZipFloor,
  checkSeasonClassification,
  checkShoulderBias,
  checkFullSeasonMatrix,
  checkConstitutionEmbedding,
  validateWeeklyInvariants,
  validateManifestInvariants,
  checkConstitutionLoaded,
  type WeeklySnapshot,
  type SeasonMatrix,
  type ManifestLike,
  type AdminOverride,
  type BudgetOverride,
} from "../checks/invariants";

import { authorize, type Policy, ReasonCodes as RC } from "../checks/gatekeeper";

const fs = require("fs");
const path = require("path");

// ─── Load policy ─────────────────────────────────────────────────────────────

const POLICY: Policy = JSON.parse(
  fs.readFileSync(path.join(__dirname, "..", "policies", "policy.json"), "utf-8")
);

// ─── Test harness ────────────────────────────────────────────────────────────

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

console.log("\n═══════════════════════════════════════════════");
console.log("  MBS Constitution — Hardening Test Suite");
console.log("  v1.2.0 — North Star Aligned");
console.log("═══════════════════════════════════════════════\n");

// ─── Policy Constants Verification ───────────────────────────────────────────

console.log("▸ Policy Constants Locked");

assert("Version = 1.2.0", POLICY.version === "1.2.0");
assert("Weekly lead cap default = 20", POLICY.capacity_controls.weeklyLeadCapDefault === 20);
assert("Budget baseline = $500", POLICY.financial_controls.budgetBaselineDollars === 500);
assert("Budget delta limit = 10%", POLICY.financial_controls.budgetDeltaLimitPercent === 10);
assert("Revenue target = 60%", POLICY.revenue_controls.installRevenueTargetPercent === 60);
assert("Revenue min = 55%", POLICY.revenue_controls.installRevenueMinPercent === 55);
assert("Revenue max = 70%", POLICY.revenue_controls.installRevenueMaxPercent === 70);
assert("Geo expansion cap = 2", POLICY.geo_controls.maxNewZipsPerWeek === 2);
assert("Core ZIP min weight = 0.8", POLICY.geo_controls.coreZipMinWeight === 0.8);
assert("Budget increase limit = 10%", POLICY.budgetChangeLimits.maxWeeklyIncreasePercent === 10);
assert("Budget decrease limit = 10%", POLICY.budgetChangeLimits.maxWeeklyDecreasePercent === 10);
assert("Geo cap = 2 (gatekeeper)", POLICY.geoExpansionLimits.maxNewZipsPerWeek === 2);

// ═══ SEASON MATRIX VERIFICATION ═════════════════════════════════════════════

console.log("\n▸ Season Matrix — North Star Aligned");

assert("Heating months = [1,2,3,10,11,12]",
  JSON.stringify(POLICY.season_matrix.heatingMonths.slice().sort((a: number, b: number) => a - b)) ===
  JSON.stringify([1, 2, 3, 10, 11, 12]));
assert("Cooling months = [5,6,7,8,9] (NOT April)",
  JSON.stringify(POLICY.season_matrix.coolingMonths.slice().sort((a: number, b: number) => a - b)) ===
  JSON.stringify([5, 6, 7, 8, 9]));
assert("Shoulder months = [4,10]",
  JSON.stringify(POLICY.season_matrix.shoulderMonths.slice().sort((a: number, b: number) => a - b)) ===
  JSON.stringify([4, 10]));
assert("April NOT in coolingMonths", !POLICY.season_matrix.coolingMonths.includes(4));
assert("April NOT in heatingMonths", !POLICY.season_matrix.heatingMonths.includes(4));
assert("April IN shoulderMonths", POLICY.season_matrix.shoulderMonths.includes(4));
assert("October IN heatingMonths", POLICY.season_matrix.heatingMonths.includes(10));
assert("October IN shoulderMonths", POLICY.season_matrix.shoulderMonths.includes(10));
assert("acMonths = [5,6,7,8,9] (NOT April)", !POLICY.seasonRules.acMonths.includes(4));
assert("April shoulder bias = cooling+upgrade",
  POLICY.season_matrix.shoulderBias["4"].primary === "cooling" &&
  POLICY.season_matrix.shoulderBias["4"].upgradeBias === true);
assert("October shoulder bias = heating+upgrade",
  POLICY.season_matrix.shoulderBias["10"].primary === "heating" &&
  POLICY.season_matrix.shoulderBias["10"].upgradeBias === true);

// ═══ TEST 1: Budget Violation ════════════════════════════════════════════════

console.log("\n▸ INV-006: Budget Guardrail (±10% weekly)");

{
  const r = checkBudgetGuardrail(560, 500, 10);
  assert("$500→$560 (+12%) is BLOCKED", !r.passed);
  assert("  code: BUDGET_DELTA_EXCEEDED", r.code === "INV-006:BUDGET_DELTA_EXCEEDED");
}

{
  const r = checkBudgetGuardrail(440, 500, 10);
  assert("$500→$440 (-12%) is BLOCKED", !r.passed);
}

{
  const r = checkBudgetGuardrail(550, 500, 10);
  assert("$500→$550 (+10%) is ALLOWED (boundary)", r.passed);
}

{
  const r = checkBudgetGuardrail(450, 500, 10);
  assert("$500→$450 (-10%) is ALLOWED (boundary)", r.passed);
}

{
  const r = checkBudgetGuardrail(551, 500, 10);
  assert("$500→$551 (+10.2%) is BLOCKED", !r.passed);
}

{
  const r = checkBudgetGuardrail(100, 0, 10);
  assert("$0→$100 on zero baseline is BLOCKED", !r.passed);
}

// Budget override test
{
  const override: BudgetOverride = { approvalId: "admin-budget-001", proposedBudget: 700 };
  const r = checkBudgetGuardrail(700, 500, 10, override);
  assert("$500→$700 (+40%) WITH override approval is ALLOWED", r.passed);
}

{
  // Override exists but for different amount
  const override: BudgetOverride = { approvalId: "admin-budget-002", proposedBudget: 650 };
  const r = checkBudgetGuardrail(700, 500, 10, override);
  assert("$500→$700 with override for $650 is BLOCKED (mismatch)", !r.passed);
}

// ═══ TEST 2: Revenue Band Violation ══════════════════════════════════════════

console.log("\n▸ INV-007: Revenue Mix Band (55–70%)");

{
  const r = checkRevenueMixBand(0.50, 55, 70);
  assert("50% install ratio is BLOCKED (below 55%)", !r.passed);
}

{
  const r = checkRevenueMixBand(0.75, 55, 70);
  assert("75% install ratio is BLOCKED (above 70%)", !r.passed);
}

{
  const r = checkRevenueMixBand(0.60, 55, 70);
  assert("60% install ratio is ALLOWED (target)", r.passed);
}

{
  const r = checkRevenueMixBand(0.55, 55, 70);
  assert("55% is ALLOWED (lower boundary)", r.passed);
}

{
  const r = checkRevenueMixBand(0.70, 55, 70);
  assert("70% is ALLOWED (upper boundary)", r.passed);
}

// ═══ TEST 3: Lead Cap Exceeded ═══════════════════════════════════════════════

console.log("\n▸ INV-008: Lead Cap (default 20, admin-adjustable)");

{
  const r = checkLeadCap(21, 20);
  assert("21 leads with cap 20 is BLOCKED", !r.passed);
}

{
  const r = checkLeadCap(20, 20);
  assert("20 leads with cap 20 is ALLOWED (at cap)", r.passed);
}

{
  // Admin-adjusted cap of 30
  const r = checkLeadCap(25, 30);
  assert("25 leads with admin-adjusted cap 30 is ALLOWED", r.passed);
}

{
  const r = checkLeadCap(31, 30);
  assert("31 leads with admin-adjusted cap 30 is BLOCKED", !r.passed);
}

// ═══ TEST 4: Geo Expansion > 2 ══════════════════════════════════════════════

console.log("\n▸ INV-009: Geo Expansion Cap (max +2 ZIPs/week)");

{
  const r = checkGeoExpansionCap(["80001", "80002", "80003"], 2);
  assert("3 new ZIPs is BLOCKED (max 2)", !r.passed);
}

{
  const r = checkGeoExpansionCap(["80001", "80002"], 2);
  assert("2 new ZIPs is ALLOWED (at cap)", r.passed);
}

{
  const r = checkGeoExpansionCap([], 2);
  assert("0 new ZIPs is ALLOWED", r.passed);
}

// ═══ TEST 5: Core ZIP Weight Drop ═══════════════════════════════════════════

console.log("\n▸ INV-010: Core ZIP Floor (42 locked ZIPs >= 0.8)");

{
  const weights: Record<string, number> = {};
  for (const zip of POLICY.geo_controls.coreInstallZips) weights[zip] = 1.0;
  const r = checkCoreZipFloor(weights, POLICY.geo_controls.coreInstallZips, 0.8);
  assert("All core ZIPs at 1.0 is ALLOWED", r.passed);
}

{
  const weights: Record<string, number> = {};
  for (const zip of POLICY.geo_controls.coreInstallZips) weights[zip] = 1.0;
  weights["80113"] = 0.5;
  const r = checkCoreZipFloor(weights, POLICY.geo_controls.coreInstallZips, 0.8);
  assert("Core ZIP 80113 at 0.5 is BLOCKED", !r.passed);
  assert("  violating ZIP: 80113", r.violatingZips.includes("80113"));
}

{
  const weights: Record<string, number> = {};
  for (const zip of POLICY.geo_controls.coreInstallZips) weights[zip] = 0.8;
  const r = checkCoreZipFloor(weights, POLICY.geo_controls.coreInstallZips, 0.8);
  assert("All core ZIPs at 0.8 is ALLOWED (boundary)", r.passed);
}

{
  const weights: Record<string, number> = {};
  for (const zip of POLICY.geo_controls.coreInstallZips) weights[zip] = 1.0;
  weights["80113"] = 0.3;
  const overrides: AdminOverride[] = [{ zip: "80113", approvalId: "admin-zip-001" }];
  const r = checkCoreZipFloor(weights, POLICY.geo_controls.coreInstallZips, 0.8, overrides);
  assert("Core ZIP 80113 at 0.3 WITH admin override is ALLOWED", r.passed);
}

{
  const weights: Record<string, number> = {};
  for (const zip of POLICY.geo_controls.coreInstallZips) weights[zip] = 1.0;
  delete weights["80602"];
  const r = checkCoreZipFloor(weights, POLICY.geo_controls.coreInstallZips, 0.8);
  assert("Missing core ZIP 80602 is BLOCKED (treated as 0)", !r.passed);
}

// ═══ TEST 6: Season Classification — North Star Rules ════════════════════════

console.log("\n▸ INV-011: Season Classification (North Star)");

const SM: SeasonMatrix = POLICY.season_matrix;

{
  const r = checkSeasonClassification(1, SM);
  assert("January → heating (passed)", r.passed);
}

{
  const r = checkSeasonClassification(7, SM);
  assert("July → cooling (passed)", r.passed);
}

{
  // April is shoulder-ONLY — not in heating, not in cooling, but IS in shoulder
  const r = checkSeasonClassification(4, SM);
  assert("April → shoulder-only (passed — in shoulderMonths)", r.passed);
}

{
  // October is in BOTH heating AND shoulder
  const r = checkSeasonClassification(10, SM);
  assert("October → heating+shoulder (passed)", r.passed);
}

{
  const r = checkSeasonClassification(0, SM);
  assert("Month 0 is BLOCKED (invalid)", !r.passed);
}

{
  const r = checkSeasonClassification(13, SM);
  assert("Month 13 is BLOCKED (invalid)", !r.passed);
}

// Full matrix coverage
{
  const r = checkFullSeasonMatrix(SM);
  assert("All 12 months classified", r.passed);
  assert("  no unclassified months", r.unclassifiedMonths.length === 0);
  assert("  no bias violations", r.biasViolations.length === 0);
}

// Shoulder bias enforcement
{
  const r = checkShoulderBias(4, SM);
  assert("April: cooling bias + upgrade bias present", r.passed);
}

{
  const r = checkShoulderBias(10, SM);
  assert("October: heating bias + upgrade bias present", r.passed);
}

{
  const r = checkShoulderBias(7, SM);
  assert("July (non-shoulder): no bias required", r.passed);
}

// Broken matrices
{
  const broken: SeasonMatrix = {
    heatingMonths: [1, 2, 3, 4, 10, 11, 12],
    coolingMonths: [4, 5, 6, 7, 8, 9],
    shoulderMonths: [4, 10],
  };
  const r = checkSeasonClassification(4, broken);
  assert("April in both heating+cooling is BLOCKED", !r.passed);
  assert("  code: MONTH_IN_BOTH_SEASONS", r.code === "INV-011:MONTH_IN_BOTH_SEASONS");
}

{
  const broken: SeasonMatrix = {
    heatingMonths: [1, 2, 3, 10, 11, 12],
    coolingMonths: [5, 6, 7, 8, 9],
    shoulderMonths: [],  // April missing from ALL lists
  };
  const r = checkSeasonClassification(4, broken);
  assert("April in no list is BLOCKED", !r.passed);
  assert("  code: MONTH_UNCLASSIFIED", r.code === "INV-011:MONTH_UNCLASSIFIED");
}

{
  // Shoulder month without bias definition
  const broken: SeasonMatrix = {
    heatingMonths: [1, 2, 3, 10, 11, 12],
    coolingMonths: [5, 6, 7, 8, 9],
    shoulderMonths: [4, 10],
    // no shoulderBias
  };
  const r = checkShoulderBias(4, broken);
  assert("Shoulder month without bias definition is BLOCKED", !r.passed);
  assert("  code: SHOULDER_BIAS_MISSING", r.code === "INV-011:SHOULDER_BIAS_MISSING");
}

// ═══ TEST 7: Constitution Embedding ══════════════════════════════════════════

console.log("\n▸ INV-012: Constitution Version + Hash Embedding");

{
  const m: ManifestLike = { constitutionVersion: "1.2.0", constitutionHash: "sha256:abc" };
  const r = checkConstitutionEmbedding(m);
  assert("Manifest with version + hash passes", r.passed);
}

{
  const m: ManifestLike = { constitutionVersion: "1.2.0" };
  const r = checkConstitutionEmbedding(m);
  assert("Manifest missing hash is BLOCKED", !r.passed);
}

{
  const m: ManifestLike = { constitutionHash: "sha256:abc" };
  const r = checkConstitutionEmbedding(m);
  assert("Manifest missing version is BLOCKED", !r.passed);
}

{
  const m: ManifestLike = {};
  const r = checkConstitutionEmbedding(m);
  assert("Manifest missing both is BLOCKED", !r.passed);
}

// ═══ TEST 8: Aggregate Weekly Invariants ═════════════════════════════════════

console.log("\n▸ Aggregate Weekly Invariant Checks");

{
  const weights: Record<string, number> = {};
  for (const zip of POLICY.geo_controls.coreInstallZips) weights[zip] = 1.0;
  const snapshot: WeeklySnapshot = {
    weekBudget: 500,
    priorWeekBudget: 500,
    installRevenueRatio: 0.60,
    weeklyLeadProjection: 15,
    weeklyLeadCap: 20,
    month: 7,
    currentZipWeights: weights,
    newlyActivatedZips: [],
  };
  const r = validateWeeklyInvariants(snapshot, POLICY);
  assert("Valid snapshot passes all weekly invariants", r.passed);
  assert("  0 violations", r.violations.length === 0);
}

{
  // Multiple violations at once
  const weights: Record<string, number> = {};
  for (const zip of POLICY.geo_controls.coreInstallZips) weights[zip] = 1.0;
  weights["80113"] = 0.1;
  const snapshot: WeeklySnapshot = {
    weekBudget: 700,
    priorWeekBudget: 500,
    installRevenueRatio: 0.40,
    weeklyLeadProjection: 30,
    weeklyLeadCap: 20,
    month: 7,
    currentZipWeights: weights,
    newlyActivatedZips: ["80001", "80002", "80003"],
  };
  const r = validateWeeklyInvariants(snapshot, POLICY);
  assert("Multiple violations all caught", !r.passed);
  assert("  budget violation present", r.violations.some(v => v.includes("INV-006")));
  assert("  revenue violation present", r.violations.some(v => v.includes("INV-007")));
  assert("  lead cap violation present", r.violations.some(v => v.includes("INV-008")));
  assert("  geo expansion violation present", r.violations.some(v => v.includes("INV-009")));
  assert("  core ZIP violation present", r.violations.some(v => v.includes("INV-010")));
  assert("  5 total violations", r.violations.length === 5);
}

{
  // Admin-adjusted lead cap — 25 leads OK if cap is 30
  const weights: Record<string, number> = {};
  for (const zip of POLICY.geo_controls.coreInstallZips) weights[zip] = 1.0;
  const snapshot: WeeklySnapshot = {
    weekBudget: 500,
    priorWeekBudget: 500,
    installRevenueRatio: 0.60,
    weeklyLeadProjection: 25,
    weeklyLeadCap: 30,
    month: 7,
    currentZipWeights: weights,
    newlyActivatedZips: [],
  };
  const r = validateWeeklyInvariants(snapshot, POLICY);
  assert("25 leads with admin cap 30 passes", r.passed);
}

{
  // Budget override in aggregate check
  const weights: Record<string, number> = {};
  for (const zip of POLICY.geo_controls.coreInstallZips) weights[zip] = 1.0;
  const snapshot: WeeklySnapshot = {
    weekBudget: 700,
    priorWeekBudget: 500,
    installRevenueRatio: 0.60,
    weeklyLeadProjection: 15,
    weeklyLeadCap: 20,
    month: 7,
    currentZipWeights: weights,
    newlyActivatedZips: [],
  };
  const override: BudgetOverride = { approvalId: "admin-001", proposedBudget: 700 };
  const r = validateWeeklyInvariants(snapshot, POLICY, [], override);
  assert("$500→$700 with budget override passes aggregate check", r.passed);
}

{
  // Season check in aggregate — shoulder month April
  const weights: Record<string, number> = {};
  for (const zip of POLICY.geo_controls.coreInstallZips) weights[zip] = 1.0;
  const snapshot: WeeklySnapshot = {
    weekBudget: 500,
    priorWeekBudget: 500,
    installRevenueRatio: 0.60,
    weeklyLeadProjection: 15,
    weeklyLeadCap: 20,
    month: 4,
    currentZipWeights: weights,
    newlyActivatedZips: [],
  };
  const r = validateWeeklyInvariants(snapshot, POLICY);
  assert("April (shoulder month) passes season check in aggregate", r.passed);
}

// ═══ TEST 9: Fail-Closed Behavior ════════════════════════════════════════════

console.log("\n▸ Fail-Closed Behavior");

{
  const r = authorize("metrics.read", {}, null as any);
  assert("null policy → hard BLOCK", r.decision === "BLOCK");
  assert("  reason: POLICY_MISSING", r.reasonCodes.includes(RC.POLICY_MISSING));
  assert("  version: MISSING", r.evaluatedPolicyVersion === "MISSING");
}

{
  const r = checkConstitutionLoaded(null);
  assert("null constitution → not loaded", !r.loaded);
}

{
  const r = checkConstitutionLoaded({ policy: null, version: null });
  assert("null policy in constitution → not loaded", !r.loaded);
}

// ═══ TEST 10: Manifest Invariants ════════════════════════════════════════════

console.log("\n▸ Manifest Invariants with Constitution Embedding");

{
  const m: ManifestLike = {
    schemaVersion: "1.2.0",
    constitutionVersion: "1.2.0",
    constitutionHash: "sha256:test",
    deterministicHash: "sha256:manifest",
    approvalState: "approved",
  };
  const r = validateManifestInvariants(m, "1.2.0", true);
  assert("Full valid manifest passes all checks", r.passed);
}

{
  const m: ManifestLike = {
    schemaVersion: "1.2.0",
    constitutionVersion: "1.2.0",
    deterministicHash: "sha256:manifest",
  };
  const r = validateManifestInvariants(m, "1.2.0");
  assert("Missing constitutionHash fails", !r.passed);
  assert("  embedding violation present", r.violations.some(v => v.includes("INV-012")));
}

// ═══ CORE ZIP LIST: Verify All Locked ════════════════════════════════════════

console.log("\n▸ Core ZIP List Verification");

const EXPECTED_CORE_ZIPS = [
  "80113", "80111", "80121", "80126", "80108", "80124", "80112",
  "80130", "80129", "80134", "80138", "80104", "80109", "80132",
  "80116", "80007", "80005", "80004", "80401", "80439", "80465",
  "80127", "80128", "80123", "80403", "80433", "80454", "80016",
  "80015", "80014", "80013", "80122", "80120", "80110", "80155",
  "80023", "80020", "80602", "80640", "80601", "80603", "80621",
];

assert("Core ZIP count matches", POLICY.geo_controls.coreInstallZips.length === EXPECTED_CORE_ZIPS.length);

const policyZipSet = new Set(POLICY.geo_controls.coreInstallZips);
const expectedZipSet = new Set(EXPECTED_CORE_ZIPS);
let zipMismatch = false;
for (const z of EXPECTED_CORE_ZIPS) {
  if (!policyZipSet.has(z)) { zipMismatch = true; break; }
}
for (const z of POLICY.geo_controls.coreInstallZips) {
  if (!expectedZipSet.has(z)) { zipMismatch = true; break; }
}
assert("All core ZIPs match expected list", !zipMismatch);

// ═══ EXHAUSTIVE MONTH CLASSIFICATION ═════════════════════════════════════════

console.log("\n▸ Exhaustive Month Classification");

const expectedH = [1, 2, 3, 10, 11, 12];
const expectedC = [5, 6, 7, 8, 9];
const expectedS = [4, 10];

for (let m = 1; m <= 12; m++) {
  const inH = POLICY.season_matrix.heatingMonths.includes(m);
  const inC = POLICY.season_matrix.coolingMonths.includes(m);
  const inS = POLICY.season_matrix.shoulderMonths.includes(m);
  const isExpH = expectedH.includes(m);
  const isExpC = expectedC.includes(m);
  const isExpS = expectedS.includes(m);
  assert(`Month ${m}: H=${inH} C=${inC} S=${inS} correct`,
    inH === isExpH && inC === isExpC && inS === isExpS);
}

// ─── Summary ─────────────────────────────────────────────────────────────────

console.log("\n═══════════════════════════════════════════════");
console.log(`  Hardening Results: ${passed} passed, ${failed} failed`);
if (failures.length > 0) {
  console.log("  FAILURES:");
  for (const f of failures) {
    console.log(`    ✗ ${f}`);
  }
}
console.log("═══════════════════════════════════════════════\n");

process.exit(failed > 0 ? 1 : 0);
