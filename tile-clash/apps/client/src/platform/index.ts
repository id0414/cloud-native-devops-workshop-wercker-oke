import type { Platform } from './Platform';
import { WebPlatform } from './web';

export type { Platform } from './Platform';

/** TODO(4단계): 앱인토스 WebView 감지 시 TossPlatform 반환 */
export function createPlatform(): Platform {
  return new WebPlatform();
}
