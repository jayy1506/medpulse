import { getSessionToken } from '../utils/authSession';

const DEFAULT_CLOUDFLARE_API_URL = 'https://medpulse-1-f7ci.onrender.com';

// Resolve API endpoint against configured environment base URL
export const getApiUrl = (endpoint = '') => {
  if (endpoint.startsWith('http://') || endpoint.startsWith('https://')) return endpoint;

  const envBaseUrl = (import.meta.env.VITE_API_BASE_URL || import.meta.env.VITE_API_URL || '').trim().replace(/\/$/, '');
  const isCloudflareHost =
    typeof window !== 'undefined' &&
    (window.location.hostname.endsWith('.workers.dev') || window.location.hostname.endsWith('.pages.dev'));
  const baseUrl = envBaseUrl || (isCloudflareHost ? DEFAULT_CLOUDFLARE_API_URL : '');
  const cleanEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;

  if (!baseUrl) {
    return cleanEndpoint;
  }

  if (baseUrl.endsWith('/api') && cleanEndpoint.startsWith('/api/')) {
    return `${baseUrl}${cleanEndpoint.slice(4)}`;
  }
  return `${baseUrl}${cleanEndpoint}`;
};

export const apiClient = async (endpoint, options = {}) => {
  const url = getApiUrl(endpoint);
  const token = getSessionToken();
  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...options.headers
  };

  const config = {
    credentials: 'include',
    ...options,
    headers
  };

  try {
    const response = await fetch(url, config);
    const data = await response.json();
    return data;
  } catch (error) {
    console.warn(`[API Client Error] ${url}:`, error.message);
    return { success: false, error: error.message };
  }
};

export default apiClient;
