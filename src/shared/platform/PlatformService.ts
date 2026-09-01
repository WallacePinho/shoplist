import { Browser } from '@capacitor/browser';
import { Capacitor } from '@capacitor/core';

export interface PlatformService {
  readonly platform: 'web' | 'android' | 'ios';
  openExternalUrl(url: string): Promise<void>;
}

interface CapacitorPort {
  readonly getPlatform: () => string;
  readonly isNativePlatform: () => boolean;
}

interface NativeBrowserPort {
  readonly open: (options: { url: string }) => Promise<void>;
}

interface WebWindowPort {
  readonly open: (url: string, target: string, features: string) => WindowProxy | null;
}

export interface PlatformServiceDependencies {
  readonly capacitor?: CapacitorPort;
  readonly nativeBrowser?: NativeBrowserPort;
  readonly webWindow?: WebWindowPort;
}

function parseExternalUrl(value: string): string {
  const url = new URL(value);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new TypeError('Somente links HTTP(S) podem ser abertos externamente.');
  }
  return url.toString();
}

export function createPlatformService(
  dependencies: PlatformServiceDependencies = {},
): PlatformService {
  const capacitor = dependencies.capacitor ?? Capacitor;
  const nativeBrowser = dependencies.nativeBrowser ?? Browser;
  const webWindow = dependencies.webWindow ?? globalThis.window;
  const platformName = capacitor.getPlatform();
  const platform = platformName === 'android' || platformName === 'ios' ? platformName : 'web';

  return {
    platform,
    async openExternalUrl(value: string): Promise<void> {
      const url = parseExternalUrl(value);
      if (capacitor.isNativePlatform()) {
        await nativeBrowser.open({ url });
        return;
      }

      const openedWindow = webWindow.open(url, '_blank', 'noopener,noreferrer');
      if (openedWindow !== null) openedWindow.opener = null;
    },
  };
}

export const platformService = createPlatformService();
