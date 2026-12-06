import { describe, expect, it } from 'vitest';
import { allContent } from '../../ml/content';
import { contentInfo } from './about';

describe('contentInfo', () => {
  it('counts every bundled topic and goes up when a file version goes up', () => {
    const info = contentInfo();
    expect(info.total).toBe(allContent.length);
    expect(info.version).toBeGreaterThanOrEqual(info.total);
    const bumped = allContent.map((c, i) => (i === 0 ? { ...c, version: c.version + 1 } : c));
    expect(contentInfo(bumped).version).toBe(info.version + 1);
  });

  it('reports how many topics an expert reviewed', () => {
    const one = allContent.map((c, i) => (i === 0 ? { ...c, reviewStatus: 'reviewed' as const } : { ...c, reviewStatus: 'draft' as const }));
    expect(contentInfo(one).reviewed).toBe(1);
  });
});
