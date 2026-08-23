/**
 * Sistema de logging de errores del frontend
 * Captura errores y los envía al backend para consolidarlos en un solo log
 */

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001/api';

export interface FrontendError {
  message: string;
  stack?: string;
  url?: string;
  userAgent?: string;
  componentStack?: string;
  metadata?: Record<string, any>;
}

/**
 * Envía un error del frontend al backend para registrarlo
 */
export async function logError(error: Error | string, metadata?: Record<string, any>) {
  const errorData: FrontendError = {
    message: typeof error === 'string' ? error : error.message,
    stack: typeof error === 'object' && error.stack ? error.stack : undefined,
    url: typeof window !== 'undefined' ? window.location.href : undefined,
    userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : undefined,
    metadata,
  };

  try {
    await fetch(`${API_URL}/logging/frontend-error`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(errorData),
    });
  } catch (err) {
    // Si falla el logging, al menos mostrarlo en consola
    console.error('Failed to send error to backend:', err);
    console.error('Original error:', errorData);
  }
}

/**
 * Interceptor global para errores no capturados
 */
if (typeof window !== 'undefined') {
  // Errores de JavaScript no capturados
  window.addEventListener('error', (event) => {
    logError(event.error || event.message, {
      filename: event.filename,
      lineno: event.lineno,
      colno: event.colno,
    });
  });

  // Promesas rechazadas no manejadas
  window.addEventListener('unhandledrejection', (event) => {
    logError(event.reason, {
      type: 'unhandledRejection',
    });
  });
}

/**
 * Wrapper para fetch que loguea errores de API automáticamente
 */
export async function fetchWithLogging(url: string, options?: RequestInit) {
  try {
    const response = await fetch(url, options);

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({ message: response.statusText }));
      logError(new Error(`API Error: ${response.status} ${response.statusText}`), {
        url,
        status: response.status,
        method: options?.method || 'GET',
        errorData,
      });
    }

    return response;
  } catch (error) {
    logError(error as Error, {
      url,
      method: options?.method || 'GET',
      type: 'networkError',
    });
    throw error;
  }
}
