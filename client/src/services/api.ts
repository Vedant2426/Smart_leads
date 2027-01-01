import axios from 'axios';
import type { AxiosError, InternalAxiosRequestConfig } from 'axios';
import { demoRemaining, useAuthStore } from '../store/authStore';

export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api';

export const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 15_000,
});

// Request interceptor — reads token from Zustand store (single source of truth)
api.interceptors.request.use(
  (config: InternalAxiosRequestConfig) => {
    const session = useAuthStore.getState();
    const { token } = session;
    if (token && session.workspace?.isDemo && !demoRemaining(session)) {
      session.finishDemo(token);
      throw new axios.CanceledError('Demo ended');
    }
    if (token && config.headers) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error: AxiosError) => { throw error; },
  { synchronous: true }
);

// Response interceptor — handles 401 by clearing auth state
api.interceptors.response.use(
  (response) => {
    const sent = response.config.headers.Authorization;
    const { token } = useAuthStore.getState();
    if ((sent || token) && sent !== `Bearer ${token}`) throw new axios.CanceledError('Session changed');
    return response;
  },
  (error: AxiosError) => {
    if (error.response?.status === 401) {
      const { logout, isAuthenticated, token, workspace, finishDemo } = useAuthStore.getState();
      // Only redirect if user was previously authenticated (avoid redirect loops)
      if (isAuthenticated && token && error.config?.headers.Authorization === `Bearer ${token}`) {
        if (workspace?.isDemo) {
          finishDemo(token);
          return Promise.reject(new axios.CanceledError('Demo ended'));
        }
        logout();
        window.location.href = '/login';
      }
    }
    return Promise.reject(error);
  }
);

export default api;
