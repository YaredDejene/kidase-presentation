import { describe, it, expect } from 'vitest';
import { RenderService } from '../../src/services/RenderService';
import { COUNTRIES, fillChurchNames, type ChurchProfile } from '../../src';
import type { TemplateDefinition } from '../../src/domain/entities/Template';
import { fakeRepositories } from './fakeRepos';

const text = '@CHURCH_NAME, @ARCHBISHOP_NAME, @PATRIARCH_NAME, @COUNTRY_NAME';
const block = { Lang1: text, Lang2: text, Lang4: text, Lang7: text };
const variable = (name: string) => ({ id: name, presentationId: 'p1', name, value: 'stored', valueLang1: 'stored' });
const service = () => new RenderService(fakeRepositories({
  templates: [{ id: 't1', name: 'Default', maxLangCount: 4, definitionJson: { languages: [] } as unknown as TemplateDefinition, createdAt: '' }],
  presentations: [{ id: 'p1', name: 'Kidase', type: 'Kidase', templateId: 't1', languageMap: { Lang1: "Ge'ez", Lang2: 'Amharic', Lang4: 'English', Lang7: 'Swedish' }, isPrimary: true, isActive: true, createdAt: '' }],
  slides: [{ id: 's1', presentationId: 'p1', slideOrder: 0, blocksJson: [block], titleJson: block, footerJson: { title: block, text: block }, isDisabled: false, isDynamic: false }],
  variables: ['@CHURCH_NAME', '@ARCHBISHOP_NAME', '@PATRIARCH_NAME', '@COUNTRY_NAME'].map(variable),
}));
const args = { presentationId: 'p1', date: '2026-06-25' };
const profile: ChurchProfile = { churchName: 'ቅድስት ማርያም', churchNameEn: 'St Mary', archbishop: 'አባ ኤልያስ', country: 'SE', city: 'Stockholm', prayerCountry: 'et', languages: [] };

describe('fillChurchNames', () => {
  it('gives guests exactly what the server writes without keepNames', async () => {
    for (const country of COUNTRIES) {
      const server = await service().render({ ...args, country });
      const kept = await service().render({ ...args, country, keepNames: true });
      expect(kept.slides[0].block.Lang1).toContain('@CHURCH_NAME');
      expect(fillChurchNames(kept.slides, country)).toEqual(server.slides);
    }
  });

  it('puts in the names of the church, English ones outside the Ethiopic languages', async () => {
    const kept = await service().render({ ...args, country: 'et', keepNames: true });
    const [slide] = fillChurchNames(kept.slides, 'et', profile);
    expect(slide.block).toEqual({
      Lang1: 'ቅድስት ማርያም, አባ ኤልያስ, አባ ማትያስ, ኢትዮጵያ',
      Lang2: 'ቅድስት ማርያም, አባ ኤልያስ, አባ ማትያስ, ኢትዮጵያ',
      Lang4: 'St Mary, አባ ኤልያስ, Abba Matthias, Ethiopia',
      Lang7: 'St Mary, አባ ኤልያስ, Abba Matthias, Etiopien',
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
});
