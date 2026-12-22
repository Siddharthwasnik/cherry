import {
  ApiErrorSchema,
  AuditLogListResponseSchema,
  CandidateProfilePatchSchema,
  ConsentCreateSchema,
  CreateEligibilityRuleVersionSchema,
  CreateExamSchema,
  CreateNotificationSchema,
  CreateOrganisationSchema,
  CreateRecruitmentDateSchema,
  CreateSourceDocumentSchema,
  CreateSyllabusItemSchema,
  CreateTrackedExamDateSchema,
  CreateTrackedExamSchema,
  DataExportSchema,
  DeleteAccountSchema,
  EligibilityBatchCheckResponseSchema,
  EligibilityCheckResponseSchema,
  EligibilityRuleVersionListResponseSchema,
  EligibilityRuleVersionResponseSchema,
  ExamListResponseSchema,
  HealthResponseSchema,
  MeResponseSchema,
  NotificationListResponseSchema,
  NotificationResponseSchema,
  OrganisationListResponseSchema,
  ProfileResponseSchema,
  ReminderSubscriptionListResponseSchema,
  ReminderSubscriptionResponseSchema,
  ReminderSubscriptionStateResponseSchema,
  ReviseNotificationSchema,
  StudyPlanResponseSchema,
  SyllabusMutationResponseSchema,
  TrackedExamDateResponseSchema,
  TrackedExamListResponseSchema,
  TrackedExamResponseSchema,
  UpdateReminderSubscriptionSchema,
  UpdateSyllabusItemSchema,
  UpdateStudyPlanTaskResponseSchema,
  UpdateStudyPlanTaskSchema,
  UpdateTrackedExamSchema,
  WithdrawConsentResponseSchema,
  type CandidateProfilePatch,
  type ConsentCreate,
  type CreateEligibilityRuleVersion,
  type CreateExam,
  type CreateNotification,
  type CreateOrganisation,
  type CreateRecruitmentDate,
  type CreateSourceDocument,
  type CreateSyllabusItem,
  type CreateTrackedExam,
  type CreateTrackedExamDate,
  type DataExport,
  type DeleteAccount,
  type EligibilityBatchCheckResponse,
  type EligibilityCheckResponse,
  type EligibilityRuleVersionListResponse,
  type EligibilityRuleVersionResponse,
  type HealthResponse,
  type MeResponse,
  type NotificationDetail,
  type NotificationSummary,
  type Organisation,
  type ProfileResponse,
  type ReminderSubscriptionListResponse,
  type ReminderSubscriptionResponse,
  type ReminderSubscriptionStateResponse,
  type ReviseNotification,
  type SyllabusMutationResponse,
  type StudyPlanResponse,
  type TrackedExamDateResponse,
  type TrackedExamListResponse,
  type TrackedExamResponse,
  type TrackedExamStatus,
  type UpdateReminderSubscription,
  type UpdateSyllabusItem,
  type UpdateStudyPlanTask,
  type UpdateStudyPlanTaskResponse,
  type UpdateTrackedExam,
  type WithdrawConsentResponse,
} from "@cherry/shared";
import { z, type ZodType } from "zod";

const DEFAULT_API_URL = "http://localhost:5000/api/v1";

export function apiBaseUrl(): string {
  return process.env.NEXT_PUBLIC_API_URL ?? DEFAULT_API_URL;
}

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: Record<string, string[]>;

  constructor(
    status: number,
    code: string,
    message: string,
    details?: Record<string, string[]>,
  ) {
    super(message);
    this.name = "ApiClientError";
    this.status = status;
    this.code = code;
    if (details) {
      this.details = details;
    }
  }
}

async function parseJsonSafe(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    throw new ApiClientError(
      response.status,
      "INTERNAL_ERROR",
      `The API returned a non-JSON response (${response.status}).`,
    );
  }
}

async function apiRequest<T>(
  path: string,
  schema: ZodType<T>,
  options: {
    method?: string;
    token?: string | null;
    body?: unknown;
  } = {},
): Promise<T> {
  const headers: Record<string, string> = {
    Accept: "application/json",
  };
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }
  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  const response = await fetch(`${apiBaseUrl()}${path}`, {
    method: options.method ?? "GET",
    cache: "no-store",
    headers,
    ...(options.body !== undefined
      ? { body: JSON.stringify(options.body) }
      : {}),
  });

  const payload = await parseJsonSafe(response);

  if (!response.ok) {
    const errParsed = ApiErrorSchema.safeParse(payload);
    if (errParsed.success) {
      throw new ApiClientError(
        response.status,
        errParsed.data.error.code,
        errParsed.data.error.message,
        errParsed.data.error.details,
      );
    }
    throw new ApiClientError(
      response.status,
      "INTERNAL_ERROR",
      `Request failed (${response.status}).`,
    );
  }

  const parsed = schema.safeParse(payload);
  if (!parsed.success) {
    throw new ApiClientError(
      response.status,
      "INTERNAL_ERROR",
      "The API returned an unexpected response.",
    );
  }
  return parsed.data;
}

async function apiRequestNoContent(
  path: string,
  options: {
    method: string;
    token: string;
    body?: unknown;
  },
): Promise<void> {
  const headers: Record<string, string> = {
    Accept: "application/json",
    Authorization: `Bearer ${options.token}`,
  };
  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  const response = await fetch(`${apiBaseUrl()}${path}`, {
    method: options.method,
    cache: "no-store",
    headers,
    ...(options.body !== undefined
      ? { body: JSON.stringify(options.body) }
      : {}),
  });

  if (response.status === 204) {
    return;
  }

  const payload = await parseJsonSafe(response);
  const errParsed = ApiErrorSchema.safeParse(payload);
  if (errParsed.success) {
    throw new ApiClientError(
      response.status,
      errParsed.data.error.code,
      errParsed.data.error.message,
      errParsed.data.error.details,
    );
  }
  throw new ApiClientError(
    response.status,
    "INTERNAL_ERROR",
    `Request failed (${response.status}).`,
  );
}

export async function fetchHealth(): Promise<HealthResponse> {
  const response = await fetch(`${apiBaseUrl()}/health`, {
    cache: "no-store",
    headers: { Accept: "application/json" },
  });

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new Error(
      `The API returned a non-JSON response (${response.status}).`,
    );
  }

  const parsed = HealthResponseSchema.safeParse(body);
  if (!parsed.success) {
    throw new Error("The API returned an unexpected health response.");
  }

  if (!response.ok) {
    throw new Error(
      parsed.data.database === "disconnected"
        ? "The API is running but cannot reach the database."
        : `The health check failed (${response.status}).`,
    );
  }

  return parsed.data;
}

export function fetchMe(token: string): Promise<MeResponse> {
  return apiRequest("/me", MeResponseSchema, { token });
}

export function grantConsent(
  token: string,
  input: ConsentCreate,
): Promise<MeResponse> {
  const body = ConsentCreateSchema.parse(input);
  return apiRequest("/me/consents", MeResponseSchema, {
    method: "POST",
    token,
    body,
  });
}

export function withdrawConsent(
  token: string,
): Promise<WithdrawConsentResponse> {
  return apiRequest("/me/consents/withdraw", WithdrawConsentResponseSchema, {
    method: "POST",
    token,
  });
}

export function fetchProfile(token: string): Promise<ProfileResponse> {
  return apiRequest("/me/profile", ProfileResponseSchema, { token });
}

export function patchProfile(
  token: string,
  input: CandidateProfilePatch,
): Promise<ProfileResponse> {
  const body = CandidateProfilePatchSchema.parse(input);
  return apiRequest("/me/profile", ProfileResponseSchema, {
    method: "PATCH",
    token,
    body,
  });
}

export function listExams(
  token: string,
  status?: TrackedExamStatus,
): Promise<TrackedExamListResponse> {
  const query = status ? `?status=${encodeURIComponent(status)}` : "";
  return apiRequest(`/me/exams${query}`, TrackedExamListResponseSchema, {
    token,
  });
}

export function getExam(
  token: string,
  examId: string,
): Promise<TrackedExamResponse> {
  return apiRequest(`/me/exams/${examId}`, TrackedExamResponseSchema, {
    token,
  });
}

export function createExam(
  token: string,
  input: CreateTrackedExam,
): Promise<TrackedExamResponse> {
  const body = CreateTrackedExamSchema.parse(input);
  return apiRequest("/me/exams", TrackedExamResponseSchema, {
    method: "POST",
    token,
    body,
  });
}

export function updateExam(
  token: string,
  examId: string,
  input: UpdateTrackedExam,
): Promise<TrackedExamResponse> {
  const body = UpdateTrackedExamSchema.parse(input);
  return apiRequest(`/me/exams/${examId}`, TrackedExamResponseSchema, {
    method: "PATCH",
    token,
    body,
  });
}

export function deleteExam(token: string, examId: string): Promise<void> {
  return apiRequestNoContent(`/me/exams/${examId}`, {
    method: "DELETE",
    token,
  });
}

export function addExamDate(
  token: string,
  examId: string,
  input: CreateTrackedExamDate,
): Promise<TrackedExamDateResponse> {
  const body = CreateTrackedExamDateSchema.parse(input);
  return apiRequest(
    `/me/exams/${examId}/dates`,
    TrackedExamDateResponseSchema,
    {
      method: "POST",
      token,
      body,
    },
  );
}

export function deleteExamDate(
  token: string,
  examId: string,
  dateId: string,
): Promise<void> {
  return apiRequestNoContent(`/me/exams/${examId}/dates/${dateId}`, {
    method: "DELETE",
    token,
  });
}

export function addSyllabusItem(
  token: string,
  examId: string,
  input: CreateSyllabusItem,
): Promise<SyllabusMutationResponse> {
  const body = CreateSyllabusItemSchema.parse(input);
  return apiRequest(
    `/me/exams/${examId}/syllabus`,
    SyllabusMutationResponseSchema,
    {
      method: "POST",
      token,
      body,
    },
  );
}

export function updateSyllabusItem(
  token: string,
  examId: string,
  itemId: string,
  input: UpdateSyllabusItem,
): Promise<SyllabusMutationResponse> {
  const body = UpdateSyllabusItemSchema.parse(input);
  return apiRequest(
    `/me/exams/${examId}/syllabus/${itemId}`,
    SyllabusMutationResponseSchema,
    {
      method: "PATCH",
      token,
      body,
    },
  );
}

export function deleteSyllabusItem(
  token: string,
  examId: string,
  itemId: string,
): Promise<void> {
  return apiRequestNoContent(`/me/exams/${examId}/syllabus/${itemId}`, {
    method: "DELETE",
    token,
  });
}

export function exportMyData(token: string): Promise<DataExport> {
  return apiRequest("/me/export", DataExportSchema, { token });
}

export function deleteMyAccount(
  token: string,
  input: DeleteAccount,
): Promise<void> {
  const body = DeleteAccountSchema.parse(input);
  return apiRequestNoContent("/me", {
    method: "DELETE",
    token,
    body,
  });
}

export function listOrganisations(): Promise<{
  items: Organisation[];
  nextCursor: string | null;
}> {
  return apiRequest("/recruitment/organisations", OrganisationListResponseSchema);
}

export function listRecruitmentExams() {
  return apiRequest("/recruitment/exams", ExamListResponseSchema);
}

export function listNotifications(): Promise<{
  items: NotificationSummary[];
  nextCursor: string | null;
}> {
  return apiRequest("/recruitment/notifications", NotificationListResponseSchema);
}

export function getNotification(
  notificationId: string,
): Promise<{ notification: NotificationDetail }> {
  return apiRequest(
    `/recruitment/notifications/${notificationId}`,
    NotificationResponseSchema,
  );
}

export function adminCreateOrganisation(
  token: string,
  input: CreateOrganisation,
) {
  const body = CreateOrganisationSchema.parse(input);
  return apiRequest("/admin/organisations", z.object({ organisation: z.unknown() }), {
    method: "POST",
    token,
    body,
  });
}

export function adminCreateExam(token: string, input: CreateExam) {
  const body = CreateExamSchema.parse(input);
  return apiRequest("/admin/exams", z.object({ exam: z.unknown() }), {
    method: "POST",
    token,
    body,
  });
}

export function adminCreateNotification(
  token: string,
  input: CreateNotification,
) {
  const body = CreateNotificationSchema.parse(input);
  return apiRequest("/admin/notifications", NotificationResponseSchema, {
    method: "POST",
    token,
    body,
  });
}

export function adminReviseNotification(
  token: string,
  notificationId: string,
  input: ReviseNotification,
) {
  const body = ReviseNotificationSchema.parse(input);
  return apiRequest(
    `/admin/notifications/${notificationId}/revisions`,
    NotificationResponseSchema,
    { method: "POST", token, body },
  );
}

export function adminVerifyNotification(
  token: string,
  notificationId: string,
) {
  return apiRequest(
    `/admin/notifications/${notificationId}/verify`,
    NotificationResponseSchema,
    { method: "POST", token },
  );
}

export function adminAddSourceDocument(
  token: string,
  notificationId: string,
  input: CreateSourceDocument,
) {
  const body = CreateSourceDocumentSchema.parse(input);
  return apiRequest(
    `/admin/notifications/${notificationId}/documents`,
    z.object({ document: z.unknown() }),
    { method: "POST", token, body },
  );
}

export function adminAddRecruitmentDate(
  token: string,
  notificationId: string,
  input: CreateRecruitmentDate,
) {
  const body = CreateRecruitmentDateSchema.parse(input);
  return apiRequest(
    `/admin/notifications/${notificationId}/dates`,
    z.object({ date: z.unknown() }),
    { method: "POST", token, body },
  );
}

export function adminVerifyRecruitmentDate(
  token: string,
  notificationId: string,
  dateId: string,
) {
  return apiRequest(
    `/admin/notifications/${notificationId}/dates/${dateId}/verify`,
    z.object({ date: z.unknown() }),
    { method: "POST", token },
  );
}

export function adminListAuditLogs(token: string) {
  return apiRequest("/admin/audit-logs", AuditLogListResponseSchema, { token });
}

export function fetchEligibilityRuleVersions(
  notificationId: string,
): Promise<EligibilityRuleVersionListResponse> {
  return apiRequest(
    `/notifications/${notificationId}/eligibility-rules`,
    EligibilityRuleVersionListResponseSchema,
  );
}

export function checkEligibility(
  token: string,
  notificationId: string,
): Promise<EligibilityCheckResponse> {
  return apiRequest(
    `/notifications/${notificationId}/check-eligibility`,
    EligibilityCheckResponseSchema,
    { method: "POST", token },
  );
}

export function checkEligibilityBatch(
  token: string,
  notificationIds: string[],
): Promise<EligibilityBatchCheckResponse> {
  return apiRequest(
    "/notifications/check-eligibility",
    EligibilityBatchCheckResponseSchema,
    { method: "POST", token, body: { notificationIds } },
  );
}

export function adminCreateEligibilityRuleVersion(
  token: string,
  notificationId: string,
  input: CreateEligibilityRuleVersion,
): Promise<EligibilityRuleVersionResponse> {
  const body = CreateEligibilityRuleVersionSchema.parse(input);
  return apiRequest(
    `/admin/notifications/${notificationId}/eligibility-rules`,
    EligibilityRuleVersionResponseSchema,
    { method: "POST", token, body },
  );
}

export function fetchReminderSubscription(
  token: string,
  examId: string,
): Promise<ReminderSubscriptionStateResponse> {
  return apiRequest(
    `/reminders/subscriptions/${examId}`,
    ReminderSubscriptionStateResponseSchema,
    { token },
  );
}

export function listReminderSubscriptions(
  token: string,
): Promise<ReminderSubscriptionListResponse> {
  return apiRequest(
    "/reminders/subscriptions",
    ReminderSubscriptionListResponseSchema,
    { token },
  );
}

export function updateReminderSubscription(
  token: string,
  examId: string,
  input: UpdateReminderSubscription,
): Promise<ReminderSubscriptionResponse> {
  const body = UpdateReminderSubscriptionSchema.parse(input);
  return apiRequest(
    `/reminders/subscriptions/${examId}`,
    ReminderSubscriptionResponseSchema,
    { method: "PUT", token, body },
  );
}

export function notificationCalendarUrl(notificationId: string): string {
  return `${apiBaseUrl()}/recruitment/notifications/${notificationId}/calendar.ics`;
}

export function fetchStudyPlan(token: string): Promise<StudyPlanResponse> {
  return apiRequest("/me/study-plan", StudyPlanResponseSchema, { token });
}

export function updateStudyPlanTask(
  token: string,
  taskId: string,
  input: UpdateStudyPlanTask,
): Promise<UpdateStudyPlanTaskResponse> {
  const body = UpdateStudyPlanTaskSchema.parse(input);
  return apiRequest(
    `/me/study-plan/tasks/${taskId}`,
    UpdateStudyPlanTaskResponseSchema,
    {
      method: "PATCH",
      token,
      body,
    },
  );
}
