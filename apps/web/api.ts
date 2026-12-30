import { ZodError } from "zod";
import i18n from "./i18n.ts";
import { stageLabel } from "./labels.ts";

const serverErrors: Record<string, string> = {
  "Already registered or configured.": "alreadyRegistered",
  "Server error": "serverError",
  "Sign in again": "signInAgain",
  "Access denied": "accessDenied",
  "Project not found": "projectNotFound",
  "Task not found": "taskNotFound",
  "Task changed. Reopen it to see the latest version.": "taskChangedReopen",
  "Invalid assignee": "invalidAssignee",
  "Agent unavailable for task assignment.": "agentUnavailableAssignment",
  "Destination changed. Try again.": "destinationChanged",
  "Administrator access required": "administratorRequired",
  "Owner access required": "ownerRequired",
  "Unknown project": "unknownProject",
  "Invalid origin or content type": "invalidOriginContentType",
  "Invalid origin": "invalidOrigin",
  "Too many sign-in attempts. Try again later.": "tooManySignIn",
  "Invalid email or password": "invalidEmailPassword",
  "Invalid setup key": "invalidSetupKey",
  "Invalid or expired invitation": "invalidInvitation",
  "Unknown action": "unknownAction",
  "Current password is incorrect.": "currentPasswordIncorrect",
  "Session unavailable.": "sessionUnavailable",
  "Already a project member": "alreadyMember",
  "No regular account found. Administrators already have access.":
    "noRegularAccount",
  "Project unavailable": "projectUnavailable",
  "All agents are paused.": "allAgentsPaused",
  "Task changed or unavailable. Refresh before retrying.":
    "taskChangedUnavailable",
  "Agent disabled.": "agentDisabled",
  "Select a compatible agent.": "selectCompatibleAgent",
  "Configure a model provider first.": "configureProviderFirst",
  "Sprint unavailable.": "sprintUnavailable",
  "Task unavailable.": "taskUnavailable",
  "Awaiting human review.": "awaitingHumanReview",
  "Only assigned or agent-ready work can be claimed.": "onlyAssignedAgentReady",
  "Missing BDD scenarios.": "missingBddScenarios",
  "Unknown sprint candidate.": "unknownSprintCandidate",
  "Run already finished.": "runAlreadyFinished",
  "Proposal already resolved.": "proposalAlreadyResolved",
  "Invalid planning action.": "invalidPlanningAction",
  "Only proposed tasks can be approved.": "onlyProposedTasksApproved",
  "Only assigned work in Review can be completed.":
    "onlyAssignedReviewComplete",
  "Unknown workflow status.": "unknownWorkflowStatus",
  "This transition is disabled.": "transitionDisabled",
  "End date must be on or after start date.": "endAfterStart",
  "Only one planned sprint can start at a time.": "onePlannedSprint",
  "Invalid sprint destination.": "invalidSprintDestination",
  "Only the active sprint can be completed.": "onlyActiveSprintComplete",
  "Selection changed. Reselect unfinished tasks.": "selectionChanged",
  "Project changed. Preview again.": "projectChangedPreview",
  "Package no longer installed.": "packageNoLongerInstalled",
  "Usage changed. Preview again.": "usageChangedPreview",
  "Use HTTPS or configure HTTP_PROVIDER_ORIGINS.": "useHttps",
  "Administrator required.": "administratorRequiredPeriod",
  "Save a provider first.": "saveProviderFirst",
  "Provider test failed. Check URL, model and credentials.":
    "providerTestFailed",
  "Project lead required.": "projectLeadRequired",
  "Finish or cancel active runs first.": "finishOrCancelRuns",
  "Choose either replacement or removal.": "chooseReplaceOrRemove",
  "Replace or remove the saved key when changing the endpoint.":
    "replaceOrRemoveKey",
  "Agent type is fixed.": "agentTypeFixed",
  "Cancel active work before editing.": "cancelActiveWork",
  "External agent unavailable.": "externalAgentUnavailable",
  "Unknown agent.": "unknownAgent",
  "Cannot review this proposal.": "cannotReviewProposal",
  "Proposal changed. Refresh before reviewing.": "proposalChangedRefresh",
  "Settings changed. Reload the latest version.": "settingsChangedReload",
  "Names and identifiers must be unique in each section.": "uniqueNames",
  "Built-in workflow roles must be preserved.": "builtInRoles",
  "Use WIP limits on working stages.": "wipWorkingStages",
  "Unknown transition.": "unknownTransition",
  "Create a new stage to change completion behavior.": "newStageForCompletion",
  "Invalid template status.": "invalidTemplateStatus",
  "Invalid board layout.": "invalidBoardLayout",
  "Preserve field types and existing choices. Archive fields instead of deleting them.":
    "preserveFieldTypes",
  "Replacement exceeds WIP limit.": "replacementExceedsWip",
  "Unknown or archived field.": "unknownArchivedField",
  "Provider origin requires HTTPS or explicit authorization.":
    "providerOriginHttps",
  "Set FILO_MASTER_KEY to 32 random bytes in hex before using provider keys.":
    "missingMasterKey",
  "Agent token required.": "agentTokenRequired",
  "Invalid agent token.": "invalidAgentToken",
  "Request ID already used. Refresh before retrying.": "requestIdUsed",
  "Active run required.": "activeRunRequired",
  "Ownership changed.": "ownershipChanged",
  "No eligible sprint candidates.": "noEligibleSprintCandidates",
  "Task changed before execution.": "taskChangedBeforeExecution",
  "Run expired": "runExpired",
  "Invalid model response": "invalidModelResponse",
  "Model unavailable, timed out or credentials invalid": "modelUnavailable",
};

export function translateServerError(message: string) {
  const key = serverErrors[message];
  if (key) return i18n.t(`errors.server.${key}`);
  let match = message.match(/^(.+) is at its WIP limit \((\d+)\)\.$/);
  if (match)
    return i18n.t("errors.server.wipLimit", {
      name: stageLabel({ id: match[1], name: match[1] }, i18n.t),
      limit: match[2],
    });
  match = message.match(/^Provide choices for (.*)$/);
  if (match) return i18n.t("errors.server.provideChoices", { name: match[1] });
  match = message.match(/^(.+) is required\.$/);
  if (match) return i18n.t("errors.server.fieldRequired", { name: match[1] });
  match = message.match(/^Invalid value for (.*)$/);
  if (match) return i18n.t("errors.server.invalidValueFor", { name: match[1] });
  match = message.match(/^Provider HTTP (\d{3})$/);
  if (match) return i18n.t("errors.server.providerHttp", { status: match[1] });
  return message;
}

export const errorMessage = (e: unknown) =>
  e instanceof ZodError
    ? i18n.t("errors.unexpectedData")
    : e instanceof Error
      ? translateServerError(e.message)
      : String(e);

export class ApiError extends Error {
  readonly code: string;
  readonly status: number;
  constructor(status: number, message: string, code: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
export async function api(
  path: string,
  data?: object,
  signal?: AbortSignal,
): Promise<unknown> {
  const response = await fetch(
    `/api/v1/${path}`,
    data
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        }
      : { signal },
  );
  if (
    response.status === 401 &&
    !path.startsWith("auth/") &&
    path !== "session"
  )
    location.reload();
  let result: unknown;
  try {
    result = await response.json();
  } catch (e) {
    if (signal?.aborted) throw e;
    throw new ApiError(
      response.status,
      i18n.t("errors.unexpectedResponse"),
      "INVALID_RESPONSE",
    );
  }
  if (!response.ok) {
    const details = result && typeof result === "object" ? result : {};
    const message =
      "message" in details && typeof details.message === "string"
        ? translateServerError(details.message)
        : i18n.t("errors.requestFailed");
    const code =
      "code" in details && typeof details.code === "string"
        ? details.code
        : "REQUEST_ERROR";
    throw new ApiError(response.status, message, code);
  }
  return result;
}
