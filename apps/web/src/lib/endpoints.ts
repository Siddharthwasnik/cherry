import type {
  ChangePasswordInput,
  CreateOpportunityInput,
  LoginInput,
  OpportunityListQueryInput,
  ProfileInput,
  RecruitmentDateInput,
  RegisterInput,
  RuleVersionInput,
  UpdateDateInput,
  UpdateOpportunityInput,
} from "@cherry/shared";
import { api } from "@/lib/api";
import type {
  AuthResponse,
  CandidateProfile,
  DashboardResponse,
  EligibilityIndexResponse,
  EligibilityResponse,
  Opportunity,
  OpportunityListResponse,
  RecruitmentDate,
  RuleVersion,
} from "@/types";

function toQueryString(query: Record<string, unknown>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === "") continue;
    params.set(key, String(value));
  }
  const serialized = params.toString();
  return serialized ? `?${serialized}` : "";
}

function segment(id: string): string {
  return encodeURIComponent(id);
}

export const authApi = {
  register: (input: RegisterInput) => api.post<AuthResponse>("/auth/register", input),
  login: (input: LoginInput) => api.post<AuthResponse>("/auth/login", input),
  logout: () => api.post<void>("/auth/logout"),
  me: () => api.get<AuthResponse>("/auth/me"),
  changePassword: (input: ChangePasswordInput) =>
    api.put<void>("/auth/password", input),
  deleteAccount: () => api.delete<void>("/auth/me"),
};

export const profileApi = {
  get: () => api.get<{ profile: CandidateProfile | null }>("/profile"),
  update: (input: ProfileInput) =>
    api.put<{ profile: CandidateProfile }>("/profile", input),
};

export const opportunityApi = {
  list: (query: OpportunityListQueryInput = {}) =>
    api.get<OpportunityListResponse>(
      `/opportunities${toQueryString(query as Record<string, unknown>)}`
    ),
  get: (id: string) =>
    api.get<{ opportunity: Opportunity }>(`/opportunities/${segment(id)}`),
  create: (input: CreateOpportunityInput) =>
    api.post<{ opportunity: Opportunity }>("/opportunities", input),
  update: (id: string, input: UpdateOpportunityInput) =>
    api.patch<{ opportunity: Opportunity }>(`/opportunities/${segment(id)}`, input),
  remove: (id: string) => api.delete<void>(`/opportunities/${segment(id)}`),
  addDate: (id: string, input: RecruitmentDateInput) =>
    api.post<{ date: RecruitmentDate }>(`/opportunities/${segment(id)}/dates`, input),
  updateDate: (id: string, dateId: string, input: UpdateDateInput) =>
    api.patch<{ date: RecruitmentDate }>(
      `/opportunities/${segment(id)}/dates/${segment(dateId)}`,
      input
    ),
  removeDate: (id: string, dateId: string) =>
    api.delete<void>(`/opportunities/${segment(id)}/dates/${segment(dateId)}`),
};

export const eligibilityApi = {
  index: () => api.get<EligibilityIndexResponse>("/eligibility"),
  evaluate: (opportunityId: string) =>
    api.get<EligibilityResponse>(`/eligibility/${segment(opportunityId)}`),
  listRules: (opportunityId: string) =>
    api.get<{ rules: RuleVersion[] }>(`/eligibility/${segment(opportunityId)}/rules`),
  createRule: (opportunityId: string, input: RuleVersionInput) =>
    api.post<{ ruleVersion: RuleVersion }>(
      `/eligibility/${segment(opportunityId)}/rules`,
      input
    ),
};

export const dashboardApi = {
  get: () => api.get<DashboardResponse>("/dashboard"),
};

export interface SyllabusSubjectWithTopics {
  id: string;
  opportunityId: string;
  name: string;
  order: number;
  topics: {
    id: string;
    name: string;
    order: number;
    status: "not_started" | "learning" | "revised";
    strength: "strong" | "average" | "weak" | null;
    questionsSolved: number;
  }[];
}

export interface SyllabusIndexResponse {
  subjects: SyllabusSubjectWithTopics[];
}

export const syllabusApi = {
  index: (query?: { opportunityId?: string }) =>
    api.get<SyllabusIndexResponse>(
      `/syllabus${query ? `?opportunityId=${query.opportunityId}` : ""}`
    ),
};
