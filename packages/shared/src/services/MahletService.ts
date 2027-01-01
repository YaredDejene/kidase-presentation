import { toGC } from 'kenat';
import type { Repositories } from '../domain/interfaces/Repositories';
import { serviceOf } from '../domain/entities/Presentation';
import type { RuleDefinition } from '../domain/entities/RuleDefinition';
import { buildContext, ruleEngine, type RuleEntry } from '../engine';

export interface MahletDay {
  /** YYYY-MM-DD */
  date: string;
  presentationId: string;
  name: string;
}

const iso = (g: { year: number; month: number; day: number }) =>
  `${g.year}-${String(g.month).padStart(2, '0')}-${String(g.day).padStart(2, '0')}`;

/** A malformed rule is skipped, so it cannot take the other Mahlets down with it. */
function parseRule(row: RuleDefinition): RuleEntry | undefined {
  try {
    // The engine caches parsed rules by id, so the stored row's own id keeps two rules apart.
    const rule: RuleEntry = { ...JSON.parse(row.ruleJson), id: row.id };
    return ruleEngine.validate(rule).valid ? rule : undefined;
  } catch { return undefined; }
}

/** Finds the days of an Ethiopian year that have a Mahlet, by the selection rule of each one. */
export class MahletService {
  constructor(private readonly repos: Repositories) {}

  /** In date order. When two share a day, a feast that follows a holiday comes before one on a fixed day. */
  async getYear(ethYear: number): Promise<MahletDay[]> {
    const [presentations, enabled] = await Promise.all([this.repos.presentation.getAll(), this.repos.rule.getEnabled()]);
    const mahlets = presentations.filter(p => serviceOf(p.type) === 'mahlet').flatMap(p => enabled
      .filter(r => r.scope === 'presentation' && r.presentationId === p.id)
      .flatMap(r => {
        const rule = parseRule(r);
        return rule ? [{ presentation: p, rule, holiday: r.ruleJson.includes('meta.holidays.') }] : [];
      }));
    if (!mahlets.length) return [];
    mahlets.sort((a, b) => Number(b.holiday) - Number(a.holiday));

    // Gena is always 7 January (until 2100), which is Tahsas 28 in the year after a leap year. The
    // calendar library keeps it on Tahsas 29, and the Kidase rules rely on that, so only the Mahlet corrects it.
    const gena = iso(toGC(ethYear, 4, ethYear % 4 === 0 ? 28 : 29));

    const days: MahletDay[] = [];
    const first = toGC(ethYear, 1, 1);
    const end = iso(toGC(ethYear + 1, 1, 1));
    for (const d = new Date(first.year, first.month - 1, first.day, 12); ; d.setDate(d.getDate() + 1)) {
      const context = buildContext({ overrideDate: new Date(d) });
      const date = context.meta.date as string;
      if (date >= end) return days;
      context.meta.holidays = { ...context.meta.holidays as Record<string, string>, gena };
      for (const { presentation, rule } of mahlets) {
        if (ruleEngine.evaluateRule(rule, context).matched && !days.some(x => x.date === date && x.presentationId === presentation.id)) {
          days.push({ date, presentationId: presentation.id, name: presentation.name });
        }
      }
    }
  }
}
