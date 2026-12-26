/**
 * What each action costs, in credits. Server-side only; the browser never
 * decides a price. (Phase 3 folds plan prices and grants into the same module.)
 *
 *   step         1   each workflow step that ran in a SUCCESSFUL run
 *   AI reply     5   a chat answer that finished with text
 *   agent build 50   building an automation, the one test run included
 *   preview      0   plan + preview + questions
 *   failure      0   a failed run, generation or build is refunded in full
 */

export const STEP_COST = 1;
export const AI_REPLY_COST = 5;
export const AGENT_BUILD_COST = 50;
export const PREVIEW_COST = 0;
