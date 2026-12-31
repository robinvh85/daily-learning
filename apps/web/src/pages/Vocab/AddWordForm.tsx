/**
 * "Thêm từ" in the word book: the learner's own word, meaning and example, with an
 * optional part of speech and IPA. Once the word is saved,
 * the page generates its audio (`onAdded`); `audio` is the state of that generation.
 */
import { PARTS_OF_SPEECH } from '@daily-learning/shared';
import { CUSTOM_WORD_LIMITS } from '@daily-learning/shared/api';
import { useId, useRef, useState, type FormEvent } from 'react';
import { useAddWord } from '../../api/hooks';
import { posAbbr, posLabel } from '../../lib/labels';
import styles from './VocabPage.module.css';

export interface AddWordFormProps {
  onAdded: (wordId: number) => void;
  audio: { wordId: number | undefined; status: string; error: Error | null };
}

const EMPTY = { word: '', pos: '', ipaUs: '', meaningVi: '', example: '' };

type Field = keyof typeof EMPTY;

const FIELDS: { name: Field; label: string; lang?: string; optional?: boolean }[] = [
  { name: 'word', label: 'Từ', lang: 'en' },
  { name: 'pos', label: 'Loại từ (không bắt buộc)', optional: true },
  { name: 'ipaUs', label: 'Phiên âm (không bắt buộc)', lang: 'en', optional: true },
  { name: 'meaningVi', label: 'Nghĩa' },
  { name: 'example', label: 'Câu ví dụ', lang: 'en' },
];

export function AddWordForm({ onAdded, audio }: AddWordFormProps) {
  const id = useId();
  const [form, setForm] = useState(EMPTY);
  const add = useAddWord();
  const firstRef = useRef<HTMLInputElement>(null);
  const complete = FIELDS.every((f) => f.optional || form[f.name].trim() !== '');
  const added = add.data;
  const audioStatus = added && audio.wordId === added.wordId ? audio.status : 'idle';

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!complete || add.isPending) return;
    add.mutate(form, {
      onSuccess: (res) => {
        setForm(EMPTY);
        firstRef.current?.focus();
        onAdded(res.wordId);
      },
    });
  };

  return (
    <form className={styles.addForm} aria-label="Thêm từ" onSubmit={submit}>
      {FIELDS.map((f, i) => (
        <div key={f.name} className={styles.field}>
          <label htmlFor={`${id}-${f.name}`}>{f.label}</label>
          {f.name === 'pos' ? (
            <select
              id={`${id}-pos`}
              value={form.pos}
              onChange={(e) => setForm({ ...form, pos: e.target.value })}
            >
              <option value="">Chọn loại từ</option>
              {PARTS_OF_SPEECH.map((p) => (
                <option key={p} value={p}>
                  {posLabel(p)} ({posAbbr(p)})
                </option>
              ))}
            </select>
          ) : (
            <input
              ref={i === 0 ? firstRef : undefined}
              id={`${id}-${f.name}`}
              lang={f.lang}
              required={!f.optional}
              autoFocus={i === 0}
              autoComplete="off"
              maxLength={CUSTOM_WORD_LIMITS[f.name]}
              value={form[f.name]}
              onChange={(e) => setForm({ ...form, [f.name]: e.target.value })}
            />
          )}
        </div>
      ))}
      <button type="submit" className={styles.primary} disabled={!complete || add.isPending}>
        {add.isPending ? 'Đang lưu…' : 'Lưu vào sổ từ'}
      </button>
      <p role="status" className={styles.muted}>
        {added &&
          (audioStatus === 'pending'
            ? `Đã thêm "${added.lemma}". Đang tạo âm thanh…`
            : audioStatus === 'success'
              ? `Đã thêm "${added.lemma}" kèm âm thanh.`
              : `Đã thêm "${added.lemma}".`)}
      </p>
      {add.isError && (
        <p role="alert" className={styles.error}>
          Không thêm được từ: {add.error.message}
        </p>
      )}
      {audioStatus === 'error' && (
        <p role="alert" className={styles.error}>
          {audio.error?.message}
        </p>
      )}
    </form>
  );
}
