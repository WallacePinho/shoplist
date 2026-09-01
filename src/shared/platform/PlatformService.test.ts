import { createPlatformService } from './PlatformService';

describe('PlatformService', () => {
  it('opens web links in a protected new tab', async () => {
    const openedWindow = { opener: {} } as WindowProxy;
    const open = vi.fn(() => openedWindow);
    const service = createPlatformService({
      capacitor: { getPlatform: () => 'web', isNativePlatform: () => false },
      nativeBrowser: { open: vi.fn(() => Promise.resolve()) },
      webWindow: { open },
    });

    await service.openExternalUrl('https://example.com/product?q=1');

    expect(open).toHaveBeenCalledWith(
      'https://example.com/product?q=1',
      '_blank',
      'noopener,noreferrer',
    );
    expect(openedWindow.opener).toBeNull();
    expect(service.platform).toBe('web');
  });

  it('uses the Capacitor Browser on Android', async () => {
    const open = vi.fn(() => Promise.resolve());
    const webOpen = vi.fn(() => null);
    const service = createPlatformService({
      capacitor: { getPlatform: () => 'android', isNativePlatform: () => true },
      nativeBrowser: { open },
      webWindow: { open: webOpen },
    });

    await service.openExternalUrl('https://example.com/item');

    expect(open).toHaveBeenCalledWith({ url: 'https://example.com/item' });
    expect(webOpen).not.toHaveBeenCalled();
    expect(service.platform).toBe('android');
  });

  it.each(['javascript:alert(1)', 'ftp://example.com/item'])(
    'rejects unsafe URL %s',
    async (url) => {
      const service = createPlatformService({
        capacitor: { getPlatform: () => 'web', isNativePlatform: () => false },
        nativeBrowser: { open: vi.fn(() => Promise.resolve()) },
        webWindow: { open: vi.fn(() => null) },
      });

      await expect(service.openExternalUrl(url)).rejects.toThrow('HTTP(S)');
    },
  );
});
