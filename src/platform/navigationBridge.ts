import { useEffect } from 'react';
import { getCapacitorBridge } from './platformRuntime';

export interface OverlayBackInterceptor {
  id: string;
  priority: number;
  isOpen: () => boolean;
  close: () => void;
}

const interceptors = new Map<string, OverlayBackInterceptor>();

export function registerOverlayBackInterceptor(interceptor: OverlayBackInterceptor): () => void {
  interceptors.set(interceptor.id, interceptor);
  return () => {
    interceptors.delete(interceptor.id);
  };
}

export function dispatchPlatformBack(): boolean {
  const candidates = Array.from(interceptors.values())
    .filter((item) => item.isOpen())
    .sort((a, b) => b.priority - a.priority);

  const topmost = candidates[0];
  if (!topmost) return false;
  topmost.close();
  return true;
}

export function useOverlayBackInterceptor(
  id: string,
  priority: number,
  isOpen: boolean,
  close: () => void
): void {
  useEffect(() => {
    return registerOverlayBackInterceptor({
      id,
      priority,
      isOpen: () => isOpen,
      close,
    });
  }, [id, priority, isOpen, close]);
}

export function useCapacitorHardwareBackListener(): void {
  useEffect(() => {
    const cap = getCapacitorBridge();
    const appPlugin = cap?.Plugins?.App;
    if (!appPlugin?.addListener) return;

    let removed = false;
    let handleRef: { remove: () => Promise<void> | void } | null = null;

    const subscription = appPlugin.addListener('backButton', ({ canGoBack }) => {
      if (dispatchPlatformBack()) {
        return;
      }
      if (canGoBack && typeof window !== 'undefined' && window.history.length > 1) {
        window.history.back();
      }
    });

    if (subscription && typeof (subscription as Promise<unknown>).then === 'function') {
      void (subscription as Promise<{ remove: () => Promise<void> | void }>).then((handle) => {
        if (removed) {
          void handle.remove();
        } else {
          handleRef = handle;
        }
      });
    } else if (subscription && 'remove' in subscription) {
      handleRef = subscription;
    }

    return () => {
      removed = true;
      if (handleRef) {
        void handleRef.remove();
      }
    };
  }, []);
}
