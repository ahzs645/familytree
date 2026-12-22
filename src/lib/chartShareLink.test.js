import { describe, expect, it, vi } from 'vitest';
import { buildShareLinkUrl, buildShareTrees, countShareTrees, decodeSharePayload, encodeSharePayload } from './chartShareLink.js';
import { getShareTokenFromHash } from './shareRoute.js';
import { buildAncestorTree, buildDescendantTree } from './treeQuery.js';

vi.mock('./treeQuery.js', () => ({
  buildAncestorTree: vi.fn(async (id) => ({ person: { recordName: id } })),
  buildDescendantTree: vi.fn(async (id) => ({ person: { recordName: id }, unions: [] })),
}));

describe('chart share links', () => {
  it('keeps share tokens in the URL fragment for project-page deployments', () => {
    const url = buildShareLinkUrl('abc123', {
      baseUrl: 'https://projects.example.com',
      basePath: '/familytree/',
    });
    const parsed = new URL(url);

    expect(`${parsed.origin}${parsed.pathname}`).toBe('https://projects.example.com/familytree/');
    expect(parsed.search).toBe('');
    expect(parsed.hash).toBe('#/view/abc123');
  });

  it('keeps the token encoded as one route segment', () => {
    const url = buildShareLinkUrl('abc/with+chars%', {
      baseUrl: 'https://projects.example.com',
      basePath: '/familytree',
    });
    const parsed = new URL(url);

    expect(parsed.hash).toBe('#/view/abc%2Fwith%2Bchars%25');
    expect(getShareTokenFromHash(parsed.hash)).toBe('abc/with+chars%');
  });

  it('does not expose long tokens to the server request URL', () => {
    const token = 'x'.repeat(10000);
    const url = buildShareLinkUrl(token, {
      baseUrl: 'https://projects.example.com',
      basePath: '/familytree/',
    });
    const parsed = new URL(url);

    expect(`${parsed.origin}${parsed.pathname}${parsed.search}`).toBe('https://projects.example.com/familytree/');
    expect(getShareTokenFromHash(parsed.hash)).toBe(token);
  });

  it('decodes lzstring tokens without a global Buffer object', async () => {
    const originalBuffer = globalThis.Buffer;
    const payload = {
      version: 1,
      chart: { name: 'Shared Chart', roots: {} },
      persons: {},
      families: {},
    };

    try {
      globalThis.Buffer = undefined;
      const token = await encodeSharePayload(payload);
      await expect(decodeSharePayload(token)).resolves.toEqual(payload);
    } finally {
      globalThis.Buffer = originalBuffer;
    }
  });
});

describe('what a shared chart carries', () => {
  const depth = { generationsUp: 4, generationsDown: 3 };
  const share = (chart) => {
    vi.clearAllMocks();
    return buildShareTrees({ roots: { primaryPersonId: 'p1' }, ...chart }, depth);
  };

  it('follows only fathers or only mothers when the chart does', async () => {
    const trees = await share({ chartType: 'ancestor', builderConfig: { ancestor: { branch: 'paternal' } } });
    expect(buildAncestorTree).toHaveBeenCalledWith('p1', 4, { branch: 'paternal' });
    expect(trees.ancestorTree).toBeTruthy();
  });

  it('leaves out relatives the chart does not draw', async () => {
    expect((await share({ chartType: 'ancestor' })).descendantTree).toBeNull();
    expect(buildDescendantTree).not.toHaveBeenCalled();
    expect((await share({ chartType: 'descendant' })).ancestorTree).toBeNull();
    expect(await share({ chartType: 'hourglass' })).toMatchObject({ ancestorTree: {}, descendantTree: {} });
    expect((await share({ chartType: 'fan', builderConfig: { fan: { mode: 'descendant' } } })).ancestorTree).toBeNull();
  });

  it('counts the people and families it carries once each', () => {
    const of = (recordName) => ({ recordName });
    expect(countShareTrees({
      ancestorTree: { person: of('child'), father: { person: of('dad') }, mother: { person: of('mum') } },
      descendantTree: { person: of('child'), unions: [{ partner: of('spouse'), children: [{ person: of('kid'), unions: [] }] }] },
    })).toEqual({ persons: 5, families: 2 });
  });
});
