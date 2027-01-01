import axios from 'axios';
import { API_BASE_URL } from './api';
import type { ApiResponse, AuthResponse, User } from '../types';

// Bind profile/end to the initiating token, never a later account.
const client = axios.create({ baseURL: API_BASE_URL, timeout: 15_000 });
const headers = (token: string) => ({ Authorization: `Bearer ${token}` });
type Profile = Omit<AuthResponse, 'token'>;

function readDemo(data: Profile, token: string, date?: string) {
  const { workspace, user } = data;
  if (!token || workspace?.isDemo !== true || !workspace.id || workspace.id !== user?.workspaceId ||
      !Number.isFinite(Date.parse(workspace.demoExpiresAt ?? ''))) {
    throw new Error('Invalid demo session');
  }
  const serverTime = Date.parse(date ?? '');
  // HTTP Date has whole-second precision. Don't add a phantom second to a
  // fresh session on an already synchronized device.
  const skew = serverTime - Date.now();
  const clockOffset = Math.abs(skew) > 2000 ? skew + 500 : 0;
  return { workspace, user, token, clockOffset };
}

export const demoService = {
  async start(role: User['role'], signal: AbortSignal) {
    const response = await client.post<ApiResponse<AuthResponse>>('/demo/start', { role }, { signal });
    return readDemo(response.data.data, response.data.data.token, response.headers.date);
  },
  async restore(token: string, signal: AbortSignal) {
    const response = await client.get<ApiResponse<Profile>>('/auth/profile', { headers: headers(token), signal });
    return readDemo(response.data.data, token, response.headers.date);
  },
  async end(token: string) {
    await client.post('/demo/end', {}, { headers: headers(token) });
  },
};

export function demoError(error: unknown) {
  const response = axios.isAxiosError(error) ? error.response : undefined;
  const retry = response?.headers['retry-after'];
  const delay = retry && /^\d+$/.test(retry) ? Number(retry) * 1000 : Date.parse(retry ?? '') - Date.now();
  const retryMs = Number.isFinite(delay) ? Math.max(0, delay) : 0;
  let message = 'Demonstrations are currently unavailable.';
  if (response?.status === 429) message = 'Too many demo requests. Please try again later.';
  else if (response?.status === 503 && response.data?.message === 'Demo temporarily unavailable. Please retry later.') {
    message = 'All demo workspaces are currently in use. Please try again shortly.';
  } else if (!response && axios.isAxiosError(error)) message = 'Unable to connect. Please try again.';
  return { message, retryMs };
}
