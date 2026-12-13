import { normalizeArabic } from './arabic-search';
import { clientService } from './clients';

const EXAMINERS_STORAGE_KEY = 'auto-ecole.examiners';

function cleanName(name: string): string {
  return name.replace(/\s+/g, ' ').trim();
}

function deduplicateExaminers(names: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const raw of names) {
    const cleaned = cleanName(raw);
    if (!cleaned) continue;
    const key = normalizeArabic(cleaned);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    result.push(cleaned);
  }

  return result;
}

function saveExaminers(list: string[]): string[] {
  const deduped = deduplicateExaminers(list);
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.setItem(EXAMINERS_STORAGE_KEY, JSON.stringify(deduped));
  }
  return deduped;
}

async function seedFromExistingClients(): Promise<string[]> {
  try {
    const clients = await clientService.list();
    const collected: string[] = [];
    for (const client of clients) {
      const exams = client.attendance?.exams || [];
      for (const exam of exams) {
        if (exam.examiner) {
          collected.push(exam.examiner);
        }
      }
    }
    return saveExaminers(collected);
  } catch {
    return saveExaminers([]);
  }
}

export const examinerService = {
  async list(): Promise<string[]> {
    if (typeof window === 'undefined' || !window.localStorage) {
      return [];
    }

    const raw = window.localStorage.getItem(EXAMINERS_STORAGE_KEY);
    if (raw === null) {
      return seedFromExistingClients();
    }

    try {
      const parsed: unknown = JSON.parse(raw);
      return Array.isArray(parsed)
        ? deduplicateExaminers(parsed.filter((item): item is string => typeof item === 'string'))
        : [];
    } catch {
      return [];
    }
  },

  add(name: string): string[] {
    const cleaned = cleanName(name);
    const current = this.listSync();
    if (!cleaned) return current;

    const key = normalizeArabic(cleaned);
    const exists = current.some((item) => normalizeArabic(item) === key);
    if (exists) return current;

    return saveExaminers([cleaned, ...current]);
  },

  remove(name: string): string[] {
    const key = normalizeArabic(cleanName(name));
    const current = this.listSync();
    return saveExaminers(current.filter((item) => normalizeArabic(item) !== key));
  },

  has(name: string, list?: string[]): boolean {
    const key = normalizeArabic(cleanName(name));
    if (!key) return false;
    const source = list ?? this.listSync();
    return source.some((item) => normalizeArabic(item) === key);
  },

  listSync(): string[] {
    if (typeof window === 'undefined' || !window.localStorage) {
      return [];
    }
    const raw = window.localStorage.getItem(EXAMINERS_STORAGE_KEY);
    if (!raw) return [];
    try {
      const parsed: unknown = JSON.parse(raw);
      return Array.isArray(parsed)
        ? deduplicateExaminers(parsed.filter((item): item is string => typeof item === 'string'))
        : [];
    } catch {
      return [];
    }
  },
};
