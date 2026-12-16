import { AUTHORITATIVE_STAGES_CONFIG, type AuthoritativeStageKey } from "@/types/journey";

/**
 * Rule threshold (in calendar days) above which an unfinished shipment
 * remaining in its current stage is flagged as «متأخرة».
 */
export const STALLED_STAGE_DAYS_THRESHOLD = 7;

/**
 * Operational business timezone for OUT reports and date-range presets.
 */
export const REPORTS_TIMEZONE = "Africa/Cairo";

export const CANONICAL_STAGE_TITLES: Record<AuthoritativeStageKey, string> =
  AUTHORITATIVE_STAGES_CONFIG.reduce(
    (acc, stage) => {
      acc[stage.key] = stage.title;
      return acc;
    },
    {} as Record<AuthoritativeStageKey, string>,
  );

export const CANONICAL_STAGE_LIST = AUTHORITATIVE_STAGES_CONFIG;
