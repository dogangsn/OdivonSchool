import type { NoteDetail } from './services/notebook';

/**
 * Mini etkileşimli ders: a Defter Notu turned into small steps
 * (Duolingo/Brilliant style): read a short card, answer a quick check,
 * think about the worked example, then a 3-question quiz from the pool.
 */
export type LessonStep =
  | { kind: 'intro'; title: string; text: string }
  | { kind: 'read'; title: string; text: string; points: string[] }
  | { kind: 'check'; prompt: string; options: string[]; correct: number; why: string }
  | { kind: 'example'; question: string; solution: string }
  | { kind: 'remember'; items: string[] };

type Rng = () => number;

function shuffle<T>(list: T[], rng: Rng): T[] {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** "Hangisi ... anlamına gelir?" from the note's key terms. */
function termCheck(note: NoteDetail, term: { term: string; meaning: string }, rng: Rng): LessonStep | null {
  const others = (note.note?.keyTerms ?? []).filter((t) => t.term !== term.term).map((t) => t.term);
  if (others.length < 2) return null;
  const options = shuffle([term.term, ...shuffle(others, rng).slice(0, 3)], rng);
  return {
    kind: 'check',
    prompt: `“${term.meaning}” Bu tanım hangi kavrama aittir?`,
    options,
    correct: options.indexOf(term.term),
    why: `${term.term}: ${term.meaning}`,
  };
}

export function buildLesson(note: NoteDetail, rng: Rng = Math.random): LessonStep[] {
  const body = note.note;
  if (!body) return [];
  const steps: LessonStep[] = [{ kind: 'intro', title: note.title, text: body.intro }];
  const terms = body.keyTerms ?? [];
  const used = new Set<string>();
  for (const s of body.sections) {
    steps.push({ kind: 'read', title: s.title, text: s.text, points: s.points ?? [] });
    // A key term mentioned in this section, not asked before.
    const lower = `${s.title} ${s.text}`.toLocaleLowerCase('tr');
    const t = terms.find((k) => !used.has(k.term) && lower.includes(k.term.toLocaleLowerCase('tr')));
    if (t) {
      const check = termCheck(note, t, rng);
      if (check) {
        used.add(t.term);
        steps.push(check);
      }
    }
  }
  if (body.example) steps.push({ kind: 'example', question: body.example.question, solution: body.example.solution });
  if (body.remember?.length) steps.push({ kind: 'remember', items: body.remember });
  return steps;
}
