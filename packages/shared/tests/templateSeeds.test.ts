import { describe, expect, it } from 'vitest';
import seeds from '../src/data/template-seeds.json';

const def = (name: string) => seeds.find(s => s.name === name)!.definitionJson;

describe('Kidan template seeds', () => {
  it.each([['Kidan', 'Default Template'], ['Kidan Centered', 'Default Centered']])('%s is %s on navy', (kidan, kidase) => {
    expect(def(kidan)).toEqual({ ...def(kidase), background: { ...def(kidase).background, color: '#0B1D3A' } });
  });
});
