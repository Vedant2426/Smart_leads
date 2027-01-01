import type { AxiosError } from 'axios';

interface ApiErrorResponse {
  message?: string;
  data?: { message?: string } | Array<{ field: string; message: string }>;
}

/**
 * Extracts a human-readable error message from various error shapes.
 * Handles Axios errors, standard Error objects, and unknown types.
 */
export const extractErrorMessage = (error: unknown, fallback = 'An unexpected error occurred'): string => {
  // Axios error with response data
  if (isAxiosError(error)) {
    const data = error.response?.data as ApiErrorResponse | undefined;
    if (error.response?.status === 429 && data?.message?.startsWith('Demo lead limit reached')) {
      return 'This temporary workspace has reached its lead limit. An administrator can delete a lead to make room.';
    }

    // Validation errors (array of field errors)
    if (data?.data && Array.isArray(data.data)) {
      return data.data.map((e) => e.message).join(', ');
    }

    // Simple message
    if (data?.message) {
      return data.message;
    }

    // Network error
    if (error.code === 'ERR_NETWORK') {
      return 'Network error — please check your connection';
    }

    // Timeout
    if (error.code === 'ECONNABORTED') {
      return 'Request timed out — please try again';
    }
  }

  // Standard Error
  if (error instanceof Error) {
    return error.message;
  }

  return fallback;
};

/**
 * Axios responseType: 'blob' turns JSON error responses into Blob objects,
 * producing a generic "Request failed with status code 4xx" message. Decode
 * those blobs when they carry our standard API error shape, keeping a safe
 * fallback for non-JSON bodies.
 */
export const decodeBlobError = async (error: unknown, fallback: string): Promise<string> => {
  if (!isAxiosError(error) || !(error.response?.data instanceof Blob)) {
    return extractErrorMessage(error, fallback);
  }

  try {
    const text = await readBlobText(error.response.data);
    const parsed: unknown = JSON.parse(text);
    if (parsed && typeof parsed === 'object') {
      const body = parsed as ApiErrorResponse;
      if (body.data && Array.isArray(body.data)) {
        const messages = body.data.map((entry) => entry.message).filter(Boolean);
        if (messages.length > 0) return messages.join(', ');
      }
      if (typeof body.message === 'string' && body.message.trim()) {
        return body.message;
      }
    }
  } catch {
    // Non-JSON or unreadable blob: keep the safe fallback.
  }

  return fallback;
};

const readBlobText = (blob: Blob): Promise<string> => {
  if (typeof blob.text === 'function') return blob.text();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(reader.error);
    reader.readAsText(blob);
  });
};

export const isAxiosError = (error: unknown): error is AxiosError => {
  return (
    typeof error === 'object' &&
    error !== null &&
    'isAxiosError' in error &&
    (error as AxiosError).isAxiosError === true
  );
};
