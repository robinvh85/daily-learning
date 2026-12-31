/**
 * Modal of the word book: add the learner's own word, or edit one. Part of speech and IPA are
 * optional; the meaning may have several lines. After adding, the dialog stays open for the next
 * word and shows the state of the audio generation (`audio`); after editing it closes.
 */
import { PARTS_OF_SPEECH } from '@daily-learning/shared';
import { CUSTOM_WORD_LIMITS, type VocabItemDto } from '@daily-learning/shared/api';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useAddWord, useUpdateWord } from '../../api/hooks';
import { posAbbr, posLabel } from '../../lib/labels';
import styles from './VocabPage.module.css';

export interface WordDialogProps {
  /** The word to edit; null adds a new one. */
  item: VocabItemDto | null;
  /** `audioChanged`: the audio must be generated (again). */
  onSaved: (wordId: number, audioChanged: boolean) => void;
  onClose: () => void;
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

export function WordDialog({ item, onSaved, onClose, audio }: WordDialogProps) {
  const id = useId();
  const [form, setForm] = useState(
    item?.custom ? { ...EMPTY, ...item.custom, word: item.lemma } : EMPTY,
  );
  const add = useAddWord();
  const update = useUpdateWord();
  const save = item ? update : add;
  const dialogRef = useRef<HTMLDialogElement>(null);
  const firstRef = useRef<HTMLInputElement>(null);
  const complete = FIELDS.every((f) => f.optional || form[f.name].trim() !== '');
  const added = add.data;
  const audioStatus = added && audio.wordId === added.wordId ? audio.status : 'idle';

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    firstRef.current?.focus();
  }, []);

  // `mutateAsync`, not the callbacks of `mutate`: those are dropped when the dialog is closed
  // while saving, and the audio would not be generated.
  const submit = async () => {
    if (item) {
      const res = await update.mutateAsync({ wordId: item.wordId, body: form });
      onSaved(res.wordId, res.lemma !== item.lemma || form.example.trim() !== item.custom?.example);
      dialogRef.current?.close();
    } else {
      const res = await add.mutateAsync(form);
      onSaved(res.wordId, true);
      setForm(EMPTY);
      firstRef.current?.focus();
    }
  };
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!complete || save.isPending) return;
    submit().catch(() => undefined); // shown from `save.error`
  };

  const control = (f: (typeof FIELDS)[number]) => {
    const props = {
      id: `${id}-${f.name}`,
      value: form[f.name],
      onChange: (e: { target: { value: string } }) =>
        setForm({ ...form, [f.name]: e.target.value }),
    };
    if (f.name === 'pos') {
      return (
        <select {...props}>
          <option value="">Chọn loại từ</option>
          {PARTS_OF_SPEECH.map((p) => (
            <option key={p} value={p}>
              {posLabel(p)} ({posAbbr(p)})
            </option>
          ))}
        </select>
      );
    }
    const text = {
      ...props,
      lang: f.lang,
      required: !f.optional,
      autoComplete: 'off',
      maxLength: CUSTOM_WORD_LIMITS[f.name],
    };
    return f.name === 'meaningVi' ? (
      <textarea {...text} rows={4} />
    ) : (
      <input {...text} ref={f.name === 'word' ? firstRef : undefined} />
    );
  };

  return (
    <dialog
      ref={dialogRef}
      className={styles.dialog}
      aria-labelledby={`${id}-title`}
      onClose={onClose}
    >
      <div className={styles.bookHead}>
        <h2 id={`${id}-title`} className={styles.h2}>
          {item ? 'Sửa từ' : 'Thêm từ'}
        </h2>
        <button
          type="button"
          className={styles.textButton}
          onClick={() => dialogRef.current?.close()}
        >
          Đóng
        </button>
      </div>
      <form className={styles.wordForm} aria-labelledby={`${id}-title`} onSubmit={onSubmit}>
        {FIELDS.map((f) => (
          <div key={f.name} className={styles.field}>
            <label htmlFor={`${id}-${f.name}`}>{f.label}</label>
            {control(f)}
          </div>
        ))}
        <button type="submit" className={styles.primary} disabled={!complete || save.isPending}>
          {save.isPending ? 'Đang lưu…' : item ? 'Lưu' : 'Lưu vào sổ từ'}
        </button>
        <p role="status" className={styles.muted}>
          {added &&
            (audioStatus === 'pending'
              ? `Đã thêm "${added.lemma}". Đang tạo âm thanh…`
              : audioStatus === 'success'
                ? `Đã thêm "${added.lemma}" kèm âm thanh.`
                : `Đã thêm "${added.lemma}".`)}
        </p>
        {save.isError && (
          <p role="alert" className={styles.error}>
            {item ? 'Không sửa được từ' : 'Không thêm được từ'}: {save.error.message}
          </p>
        )}
        {audioStatus === 'error' && (
          <p role="alert" className={styles.error}>
            {audio.error?.message}
          </p>
        )}
      </form>
    </dialog>
  );
}
