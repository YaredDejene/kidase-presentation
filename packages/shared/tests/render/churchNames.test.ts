import { describe, it, expect } from 'vitest';
import { RenderService } from '../../src/services/RenderService';
import { COUNTRIES, fillChurchNames, type ChurchProfile } from '../../src';
import type { TemplateDefinition } from '../../src/domain/entities/Template';
import type { RuleDefinition } from '../../src/domain/entities/RuleDefinition';
import { fakeRepositories } from './fakeRepos';

const text = '@CHURCH_NAME, @ARCHBISHOP_NAME, @PATRIARCH_NAME, @COUNTRY_NAME, @HEAD_NAME';
const block = { Lang1: text, Lang2: text, Lang4: text, Lang7: text };
const variable = (name: string) => ({ id: name, presentationId: 'p1', name, value: 'stored', valueLang1: 'stored' });
const service = (rules: RuleDefinition[] = []) => new RenderService(fakeRepositories({
  templates: [{ id: 't1', name: 'Default', maxLangCount: 4, definitionJson: { languages: [] } as unknown as TemplateDefinition, createdAt: '' }],
  presentations: [{ id: 'p1', name: 'Kidase', type: 'Kidase', templateId: 't1', languageMap: { Lang1: "Ge'ez", Lang2: 'Amharic', Lang4: 'English', Lang7: 'Swedish' }, isPrimary: true, isActive: true, createdAt: '' }],
  slides: [{ id: 's1', presentationId: 'p1', slideOrder: 0, blocksJson: [block], titleJson: block, footerJson: { title: block, text: block }, isDisabled: false, isDynamic: false }],
  variables: ['@CHURCH_NAME', '@ARCHBISHOP_NAME', '@PATRIARCH_NAME', '@COUNTRY_NAME'].map(variable),
  rules,
}));
const args = { presentationId: 'p1', date: '2026-06-25' };
const profile: ChurchProfile = { churchName: 'ቅድስት ማርያም', churchNameEn: 'St Mary', archbishop: 'አባ ኤልያስ', country: 'SE', city: 'Stockholm', prayerCountry: 'et', languages: [] };

describe('fillChurchNames', () => {
  it('gives guests exactly what the server writes without keepNames', async () => {
    for (const country of COUNTRIES) {
      const server = await service().render({ ...args, country });
      const kept = await service().render({ ...args, country, keepNames: true, keepExtras: true });
      expect(kept.slides[0].block.Lang1).toBe(text);
      expect(fillChurchNames(kept.slides, country)).toEqual(server.slides);
      expect(server.slides[0].block.Lang2).toMatch(/, _____$/);
    }
  });

  it('leaves the names readable for display rules', async () => {
    const ruleJson = JSON.stringify({ id: 'r', when: { 'vars.@PATRIARCH_NAME': { $eq: 'አባ ባስልዮስ' } }, then: { visible: false }, otherwise: { visible: true } });
    const rules: RuleDefinition[] = [{ id: 'r', name: 'hide', scope: 'slide', presentationId: 'p1', slideId: 's1', ruleJson, isEnabled: true, createdAt: '' }];
    for (const keepNames of [false, true]) {
      expect((await service(rules).render({ ...args, country: 'er', keepNames })).slides).toHaveLength(0);
      expect((await service(rules).render({ ...args, country: 'et', keepNames })).slides).toHaveLength(1);
    }
  });

  it('puts in the names of the church, English ones outside the Ethiopic languages', async () => {
    const kept = await service().render({ ...args, country: 'et', keepNames: true });
    const [slide] = fillChurchNames(kept.slides, 'et', profile);
    expect(slide.block).toEqual({
      Lang1: 'ቅድስት ማርያም, አባ ኤልያስ, አባ ማትያስ, ኢትዮጵያ, _____',
      Lang2: 'ቅድስት ማርያም, አባ ኤልያስ, አባ ማትያስ, ኢትዮጵያ, _____',
      Lang4: 'St Mary, አባ ኤልያስ, Abba Matthias, Ethiopia, _____',
      Lang7: 'St Mary, አባ ኤልያስ, Abba Matthias, Etiopien, _____',
    });
    expect(slide.title).toEqual(slide.block);
    expect(slide.footer).toEqual({ title: slide.block, text: slide.block });
    const [own] = fillChurchNames(kept.slides, 'et', { ...profile, patriarch: 'አባ ሌላ' });
    expect(own.block.Lang2).toContain('አባ ሌላ');
    expect(own.block.Lang2).not.toContain('ማትያስ');
    expect(own.block.Lang4).toContain('Abba Matthias');
    const [english] = fillChurchNames(kept.slides, 'et', { ...profile, patriarchEn: 'Abba Other' });
    expect(english.block.Lang2).toContain('አባ ማትያስ');
    expect(english.block.Lang7).toContain('Abba Other');
    const [dollar] = fillChurchNames(kept.slides, 'et', { ...profile, churchName: "a$&b$$c$'" });
    expect(dollar.block.Lang2).toContain("a$&b$$c$', ");
  });

  it('fills the priest and country on the server for older viewers', async () => {
    const [slide] = (await service().render({ ...args, country: 'et', keepNames: true })).slides;
    expect(slide.block.Lang4).toBe('@CHURCH_NAME, @ARCHBISHOP_NAME, @PATRIARCH_NAME, Ethiopia, _____');
  });

  it('names the priest and one more country', async () => {
    const kept = await service().render({ ...args, country: 'et', keepNames: true, keepExtras: true });
    const end = (country: 'et' | 'er' | 'both', slot: 'Lang2' | 'Lang4' | 'Lang7', extraCountry = 'SE') =>
      fillChurchNames(kept.slides, country, { ...profile, priest: 'ቀሲስ ዮሐንስ', priestEn: 'Fr John', extraCountry })[0].block[slot];
    expect(end('et', 'Lang2')).toMatch(/, ኢትዮጵያ፣ ስዊድን, ቀሲስ ዮሐንስ$/);
    expect(end('er', 'Lang4')).toMatch(/, Eritrea, Sweden, Fr John$/);
    expect(end('both', 'Lang4')).toMatch(/, Ethiopia, Eritrea, Sweden, Fr John$/);
    expect(end('both', 'Lang7')).toMatch(/, Etiopien, Eritrea, Sverige, Fr John$/);
    expect(end('et', 'Lang2', 'US')).toMatch(/, ኢትዮጵያ፣ አሜሪካ, /);
    expect(end('et', 'Lang4', 'US')).toMatch(/, Ethiopia, America, /);
  });
});
