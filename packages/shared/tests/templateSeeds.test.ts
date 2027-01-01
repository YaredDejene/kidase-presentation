import { describe, expect, it } from 'vitest';
import seeds from '../src/data/template-seeds.json';

const def = (name: string) => seeds.find(s => s.name === name)!.definitionJson;

describe('Mahlet template seeds', () => {
  it.each([['Mahlet', 'Default Template', '#500D13'], ['Mahlet Recited', 'Default Template', '#0D2050'], ['Mahlet Heading', 'Default Centered', '#0F3A1F']])('%s is %s on %s', (mahlet, kidase, color) => {
    expect(def(mahlet)).toEqual({ ...def(kidase), background: { ...def(kidase).background, color } });
  });
});

describe('Kidan template seeds', () => {
  it.each([['Kidan', 'Default Template'], ['Kidan Centered', 'Default Centered']])('%s is %s on navy', (kidan, kidase) => {
    expect(def(kidan)).toEqual({ ...def(kidase), background: { ...def(kidase).background, color: '#0B1D3A' } });
  });
});
