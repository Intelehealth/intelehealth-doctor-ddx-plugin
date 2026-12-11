export interface DdxGroupMember {
  diagnosis: string;
  probability_in_family: number;
  why_above_next?: string;
}

export interface DdxToSeparate {
  ask: string;
  favours: string;
  rate: string;
}

export interface DdxGroup {
  rank: number;
  family: string;
  family_probability: number;
  less_likely: boolean;
  diagnoses: DdxGroupMember[];
  why_family: string[];
  to_separate: DdxToSeparate[];
}

const LOG = '[AILLMDDX]';

function toProbability(value: unknown): number | null {
  if (typeof value === 'boolean' || value === null || value === undefined) return null;
  if (typeof value === 'string' && !value.trim()) return null;
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return null;
  return Math.min(1, Math.max(0, n));
}

function toText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function toTextList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map(toText).filter(s => s.length > 0);
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function normalizeMember(raw: unknown): DdxGroupMember | null {
  if (!isObject(raw)) return null;
  const diagnosis = toText(raw['diagnosis']);
  if (!diagnosis) return null;
  const probability = toProbability(raw['probability_in_family']);
  const member: DdxGroupMember = { diagnosis, probability_in_family: probability === null ? 0 : probability };
  const why = toText(raw['why_above_next']);
  if (why) member.why_above_next = why;
  return member;
}

function normalizeSeparate(raw: unknown): DdxToSeparate | null {
  if (!isObject(raw)) return null;
  const ask = toText(raw['ask']);
  if (!ask) return null;
  return { ask, favours: toText(raw['favours']), rate: toText(raw['rate']) };
}

export function normalizeDdxGroups(raw: unknown): DdxGroup[] {
  try {
    let value: unknown = raw;
    if (value === null || value === undefined) return [];
    if (typeof value === 'string') {
      if (!value.trim()) return [];
      try {
        value = JSON.parse(value);
      } catch {
        console.warn(`${LOG} differential_groups is malformed JSON, ignoring`);
        return [];
      }
    }
    if (!Array.isArray(value)) {
      console.warn(`${LOG} differential_groups is not an array, ignoring`, { type: typeof value });
      return [];
    }
    const groups: DdxGroup[] = [];
    let droppedGroups = 0;
    let droppedMembers = 0;
    let defaultedProbabilities = 0;
    value.forEach((item: unknown) => {
      if (!isObject(item)) {
        droppedGroups++;
        return;
      }
      const family = toText(item['family']);
      const members: DdxGroupMember[] = [];
      if (Array.isArray(item['diagnoses'])) {
        (item['diagnoses'] as unknown[]).forEach(m => {
          const member = normalizeMember(m);
          if (member) {
            if (toProbability((m as Record<string, unknown>)['probability_in_family']) === null) defaultedProbabilities++;
            members.push(member);
          } else {
            droppedMembers++;
          }
        });
      }
      if (!family || !members.length) {
        droppedGroups++;
        return;
      }
      let familyProbability = toProbability(item['family_probability']);
      if (familyProbability === null) {
        familyProbability = 0;
        defaultedProbabilities++;
      }
      const rank = Number(item['rank']);
      members.sort((a, b) => b.probability_in_family - a.probability_in_family);
      const toSeparate = Array.isArray(item['to_separate'])
        ? (item['to_separate'] as unknown[]).map(normalizeSeparate).filter((s): s is DdxToSeparate => s !== null)
        : [];
      groups.push({
        rank: Number.isFinite(rank) ? rank : 0,
        family,
        family_probability: familyProbability,
        less_likely: item['less_likely'] === true || item['less_likely'] === 'true',
        diagnoses: members,
        why_family: toTextList(item['why_family']),
        to_separate: toSeparate
      });
    });
    groups.sort((a, b) => b.family_probability - a.family_probability);
    if (droppedGroups || droppedMembers || defaultedProbabilities) {
      console.warn(`${LOG} differential_groups normalised with fallbacks`, { droppedGroups, droppedMembers, defaultedProbabilities, kept: groups.length });
    }
    return groups;
  } catch {
    console.warn(`${LOG} differential_groups normalisation failed, ignoring`);
    return [];
  }
}
