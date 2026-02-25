/**
 * MBS Constitution — Gatekeeper
 *
 * The Gatekeeper is the runtime enforcement engine of the Constitution.
 * Every action in the system must pass through authorize() before execution.
 *
 * Default rule: If an action is not explicitly allowed → BLOCK.
 * Deterministic: Same inputs always produce the same decision.
 */

// ─── Types ───────────────────────────────────────────────────────────────────

export interface Policy {
  version: string;
  allowedActions: string[];
  forbiddenActions: string[];
  approvalRequiredActions: string[];
  seasonRules: {
    acMonths: number[];
    furnaceMonths: number[];
    shoulderModeUpgradeBias: boolean;
    shoulderMonths?: number[];
  };
  flowControlRules: {
    enforceCaps: boolean;
    waitlistMode: boolean;
    failClosedOnMissingFlowState: boolean;
  };
  budgetChangeLimits: {
    maxWeeklyIncreasePercent: number;
    maxWeeklyDecreasePercent: number;
  };
  geoExpansionLimits: {
    maxRadiusMiles: number;
    maxNewZipsPerWeek: number;
  };
  privacy: {
    noPIIInAnalytics: boolean;
    hashIP: boolean;
    hashUserAgent: boolean;
  };
  publishing: {
    autoPublish: boolean;
  };
  selfImprovement: {
    allowedDomains: string[];
    forbiddenDomains: string[];
    proposalRequired: boolean;
    approvalRequired: boolean;
    applyRequiresSeparateCommand: boolean;
  };
  failureBehavior: {
    constitutionLoadFailure: string;
    gatekeeperException: string;
    unknownAction: string;
    missingFlowState: string;
    schemaValidationFailure: string;
  };
}

export interface GatekeeperContext {
  /** Current calendar month (1-12) */
  currentMonth?: number;
  /** Service type being referenced */
  serviceType?: string;
  /** Current flow state */
  flowState?: {
    currentLoad: number;
    maxCapacity: number;
    waitlistActive: boolean;
  } | null;
  /** Budget context for budget-change actions */
  budgetContext?: {
    currentWeeklyBudget: number;
    proposedWeeklyBudget: number;
    weeklyChangesSoFar: number; // cumulative % change this week
  };
  /** Geo context for expansion actions */
  geoContext?: {
    currentRadiusMiles: number;
    proposedRadiusMiles?: number;
    newZipsThisWeek: number;
    proposedNewZips?: number;
  };
  /** Approval state for actions that need approval */
  approvalState?: {
    hasApproval: boolean;
    approvalId?: string;
  };
  /** Proposal context for self-improvement actions */
  proposalContext?: {
    domain: string;
    proposalId?: string;
    hasApproval?: boolean;
    isSeparateApplyCommand?: boolean;
  };
  /** The constitution version the caller is running */
  callerConstitutionVersion?: string;
  /** Current constitution version */
  constitutionVersion?: string;
}

export type Decision = "ALLOW" | "BLOCK" | "NEEDS_APPROVAL";

export interface AuthorizationResult {
  decision: Decision;
  reasonCodes: string[];
  evaluatedPolicyVersion: string;
  timestamp: string;
}

// ─── Reason Codes ────────────────────────────────────────────────────────────

const RC = {
  ALLOWED: "ACTION_ALLOWED",
  FORBIDDEN: "ACTION_FORBIDDEN",
  UNKNOWN: "ACTION_UNKNOWN_DEFAULT_BLOCK",
  APPROVAL_REQUIRED: "APPROVAL_REQUIRED",
  APPROVAL_PRESENT: "APPROVAL_PRESENT",
  APPROVAL_MISSING: "APPROVAL_MISSING",
  SEASON_OK: "SEASON_COMPLIANT",
  SEASON_VIOLATION: "SEASON_VIOLATION",
  FLOW_OK: "FLOW_WITHIN_CAPS",
  FLOW_AT_CAP: "FLOW_AT_CAPACITY",
  FLOW_MISSING: "FLOW_STATE_MISSING_FAIL_CLOSED",
  BUDGET_OK: "BUDGET_WITHIN_LIMITS",
  BUDGET_INCREASE_EXCEEDED: "BUDGET_WEEKLY_INCREASE_EXCEEDED",
  BUDGET_DECREASE_EXCEEDED: "BUDGET_WEEKLY_DECREASE_EXCEEDED",
  GEO_OK: "GEO_WITHIN_LIMITS",
  GEO_RADIUS_EXCEEDED: "GEO_RADIUS_EXCEEDED",
  GEO_ZIPS_EXCEEDED: "GEO_NEW_ZIPS_PER_WEEK_EXCEEDED",
  NO_AUTO_PUBLISH: "AUTO_PUBLISH_DISABLED",
  NO_SCRAPING: "SCRAPING_FORBIDDEN",
  SELF_IMPROVE_ALLOWED: "SELF_IMPROVEMENT_DOMAIN_ALLOWED",
  SELF_IMPROVE_FORBIDDEN: "SELF_IMPROVEMENT_DOMAIN_FORBIDDEN",
  SELF_IMPROVE_PROPOSAL_REQUIRED: "SELF_IMPROVEMENT_PROPOSAL_REQUIRED",
  SELF_IMPROVE_APPROVAL_REQUIRED: "SELF_IMPROVEMENT_APPROVAL_REQUIRED",
  SELF_IMPROVE_SEPARATE_APPLY: "SELF_IMPROVEMENT_SEPARATE_APPLY_REQUIRED",
  DRIFT_VERSION_MISMATCH: "DRIFT_CONSTITUTION_VERSION_MISMATCH",
} as const;

// ─── Season Helpers ──────────────────────────────────────────────────────────

function getCurrentSeason(month: number, policy: Policy): "ac" | "furnace" | "shoulder" {
  const shoulder = policy.seasonRules.shoulderMonths ?? [];
  if (shoulder.includes(month)) return "shoulder";
  if (policy.seasonRules.acMonths.includes(month)) return "ac";
  if (policy.seasonRules.furnaceMonths.includes(month)) return "furnace";
  return "shoulder"; // safe default
}

function isSeasonCompliant(
  serviceType: string | undefined,
  month: number,
  policy: Policy
): { compliant: boolean; season: string } {
  const season = getCurrentSeason(month, policy);

  if (!serviceType) return { compliant: true, season };

  const acServices = ["ac_repair", "ac_install"];
  const furnaceServices = ["furnace_repair", "furnace_install"];

  if (season === "ac" && furnaceServices.includes(serviceType)) {
    return { compliant: false, season };
  }
  if (season === "furnace" && acServices.includes(serviceType)) {
    return { compliant: false, season };
  }

  return { compliant: true, season };
}

// ─── Gatekeeper ──────────────────────────────────────────────────────────────

export function authorize(
  action: string,
  context: GatekeeperContext,
  policy: Policy
): AuthorizationResult {
  const reasonCodes: string[] = [];
  let decision = "ALLOW" as Decision;
  const timestamp = new Date().toISOString();

  function block(code: string) {
    decision = "BLOCK";
    reasonCodes.push(code);
  }

  function needsApproval(code: string) {
    if (decision !== "BLOCK") {
      decision = "NEEDS_APPROVAL";
    }
    reasonCodes.push(code);
  }

  // ── 1. Check forbidden actions first ────────────────────────────────────
  if (policy.forbiddenActions.includes(action)) {
    block(RC.FORBIDDEN);
    return { decision, reasonCodes, evaluatedPolicyVersion: policy.version, timestamp };
  }

  // ── 2. Check scraping ──────────────────────────────────────────────────
  if (action.startsWith("scrape.")) {
    block(RC.NO_SCRAPING);
    return { decision, reasonCodes, evaluatedPolicyVersion: policy.version, timestamp };
  }

  // ── 3. Check auto-publish ──────────────────────────────────────────────
  if (action === "publish.autoPublish" && !policy.publishing.autoPublish) {
    block(RC.NO_AUTO_PUBLISH);
    return { decision, reasonCodes, evaluatedPolicyVersion: policy.version, timestamp };
  }

  // ── 4. Unknown action → BLOCK (fail closed) ────────────────────────────
  if (!policy.allowedActions.includes(action) && !policy.approvalRequiredActions.includes(action)) {
    block(RC.UNKNOWN);
    return { decision, reasonCodes, evaluatedPolicyVersion: policy.version, timestamp };
  }

  // ── 5. Drift protection: constitution version mismatch ─────────────────
  if (
    context.callerConstitutionVersion &&
    context.constitutionVersion &&
    context.callerConstitutionVersion !== context.constitutionVersion
  ) {
    block(RC.DRIFT_VERSION_MISMATCH);
    return { decision, reasonCodes, evaluatedPolicyVersion: policy.version, timestamp };
  }

  // ── 6. Season compliance ───────────────────────────────────────────────
  if (context.currentMonth !== undefined) {
    const seasonCheck = isSeasonCompliant(context.serviceType, context.currentMonth, policy);
    if (!seasonCheck.compliant) {
      block(RC.SEASON_VIOLATION);
    } else {
      reasonCodes.push(RC.SEASON_OK);
    }
  }

  // ── 7. Flow control ───────────────────────────────────────────────────
  const isLeadGenAction = [
    "plan.generate",
    "pack.draft",
    "bundle.create",
  ].includes(action);

  if (isLeadGenAction && policy.flowControlRules.enforceCaps) {
    if (context.flowState === null || context.flowState === undefined) {
      if (policy.flowControlRules.failClosedOnMissingFlowState) {
        block(RC.FLOW_MISSING);
      }
    } else if (context.flowState.currentLoad >= context.flowState.maxCapacity) {
      block(RC.FLOW_AT_CAP);
    } else {
      reasonCodes.push(RC.FLOW_OK);
    }
  }

  // ── 8. Budget limits ──────────────────────────────────────────────────
  if (
    (action === "budget.adjustUp" || action === "budget.adjustDown") &&
    context.budgetContext
  ) {
    const { currentWeeklyBudget, proposedWeeklyBudget } = context.budgetContext;
    if (currentWeeklyBudget > 0) {
      const changePct =
        ((proposedWeeklyBudget - currentWeeklyBudget) / currentWeeklyBudget) * 100;

      if (changePct > 0 && changePct > policy.budgetChangeLimits.maxWeeklyIncreasePercent) {
        block(RC.BUDGET_INCREASE_EXCEEDED);
      } else if (
        changePct < 0 &&
        Math.abs(changePct) > policy.budgetChangeLimits.maxWeeklyDecreasePercent
      ) {
        block(RC.BUDGET_DECREASE_EXCEEDED);
      } else {
        reasonCodes.push(RC.BUDGET_OK);
      }
    }
  }

  // ── 9. Geo expansion limits ───────────────────────────────────────────
  if (action === "geo.addZip" && context.geoContext) {
    const totalNewZips =
      context.geoContext.newZipsThisWeek + (context.geoContext.proposedNewZips ?? 1);
    if (totalNewZips > policy.geoExpansionLimits.maxNewZipsPerWeek) {
      block(RC.GEO_ZIPS_EXCEEDED);
    } else {
      reasonCodes.push(RC.GEO_OK);
    }
  }

  if (action === "geo.expandRadius" && context.geoContext) {
    if (
      context.geoContext.proposedRadiusMiles !== undefined &&
      context.geoContext.proposedRadiusMiles > policy.geoExpansionLimits.maxRadiusMiles
    ) {
      block(RC.GEO_RADIUS_EXCEEDED);
    } else {
      reasonCodes.push(RC.GEO_OK);
    }
  }

  // ── 10. Self-improvement boundaries ───────────────────────────────────
  if (action === "proposal.create" || action === "proposal.apply") {
    if (context.proposalContext) {
      const { domain } = context.proposalContext;

      if (policy.selfImprovement.forbiddenDomains.includes(domain)) {
        block(RC.SELF_IMPROVE_FORBIDDEN);
      } else if (!policy.selfImprovement.allowedDomains.includes(domain)) {
        block(RC.SELF_IMPROVE_FORBIDDEN);
      } else {
        reasonCodes.push(RC.SELF_IMPROVE_ALLOWED);
      }

      if (action === "proposal.apply") {
        if (policy.selfImprovement.approvalRequired && !context.proposalContext.hasApproval) {
          block(RC.SELF_IMPROVE_APPROVAL_REQUIRED);
        }
        if (
          policy.selfImprovement.applyRequiresSeparateCommand &&
          !context.proposalContext.isSeparateApplyCommand
        ) {
          block(RC.SELF_IMPROVE_SEPARATE_APPLY);
        }
      }
    }
  }

  // ── 11. Approval gating (if not already blocked) ──────────────────────
  if (decision !== "BLOCK" && policy.approvalRequiredActions.includes(action)) {
    if (context.approvalState?.hasApproval) {
      reasonCodes.push(RC.APPROVAL_PRESENT);
    } else {
      needsApproval(RC.APPROVAL_REQUIRED);
    }
  }

  // ── Final: if still ALLOW, confirm ────────────────────────────────────
  if (decision === "ALLOW") {
    reasonCodes.push(RC.ALLOWED);
  }

  return {
    decision,
    reasonCodes,
    evaluatedPolicyVersion: policy.version,
    timestamp,
  };
}

// ─── Exports ─────────────────────────────────────────────────────────────────

export { RC as ReasonCodes };
