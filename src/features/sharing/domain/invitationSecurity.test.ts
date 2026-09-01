import {
  buildInvitationUrl,
  consumeInvitationTokenFromAddress,
  generateInvitationToken,
  hashInvitationToken,
  isInvitationToken,
} from './invitationSecurity';

describe('secure invitation tokens', () => {
  it('generates 256-bit base64url tokens without persistence-sensitive characters', () => {
    const tokens = new Set(Array.from({ length: 32 }, generateInvitationToken));
    expect(tokens.size).toBe(32);
    for (const token of tokens) {
      expect(token).toHaveLength(43);
      expect(isInvitationToken(token)).toBe(true);
      expect(token).not.toMatch(/[+/=]/u);
    }
  });

  it('hashes with SHA-256 and never places the hash in the shared URL', async () => {
    const token = 'A'.repeat(43);
    await expect(hashInvitationToken(token)).resolves.toBe(
      '0f007385b6f9d4b7eeb2748605afe1a984a0a3bfa3f014d09e2a784ce9e5cd1a',
    );
    const url = buildInvitationUrl('https://listas.example/app/path', token);
    expect(url).toBe(`https://listas.example/invite/${token}`);
    expect(url).not.toContain('0f0073');
  });

  it('removes the raw token from browser history immediately after hashing', async () => {
    const token = 'A'.repeat(43);
    const replaceState = vi.fn();
    await expect(
      consumeInvitationTokenFromAddress(
        { pathname: `/invite/${token}`, search: '?source=share' },
        { state: { preserved: true }, replaceState },
      ),
    ).resolves.toEqual({
      tokenHash: '0f007385b6f9d4b7eeb2748605afe1a984a0a3bfa3f014d09e2a784ce9e5cd1a',
    });
    expect(replaceState).toHaveBeenCalledWith({ preserved: true }, '', '/invite?source=share');
  });

  it('rejects malformed tokens and still scrubs them from the address', async () => {
    const replaceState = vi.fn();
    await expect(
      consumeInvitationTokenFromAddress(
        { pathname: '/invite/predictable', search: '' },
        { state: null, replaceState },
      ),
    ).rejects.toMatchObject({ code: 'invalid_token' });
    expect(replaceState).toHaveBeenCalledWith(null, '', '/invite');
  });
});
