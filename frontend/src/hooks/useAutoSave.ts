import { useEffect, useRef, useCallback } from 'react';

/**
 * Hook para auto-guardado de cambios pendientes.
 * Detecta cuando hay cambios sin guardar y los persiste antes de salir.
 */
export function useAutoSave<T>({
  data,
  onSave,
  delay = 2000,
}: {
  data: T;
  onSave: (data: T) => Promise<void>;
  delay?: number;
}) {
  const timeoutRef = useRef<NodeJS.Timeout>();
  const previousDataRef = useRef<T>(data);
  const hasChangesRef = useRef(false);

  // Detectar cambios
  useEffect(() => {
    const hasChanged = JSON.stringify(data) !== JSON.stringify(previousDataRef.current);
    if (hasChanged) {
      hasChangesRef.current = true;
      previousDataRef.current = data;

      // Auto-guardar después del delay
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
      }
      timeoutRef.current = setTimeout(async () => {
        try {
          await onSave(data);
          hasChangesRef.current = false;
        } catch (error) {
          console.error('Error en auto-guardado:', error);
        }
      }, delay);
    }

    return () => {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
      }
    };
  }, [data, onSave, delay]);

  // Guardar cambios pendientes antes de salir
  const saveBeforeUnload = useCallback(async () => {
    if (hasChangesRef.current) {
      try {
        await onSave(data);
        hasChangesRef.current = false;
      } catch (error) {
        console.error('Error guardando antes de salir:', error);
      }
    }
  }, [data, onSave]);

  // Advertir al cerrar el navegador si hay cambios
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (hasChangesRef.current) {
        e.preventDefault();
        e.returnValue = '';
      }
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, []);

  return { saveBeforeUnload, hasChanges: hasChangesRef.current };
}
