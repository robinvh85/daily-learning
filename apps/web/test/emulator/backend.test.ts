import { collection, getDocs } from 'firebase/firestore';
import { afterEach, describe, expect, it } from 'vitest';
import { ApiRequestError } from '../../src/api/errors';
import * as g from '../../src/backend/grammarHandlers';
import * as h from '../../src/backend/handlers';
import { localDate } from '../../src/backend/logic/srs';
import type { TtsWebConfig } from '../../src/backend/tts';
import { newLearner, reopen, repoContent, type Learner } from './helpers';

const learners: Learner[] = [];
async function learner(now?: string) {
  const l = await newLearner(now);
  learners.push(l);
  return l;
}
afterEach(async () => {
  await Promise.all(learners.splice(0).map((l) => l.close()));
});

const READING = 'a-new-coffee-shop';
const LISTENING = 'at-the-train-station';
const T0 = '2026-10-24T02:00:00Z'; // 09:00 in Ho Chi Minh City
const DAY1_GRAMMAR = 'present-simple-frequency';

function wordOf(lemma: string) {
  const w = repoContent().catalog.words.find((x) => x.lemma === lemma);
  if (!w) throw new Error(`no word ${lemma}`);
  return w;
}
const lessonOf = (slug: string) => repoContent().catalog.lessons.find((l) => l.slug === slug)!;

async function expectStatus(p: Promise<unknown>, status: number) {
  const err = await p.then(
    () => null,
    (e: unknown) => e,
  );
  expect(err).toBeInstanceOf(ApiRequestError);
  expect((err as ApiRequestError).status).toBe(status);
}

describe('lessons', () => {
  it('lists the library in order with filters and no progress yet', async () => {
    const { ctx } = await learner();
    const all = await h.listLessons(ctx, {});
    expect(all.lessons.length).toBe(repoContent().catalog.lessons.length);
    expect(all.lessons.every((l) => l.progress === null)).toBe(true);
    const reading = await h.listLessons(ctx, { kind: 'reading' });
    expect(reading.lessons.length).toBeGreaterThan(0);
    expect(reading.lessons.every((l) => l.kind === 'reading')).toBe(true);
  });

  it('returns a lesson without answers, with every token word', async () => {
    const { ctx } = await learner();
    const d = await h.getLesson(ctx, READING);
    expect(d.lesson.slug).toBe(READING);
    expect(d.segments.length).toBeGreaterThan(0);
    for (const s of d.segments) for (const t of s.tokens) expect(d.words[t.wordId]).toBeDefined();
    expect(d.questions[0]).not.toHaveProperty('correctIdx');
    await expectStatus(h.getLesson(ctx, 'no-such-lesson'), 404);
  });

  it('checks answers and logs them', async () => {
    const l = await learner();
    const data = repoContent().lessons.find((x) => x.slug === READING)!;
    const q = data.questions[0]!;
    const ok = await h.submitAnswer(l.ctx, READING, { questionId: q.id, value: q.correctIdx });
    expect(ok).toMatchObject({ correct: true, feedback: q.feedbackOk });
    const wrong = (q.correctIdx + 1) % q.options.length;
    expect(await h.submitAnswer(l.ctx, READING, { questionId: q.id, value: wrong })).toMatchObject({
      correct: false,
      expected: null,
    });
    await expectStatus(
      h.submitAnswer(l.ctx, READING, { questionId: q.id, value: q.options.length }),
      400,
    );

    const listening = repoContent().lessons.find((x) => x.slug === LISTENING)!;
    const d = listening.dictation[0]!;
    expect(
      await h.submitAnswer(l.ctx, LISTENING, {
        dictationItemId: d.id,
        value: `  ${d.answer.toUpperCase()}! `,
      }),
    ).toEqual({ correct: true, feedback: null, expected: null });
    expect(
      await h.submitAnswer(l.ctx, LISTENING, { dictationItemId: d.id, value: 'nope' }),
    ).toEqual({ correct: false, feedback: null, expected: d.answer });

    const logged = await getDocs(collection(l.db, 'users', l.uid, 'answers'));
    expect(logged.size).toBe(4);
  });

  it('saves progress: never backwards, completed once, counted once for today', async () => {
    const l = await learner(T0);
    await h.updateProgress(l.ctx, READING, { step: 2 });
    expect((await h.updateProgress(l.ctx, READING, { step: 1 })).progress).toMatchObject({
      status: 'in_progress',
      step: 2,
    });
    const done = await h.updateProgress(l.ctx, READING, { step: 2, status: 'completed', score: 1 });
    expect(done.progress).toMatchObject({ status: 'completed', score: 1 });
    expect(done.progress.completedAt).toBe(new Date(T0).toISOString());
    l.setNow('2026-10-24T03:00:00Z');
    const again = await h.updateProgress(l.ctx, READING, { step: 1, status: 'in_progress' });
    expect(again.progress).toMatchObject({ status: 'completed', step: 2 });
    expect(again.progress.completedAt).toBe(new Date(T0).toISOString());
    expect(l.store.activity.get('2026-10-24')?.lessonsDone).toBe(1);

    const reloaded = await reopen(l);
    expect(reloaded.progress.get(READING)?.status).toBe('completed');
    reloaded.dispose();
    expect(
      (await h.listLessons(l.ctx, {})).lessons.find((x) => x.slug === READING)?.progress,
    ).toMatchObject({ status: 'completed' });
  });
});

describe('grammar', () => {
  const SLUG = 'past-simple-regular';
  const data = () => repoContent().grammar.find((x) => x.slug === SLUG)!;

  it('lists the points and returns one without the answers', async () => {
    const l = await learner();
    const list = await g.listGrammar(l.ctx);
    expect(list.points.map((p) => p.slug)).toContain(SLUG);
    expect(list.points.find((p) => p.slug === SLUG)).toMatchObject({ days: [2], progress: null });
    const detail = await g.getGrammar(l.ctx, SLUG);
    expect(detail.discover.examples[0]?.source).toBe('day');
    for (const e of detail.exercises) {
      expect(e).not.toHaveProperty('answer');
      expect(e).not.toHaveProperty('correctIdx');
      expect(e).not.toHaveProperty('right');
    }
    await expectStatus(g.getGrammar(l.ctx, 'nope'), 404);
  });

  it('checks answers and logs them', async () => {
    const l = await learner();
    const choice = data().exercises.find((e) => e.type === 'choice')!;
    if (choice.type !== 'choice') throw new Error('no choice exercise');
    expect(
      await g.submitGrammarAnswer(l.ctx, SLUG, { exerciseId: choice.id, value: choice.correctIdx }),
    ).toMatchObject({ correct: true, explain: choice.explain });
    await expectStatus(
      g.submitGrammarAnswer(l.ctx, SLUG, { exerciseId: choice.id, value: 99 }),
      400,
    );
    await expectStatus(g.submitGrammarAnswer(l.ctx, SLUG, { exerciseId: 1, value: 0 }), 404);
    const logged = await getDocs(collection(l.db, 'users', l.uid, 'answers'));
    expect(logged.docs.map((d) => d.data())).toEqual([
      expect.objectContaining({ grammar: SLUG, exercise: choice.idx, correct: true }),
    ]);
  });

  it('saves progress: never backwards, completed once, not counted as a lesson', async () => {
    const l = await learner(T0);
    await g.updateGrammarProgress(l.ctx, SLUG, { step: 2 });
    expect((await g.updateGrammarProgress(l.ctx, SLUG, { step: 0 })).progress).toMatchObject({
      status: 'in_progress',
      step: 2,
    });
    const done = await g.updateGrammarProgress(l.ctx, SLUG, {
      step: 2,
      status: 'completed',
      score: 0.5,
    });
    expect(done.progress).toMatchObject({ status: 'completed', score: 0.5 });
    // A new full attempt updates the score; the point stays completed.
    const again = await g.updateGrammarProgress(l.ctx, SLUG, {
      step: 2,
      status: 'completed',
      score: 1,
    });
    expect(again.progress).toMatchObject({ status: 'completed', score: 1 });
    expect(again.progress.completedAt).toBe(new Date(T0).toISOString());
    expect(l.store.activity.get('2026-10-24')?.lessonsDone).toBeUndefined();
    await expectStatus(g.updateGrammarProgress(l.ctx, SLUG, { step: 3 }), 400);

    const reloaded = await reopen(l);
    expect(reloaded.grammarProgress.get(SLUG)?.status).toBe('completed');
    reloaded.dispose();
  });

  it('schedules a completed point for review and reviews it from the exercise score', async () => {
    const l = await learner(T0);
    expect((await g.listGrammarReviews(l.ctx)).items).toEqual([]);
    await g.updateGrammarProgress(l.ctx, SLUG, { step: 2, status: 'completed', score: 1 });
    const card = l.store.grammarCards.get(SLUG)!;
    expect(card.reps).toBe(1);
    expect(card.due.getTime()).toBeGreaterThan(new Date(T0).getTime());
    // Completing again does not reschedule.
    await g.updateGrammarProgress(l.ctx, SLUG, { step: 2, status: 'completed', score: 0 });
    expect(l.store.grammarCards.get(SLUG)?.reps).toBe(1);

    expect((await g.listGrammarReviews(l.ctx)).nextDueAt).toBe(card.due.toISOString());
    l.setNow(new Date(card.due.getTime() + 60_000));
    const due = await g.listGrammarReviews(l.ctx);
    expect(due.items.map((i) => i.point.slug)).toEqual([SLUG]);
    expect(due.items[0]!.exercises).toHaveLength(3);
    expect((await h.today(l.ctx)).grammarReviewsDue).toBe(1);

    const r = await g.submitGrammarReview(l.ctx, SLUG, { correct: 0, total: 3 });
    expect(r).toMatchObject({ slug: SLUG, rating: 1 });
    expect((await g.listGrammarReviews(l.ctx)).items).toEqual([]);
    await expectStatus(g.submitGrammarReview(l.ctx, SLUG, { correct: 4, total: 3 }), 400);
    await expectStatus(
      g.submitGrammarReview(l.ctx, 'past-simple-irregular', { correct: 1, total: 3 }),
      404,
    );
    const logs = await getDocs(collection(l.db, 'users', l.uid, 'reviewLogs'));
    expect(logs.docs.map((d) => d.data().grammar)).toEqual([SLUG, SLUG]);
    // Grammar reviews are not counted as word reviews.
    expect(l.store.activity.get(localDate(l.ctx.now()))?.reviewsDone).toBeUndefined();
  });

  it('sends the grammar marks with the lesson', async () => {
    const l = await learner();
    const lesson = await h.getLesson(l.ctx, READING);
    expect(lesson.dayGrammar).toBe(DAY1_GRAMMAR);
    expect(lesson.grammar.some((m) => m.point === DAY1_GRAMMAR)).toBe(true);
    expect(lesson.grammarPoints[DAY1_GRAMMAR]).toMatchObject({ pattern: expect.any(String) });
  });
});

describe('vocabulary and reviews', () => {
  it('saves a word once, lists it and filters by lesson, source and status', async () => {
    const l = await learner(T0);
    const lesson = lessonOf(READING);
    const data = repoContent().lessons.find((x) => x.slug === READING)!;
    const focus = data.focusWords[0]!;
    const res = await h.saveWord(l.ctx, focus.wordId, {
      senseId: focus.senseId,
      sourceLessonId: lesson.id,
    });
    expect(res).toEqual({ wordId: focus.wordId, senseId: focus.senseId, saved: true });
    // Saving again keeps the first card and sense.
    expect(await h.saveWord(l.ctx, focus.wordId, { senseId: null })).toEqual(res);

    expect((await h.listSavedWordIds(l.ctx, READING)).wordIds).toEqual([focus.wordId]);
    expect((await h.listSavedWordIds(l.ctx, LISTENING)).wordIds).toEqual([]);
    const book = await h.listVocab(l.ctx, { source: 'read', status: 'new' });
    expect(book.items).toHaveLength(1);
    expect(book.items[0]).toMatchObject({
      wordId: focus.wordId,
      status: 'new',
      sourceLesson: { slug: READING, kind: 'reading' },
      savedAt: new Date(T0).toISOString(),
    });
    expect((await h.listVocab(l.ctx, { source: 'listen' })).items).toHaveLength(0);
    expect(await h.vocabStats(l.ctx)).toEqual({ total: 1, new: 1, learning: 0, known: 0, due: 1 });

    await expectStatus(h.saveWord(l.ctx, 1, {}), 404);
    const other = wordOf('run');
    await expectStatus(h.saveWord(l.ctx, other.id, { senseId: focus.senseId ?? 1 }), 400);

    expect(await h.removeWord(l.ctx, focus.wordId)).toMatchObject({ saved: false });
    expect((await h.listSavedWordIds(l.ctx, undefined)).wordIds).toEqual([]);
  });

  it('reviews a due card with FSRS, logs it and counts it for today', async () => {
    const l = await learner(T0);
    const w = wordOf('borrow');
    await h.saveWord(l.ctx, w.id, {});
    const due = await h.dueReviews(l.ctx);
    expect(due.cards.map((c) => c.wordId)).toEqual([w.id]);
    expect(due.counts).toEqual({ due: 1, doneToday: 0 });
    const card = due.cards[0]!;
    expect(card.previews.map((p) => p.rating)).toEqual([1, 2, 3, 4]);
    expect(card.lemma).toBe('borrow');
    expect(card.meaningVi).toBe(w.senses[0]!.meaningVi);

    const r = await h.submitReview(l.ctx, w.id, 3);
    expect(r.card.state).toBeGreaterThan(0);
    expect(new Date(r.card.due).getTime()).toBeGreaterThan(new Date(T0).getTime());
    expect(r.counts).toEqual({ due: 0, doneToday: 1 });
    expect((await h.dueReviews(l.ctx)).nextDueAt).toBe(r.card.due);

    const logs = await getDocs(collection(l.db, 'users', l.uid, 'reviewLogs'));
    expect(logs.docs.map((d) => d.data())).toMatchObject([{ lemma: 'borrow', rating: 3 }]);
    await expectStatus(h.submitReview(l.ctx, wordOf('lunch').id, 3), 404);
  });

  it('postpones a card to the start of tomorrow (Vietnam time) without a review', async () => {
    const l = await learner('2026-10-24T16:30:00Z'); // 23:30 in Vietnam
    const w = wordOf('borrow');
    await h.saveWord(l.ctx, w.id, {});
    const p = await h.postponeReview(l.ctx, w.id);
    expect(p.due).toBe('2026-10-24T17:00:00.000Z'); // 00:00 on Oct 25 in Vietnam
    expect(p.counts).toEqual({ due: 0, doneToday: 0 });
    expect((await h.getReviewCard(l.ctx, w.id)).card.due).toBe(p.due);
  });

  it('picks a lesson sentence with audio as the example when there is one', async () => {
    const l = await learner(T0);
    const ex = Object.entries(repoContent().examples.byWord)[0];
    if (!ex) return; // no lesson audio in this checkout
    const wordId = Number(ex[0]);
    await h.saveWord(l.ctx, wordId, {});
    const { card } = await h.getReviewCard(l.ctx, wordId);
    expect(card.exampleAudio).not.toBeNull();
    expect(ex[1].map((e) => e.textEn)).toContain(card.example);
  });
});

describe('words added by the learner', () => {
  const body = {
    word: '  Serendipity ',
    meaningVi: 'sự tình cờ may mắn',
    example: 'Meeting her was pure serendipity.',
  };
  const config: TtsWebConfig = {
    apiKey: 'k',
    voice: { name: 'en-US-Chirp3-HD-Kore', speakingRate: null },
  };
  function withTts(l: Learner) {
    const texts: string[] = [];
    l.store.ttsConfig = async () => config;
    l.ctx.synthesize = async (text) => {
      texts.push(text);
      return new TextEncoder().encode(text);
    };
    return texts;
  }
  const textAt = async (url: string) => (await fetch(url)).text();

  it('adds a word outside the dictionary, with generated audio that survives a reload', async () => {
    const l = await learner(T0);
    const texts = withTts(l);
    const { wordId, lemma } = await h.addWord(l.ctx, body);
    expect(lemma).toBe('Serendipity');
    const before = (await h.dueReviews(l.ctx)).cards[0]!;
    expect(before).toMatchObject({
      wordId,
      meaningVi: body.meaningVi,
      example: body.example,
      audioUrl: null,
      exampleAudio: null,
      audioMissing: true,
    });

    await h.generateWordAudio(l.ctx, wordId);
    await h.generateWordAudio(l.ctx, wordId); // already there: nothing sent again
    expect(texts).toEqual(['Serendipity', body.example]);

    const store = await reopen(l);
    const { card } = await h.getReviewCard({ ...l.ctx, store }, wordId);
    expect(card.audioMissing).toBe(false);
    expect(await textAt(card.audioUrl!)).toBe('Serendipity');
    expect(await textAt(card.exampleAudio!.url)).toBe(body.example);

    await h.submitReview(l.ctx, wordId, 3);
    expect((await h.listVocab(l.ctx, {})).items[0]).toMatchObject({ wordId, status: 'learning' });

    await expectStatus(h.addWord(l.ctx, { ...body, word: 'serendipity' }), 409);
    await h.removeWord(l.ctx, wordId);
    expect((await h.listVocab(l.ctx, {})).items).toEqual([]);
    expect((await getDocs(collection(l.db, 'users', l.uid, 'wordAudio'))).size).toBe(0);
    store.dispose();
  });

  it('keeps the part of speech and IPA, both optional', async () => {
    const l = await learner(T0);
    await h.addWord(l.ctx, { ...body, pos: 'noun', ipaUs: '[ˌserənˈdɪpəti]' });
    await h.addWord(l.ctx, { ...body, word: 'zyzzyva' });
    await expectStatus(h.addWord(l.ctx, { ...body, word: 'other', pos: 'nope' }), 400);
    const store = await reopen(l);
    const { items } = await h.listVocab({ ...l.ctx, store }, {});
    expect(items.find((i) => i.lemma === 'Serendipity')).toMatchObject({
      pos: 'noun',
      ipaUs: '/ˌserənˈdɪpəti/',
    });
    expect(items.find((i) => i.lemma === 'zyzzyva')).toMatchObject({ pos: '', ipaUs: '' });
    store.dispose();
  });

  it('uses the dictionary entry and pronunciation of a known word', async () => {
    const l = await learner(T0);
    const texts = withTts(l);
    const { wordId, lemma } = await h.addWord(l.ctx, { ...body, word: 'Account' });
    expect({ wordId, lemma }).toEqual({ wordId: wordOf('account').id, lemma: 'account' });
    await h.generateWordAudio(l.ctx, wordId);
    expect(texts).toEqual([body.example]);
    const { card } = await h.getReviewCard(l.ctx, wordId);
    expect(card).toMatchObject({
      audioUrl: wordOf('account').audioUrl,
      ipaUs: wordOf('account').ipaUs,
      meaningVi: body.meaningVi,
      example: body.example,
    });
  });

  it('edits an added word: line breaks, new audio, and history kept through a rename', async () => {
    const l = await learner(T0);
    const texts = withTts(l);
    const { wordId } = await h.addWord(l.ctx, body);
    await h.generateWordAudio(l.ctx, wordId);
    await h.submitReview(l.ctx, wordId, 3);
    const meaningVi = '1. sự tình cờ\n\n2. may mắn';

    // Same word, other case: not a conflict with itself.
    const same = await h.updateWord(l.ctx, wordId, {
      ...body,
      word: 'Serendipity',
      meaningVi: ` ${meaningVi.replace(/\n/g, '\r\n')}\n`,
    });
    expect(same).toEqual({ wordId, lemma: 'Serendipity' });
    expect((await h.getReviewCard(l.ctx, wordId)).card).toMatchObject({
      meaningVi,
      audioMissing: false,
    });

    const renamed = await h.updateWord(l.ctx, wordId, { ...body, word: 'serendipity', meaningVi });
    expect(renamed.lemma).toBe('serendipity');
    expect(renamed.wordId).not.toBe(wordId);
    const store = await reopen(l);
    const { items } = await h.listVocab({ ...l.ctx, store }, {});
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      ...renamed,
      status: 'learning',
      custom: { pos: '', ipaUs: '', meaningVi, example: body.example },
    });
    store.dispose();
    expect((await h.getReviewCard(l.ctx, renamed.wordId)).card.audioMissing).toBe(true);
    await h.generateWordAudio(l.ctx, renamed.wordId);
    expect(texts.slice(2)).toEqual(['serendipity', body.example]);

    // Another word of the book, and a word that was not added by the learner.
    await h.saveWord(l.ctx, wordOf('account').id, {});
    await expectStatus(h.updateWord(l.ctx, renamed.wordId, { ...body, word: 'Account' }), 409);
    await expectStatus(h.updateWord(l.ctx, wordOf('account').id, body), 400);
    await expectStatus(h.updateWord(l.ctx, wordId, body), 404);
  });

  it('keeps the word when audio fails, and rejects missing texts', async () => {
    const l = await learner(T0);
    await expectStatus(h.addWord(l.ctx, { ...body, example: '  ' }), 400);
    const { wordId } = await h.addWord(l.ctx, body);
    l.store.ttsConfig = async () => null;
    await expectStatus(h.generateWordAudio(l.ctx, wordId), 503);
    expect((await h.getReviewCard(l.ctx, wordId)).card.audioMissing).toBe(true);
  });
});

describe('home', () => {
  it('starts on day 1 and keeps the finished day until tomorrow', async () => {
    const l = await learner(T0);
    const t1 = await h.today(l.ctx);
    expect(t1).toMatchObject({ source: 'plan', day: 1, allDone: false });
    expect(t1.steps.map((s) => s.kind)).toEqual(['reading', 'listening', 'grammar', 'reviews']);
    expect(t1.continueUrl).toBe(`/read/${READING}`);
    expect(t1.grammarBacklog).toBe(0);

    await h.updateProgress(l.ctx, READING, { step: 2, status: 'completed' });
    await h.updateProgress(l.ctx, LISTENING, { step: 2, status: 'completed' });
    // The grammar step is still open, but it does not hold the next day back.
    expect(await h.today(l.ctx)).toMatchObject({
      day: 1,
      allDone: false,
      continueUrl: `/grammar/${DAY1_GRAMMAR}`,
    });
    await g.updateGrammarProgress(l.ctx, DAY1_GRAMMAR, { step: 2, status: 'completed', score: 1 });
    expect(await h.today(l.ctx)).toMatchObject({ day: 1, allDone: true, continueUrl: null });
    l.setNow('2026-10-25T02:00:00Z');
    expect((await h.today(l.ctx)).day).toBe(2);
  });

  it('moves on without the grammar step and counts the skipped points', async () => {
    const l = await learner(T0);
    await h.updateProgress(l.ctx, READING, { step: 2, status: 'completed' });
    await h.updateProgress(l.ctx, LISTENING, { step: 2, status: 'completed' });
    l.setNow('2026-10-25T02:00:00Z');
    const t = await h.today(l.ctx);
    expect(t).toMatchObject({ day: 2, grammarBacklog: 1 });
    expect(t.steps.find((s) => s.kind === 'grammar')?.grammar?.slug).toBe('past-simple-regular');
  });

  it('builds the dashboard: streak, path and the week from study time', async () => {
    const l = await learner(T0);
    expect(await h.heartbeat(l.ctx, 45)).toEqual({ added: 45, secondsToday: 45 });
    expect(await h.heartbeat(l.ctx, 500)).toEqual({ added: 60, secondsToday: 105 });
    expect(await h.heartbeat(l.ctx, -3)).toEqual({ added: 0, secondsToday: 105 });
    await h.updateProgress(l.ctx, READING, { step: 2, status: 'completed' });

    const d = await h.dashboard(l.ctx);
    expect(d.displayName).toBe('bạn');
    expect(d.streak).toEqual({ days: 1, activeToday: true });
    expect(d.path.completed).toBe(1);
    expect(d.path.total).toBe(repoContent().catalog.lessons.filter((x) => x.level === 'A2').length);
    expect(d.week.days).toHaveLength(7);
    expect(d.week.days.find((x) => x.date === '2026-10-24')?.minutes).toBe(2);
    expect(d.week.totalMinutes).toBe(2);
  });

  it('creates the profile on first use and keeps an existing one', async () => {
    const l = await learner(T0);
    await l.store.ensureProfile('Viet');
    const r = await reopen(l);
    expect(r.profile.displayName).toBe('Viet');
    await r.ensureProfile('Someone else');
    r.dispose();
    const r2 = await reopen(l);
    expect(r2.profile.displayName).toBe('Viet');
    r2.dispose();
  });
});
