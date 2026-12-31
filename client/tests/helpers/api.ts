const configuredBaseUrl = (
  import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api'
).replace(/\/+$/, '');

export const API_BASE_URL = new URL(configuredBaseUrl, 'http://localhost:3000')
  .toString()
  .replace(/\/+$/, '');

export const apiUrl = (path: string): string =>
  `${API_BASE_URL}${path.startsWith('/') ? path : `/${path}`}`;
