import type { HapticKind, Platform, SharePayload } from './Platform';
import { storage } from '../util/storage';

export class WebPlatform implements Platform {
  readonly name = 'web' as const;

  async getPlayerId(): Promise<string> {
    let id = storage.get('playerId');
    if (!id) {
      id = (crypto.randomUUID?.() ?? `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`) as string;
      storage.set('playerId', id);
    }
    return id;
  }

  async share(payload: SharePayload): Promise<'shared' | 'copied' | 'failed'> {
    const full = [payload.text, payload.url].filter(Boolean).join('\n');
    if (navigator.share) {
      try {
        await navigator.share(payload);
        return 'shared';
      } catch (e) {
        if ((e as DOMException)?.name === 'AbortError') return 'failed';
      }
    }
    try {
      await navigator.clipboard.writeText(full);
      return 'copied';
    } catch {
      return 'failed';
    }
  }

  haptic(kind: HapticKind): void {
    navigator.vibrate?.(kind === 'error' ? [30, 40, 30] : 10);
  }

  onFocusChange(cb: (focused: boolean) => void): () => void {
    const onVis = () => cb(!document.hidden);
    const onHide = () => cb(false);
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('pagehide', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pagehide', onHide);
    };
  }

  async now(): Promise<number> {
    return Date.now();
  }
}
