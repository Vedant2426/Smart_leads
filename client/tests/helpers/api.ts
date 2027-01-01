export const API_BASE_URL = new URL('/api', window.location.origin).href;

export const apiUrl = (path: string): string =>
  `${API_BASE_URL}${path.startsWith('/') ? path : `/${path}`}`;
