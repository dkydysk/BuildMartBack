import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { AppDataSource } from '../src/database/data-source';

describe('migrations', () => {
  it('registers every migration file in the data source', () => {
    const dir = path.resolve(__dirname, '../src/database/migrations');
    const declared = readdirSync(dir)
      .filter((file) => file.endsWith('.ts'))
      .map((file) => /export class (\w+)/.exec(readFileSync(path.join(dir, file), 'utf8'))?.[1])
      .sort();
    const registered = (AppDataSource.options.migrations as Array<{ name: string }>).map((m) => m.name).sort();

    expect(registered).toEqual(declared);
  });
});
