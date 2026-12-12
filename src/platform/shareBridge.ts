import { getCapacitorBridge } from './platformRuntime';
import type { ShareOutcome, SharePayload } from './platform.types';

export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to execCommand fallback
  }

  if (typeof document === 'undefined') return false;

  try {
    const input = document.createElement('textarea');
    input.value = text;
    input.setAttribute('readonly', 'true');
    input.style.position = 'fixed';
    input.style.opacity = '0';
    document.body.appendChild(input);
    input.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(input);
    return ok;
  } catch {
    return false;
  }
}

export async function shareContent(payload: SharePayload): Promise<ShareOutcome> {
  const cap = getCapacitorBridge();
  const nativeShare = cap?.Plugins?.Share?.share;
  if (typeof nativeShare === 'function') {
    try {
      await nativeShare({
        title: payload.title,
        text: payload.text,
        url: payload.url,
        dialogTitle: payload.title,
      });
      return { method: 'capacitor-share', ok: true };
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return { method: 'capacitor-share', ok: false, cancelled: true };
      }
    }
  }

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({
        title: payload.title,
        text: payload.text,
        url: payload.url,
      });
      return { method: 'web-share', ok: true };
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return { method: 'web-share', ok: false, cancelled: true };
      }
    }
  }

  const copied = await copyTextToClipboard(payload.url);
  return {
    method: copied ? 'clipboard' : 'fallback',
    ok: copied,
  };
}
