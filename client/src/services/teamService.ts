import axios from 'axios';
import api, { API_BASE_URL } from './api';
import type { ApiResponse, AuthResponse, Invitation, InvitationDetails, Member } from '../types';

// Public invitation requests must neither attach nor invalidate a signed-in session.
const publicApi = axios.create({ baseURL: API_BASE_URL, timeout: 15_000 });

export const teamService = {
  async members(signal: AbortSignal) {
    return (await api.get<ApiResponse<Member[]>>('/workspace/members', { signal })).data.data;
  },
  async invitations(signal: AbortSignal) {
    return (await api.get<ApiResponse<Invitation[]>>('/invitations', { signal })).data.data;
  },
  async create(email: string) {
    return (await api.post<ApiResponse<{ invitation: Invitation; invitationLink: string }>>('/invitations', { email })).data.data;
  },
  async revoke(id: string) {
    await api.delete(`/invitations/${id}`);
  },
  async validate(token: string, signal: AbortSignal) {
    return (await publicApi.post<ApiResponse<InvitationDetails>>('/invitations/validate', { token }, { signal })).data.data;
  },
  async accept(token: string, credentials: { name: string; password: string }) {
    return (await publicApi.post<ApiResponse<AuthResponse>>('/invitations/accept', { token, ...credentials })).data.data;
  },
};
