import api from './api';
import type {
  AuthResponse,
  LoginCredentials,
  RegisterCredentials,
  User,
  WorkspaceSummary,
} from '../types';

interface ApiAuthResponse {
  success: boolean;
  message: string;
  data: AuthResponse;
}

interface ProfileResponse {
  success: boolean;
  message: string;
  data: { user: User; workspace: WorkspaceSummary };
}

export interface ProfileData {
  user: User;
  workspace: WorkspaceSummary;
}

export const authService = {
  async login(credentials: LoginCredentials): Promise<AuthResponse> {
    const response = await api.post<ApiAuthResponse>('/auth/login', credentials);
    return response.data.data; // unwrap the { success, message, data } wrapper
  },

  async register(credentials: RegisterCredentials): Promise<AuthResponse> {
    const response = await api.post<ApiAuthResponse>(
      '/auth/register-workspace',
      credentials
    );
    return response.data.data; // unwrap the { success, message, data } wrapper
  },

  async getProfile(): Promise<ProfileData> {
    const response = await api.get<ProfileResponse>('/auth/profile');
    return response.data.data;
  },
};
