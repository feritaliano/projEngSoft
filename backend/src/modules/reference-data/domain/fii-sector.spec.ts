import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { FII_SECTOR_PARENT, FII_SEGMENTS } from './fii-sector';

const SEED = resolve(
  __dirname,
  '..',
  '..',
  '..',
  '..',
  '..',
  'database',
  'sql',
  'inserts.sql',
);

describe('FII segments (D67)', () => {
  it('names every FII segment of the seed as the writer does, so the seed and the ingestion share the sectors', () => {
    const seed = readFileSync(SEED, 'utf8');
    // The seed lists its segments in the temp view seed_fii_segment, children of the parent found by name.
    const view =
      /CREATE TEMP VIEW seed_fii_segment AS[\s\S]*?\) AS v \(id, name\)/.exec(
        seed,
      )?.[0];
    const children = [
      ...(view ?? '').matchAll(/\('[0-9a-f-]{36}', '([^']+)'\)/g),
    ].map((m) => m[1]);

    expect(seed).toContain(`NULL, '${FII_SECTOR_PARENT}'`);
    expect(children.length).toBeGreaterThan(0);
    expect(FII_SEGMENTS).toEqual(expect.arrayContaining(children));
  });
});
