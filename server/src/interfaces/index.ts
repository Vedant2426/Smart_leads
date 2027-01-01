export {
  IUser,
  IUserDocument,
  IUserPayload,
  IAuthenticatedUser,
  IAuthContext,
  ILoginRequest,
  IRegisterWorkspaceRequest,
  IAuthResponse,
} from './user.interface';
export {
  IWorkspace,
  IWorkspaceDocument,
  IWorkspaceSummary,
  IWorkspaceMember,
} from './workspace.interface';
export {
  IInvitation,
  IInvitationDocument,
  IInvitationSummary,
  IInvitationValidation,
  ICreateInvitationRequest,
  IValidateInvitationRequest,
  IAcceptInvitationRequest,
  InvitationStatus,
} from './invitation.interface';
export { ILead, ILeadDocument, ILeadQuery, ILeadCreateRequest, ILeadUpdateRequest } from './lead.interface';
export { ApiResponse, PaginatedResponse, PaginationMeta } from './response.interface';
export type {
  DashboardOverview,
  DashboardMetricComparison,
  DashboardSummaryMetric,
  DashboardTrendPoint,
  DashboardSourcePoint,
  DashboardRecentLead,
} from './dashboard.interface';
