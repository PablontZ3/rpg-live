'use client';

import React, { Component, ErrorInfo, ReactNode } from 'react';
import { logError } from '@/lib/errorLogger';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error?: Error;
}

/**
 * Error Boundary para capturar errores de React y loguearlos
 */
export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    // Loguear el error al backend
    logError(error, {
      componentStack: errorInfo.componentStack,
      type: 'reactError',
    });
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center p-4 bg-stone-900">
          <div className="panel w-full max-w-md p-8 text-center space-y-4">
            <h1 className="text-2xl text-ember-500">¡Algo salió mal!</h1>
            <p className="text-parchment-700 text-sm">
              Se ha producido un error inesperado. El error ha sido registrado automáticamente.
            </p>
            {this.state.error && (
              <details className="text-left">
                <summary className="text-xs text-parchment-700 cursor-pointer hover:text-parchment-500">
                  Ver detalles técnicos
                </summary>
                <pre className="text-[10px] text-ember-400 mt-2 p-2 bg-stone-800 rounded overflow-auto max-h-40">
                  {this.state.error.message}
                  {'\n'}
                  {this.state.error.stack}
                </pre>
              </details>
            )}
            <button
              onClick={() => window.location.reload()}
              className="btn-primary w-full"
            >
              Recargar página
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
