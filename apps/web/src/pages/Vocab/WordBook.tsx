/**
 * "Sổ từ của tôi": saved words filtered by source and status, with remove + confirm. Clicking a
 * word puts it on the review card, due or not. Words the learner added can be edited.
 */
import {
  VOCAB_STATUS_LABELS,
  VOCAB_STATUSES,
  type VocabSource,
  type VocabStatus,
} from '@daily-learning/shared';
import type { VocabItemDto } from '@daily-learning/shared/api';
import { useState } from 'react';
import { useRemoveWord, useVocabList } from '../../api/hooks';
import { PenIcon } from '../../components/Icons';
import { PosTag } from '../../components/PosTag/PosTag';
import { WordDialog, type WordDialogProps } from './WordDialog';
import styles from './VocabPage.module.css';

const SOURCES: { value: VocabSource | 'all'; label: string }[] = [
  { value: 'all', label: 'Tất cả' },
  { value: 'read', label: 'Từ bài đọc' },
  { value: 'listen', label: 'Từ bài nghe' },
];

export interface WordBookProps {
  /** The word on the review card, highlighted in the list. */
  currentId: number | null;
  /** Review this word now. */
  onPick: (wordId: number) => void;
  onRemoved: (wordId: number) => void;
  /** A word was edited; its id changes with the word itself. */
  onEdited: (oldId: number, wordId: number) => void;
  /** A word was added, or its word or example changed: generate its audio. */
  onAudioNeeded: (wordId: number) => void;
  audio: WordDialogProps['audio'];
}

export function WordBook({
  currentId,
  onPick,
  onRemoved,
  onEdited,
  onAudioNeeded,
  audio,
}: WordBookProps) {
  const [source, setSource] = useState<VocabSource | 'all'>('all');
  const [status, setStatus] = useState<VocabStatus | 'all'>('all');
  const [confirmId, setConfirmId] = useState<number | null>(null);
  /** The open dialog: a new word, or the word being edited. */
  const [dialog, setDialog] = useState<'add' | VocabItemDto | null>(null);
  /** Last edited word whose audio is generated again. */
  const [editedId, setEditedId] = useState<number | null>(null);
  const list = useVocabList({ source, status });
  const remove = useRemoveWord();

  return (
    <aside className={styles.book} aria-labelledby="word-book-title">
      <div className={styles.bookHead}>
        <h2 id="word-book-title" className={styles.h2}>
          Sổ từ của tôi
        </h2>
        <button
          type="button"
          className={styles.textButton}
          aria-haspopup="dialog"
          onClick={() => setDialog('add')}
        >
          Thêm từ
        </button>
      </div>
      {dialog && (
        <WordDialog
          item={dialog === 'add' ? null : dialog}
          audio={audio}
          onClose={() => setDialog(null)}
          onSaved={(wordId, audioChanged) => {
            if (dialog !== 'add') {
              onEdited(dialog.wordId, wordId);
              setEditedId(wordId);
            }
            if (audioChanged) onAudioNeeded(wordId);
          }}
        />
      )}
      {!dialog && audio.status === 'error' && audio.wordId === editedId && (
        <p role="alert" className={styles.error}>
          {audio.error?.message}
        </p>
      )}
      <div role="group" aria-label="Lọc theo nguồn" className={styles.chips}>
        {SOURCES.map((s) => (
          <button
            key={s.value}
            type="button"
            className={styles.chip}
            aria-pressed={source === s.value}
            onClick={() => setSource(s.value)}
          >
            {s.label}
          </button>
        ))}
      </div>
      <div role="group" aria-label="Lọc theo trạng thái" className={styles.chips}>
        {VOCAB_STATUSES.map((s) => (
          <button
            key={s}
            type="button"
            className={styles.chip}
            data-status={s}
            aria-pressed={status === s}
            onClick={() => setStatus(status === s ? 'all' : s)}
          >
            {VOCAB_STATUS_LABELS[s]}
          </button>
        ))}
      </div>

      {list.isPending ? (
        <p role="status" className={styles.muted}>
          Đang tải…
        </p>
      ) : list.isError ? (
        <p role="alert" className={styles.error}>
          Không tải được sổ từ: {list.error.message}
        </p>
      ) : list.data.items.length === 0 ? (
        <p className={styles.muted}>
          {source === 'all' && status === 'all'
            ? 'Chưa có từ nào. Bấm "Thêm từ", hoặc "Lưu vào sổ từ để ôn" khi đọc hoặc nghe bài.'
            : 'Không có từ nào khớp bộ lọc.'}
        </p>
      ) : (
        <ul className={styles.rows} aria-label="Danh sách từ đã lưu">
          {list.data.items.map((it) => (
            <li
              key={it.wordId}
              className={styles.row}
              aria-current={currentId === it.wordId ? 'true' : undefined}
            >
              <button
                type="button"
                className={styles.rowText}
                aria-label={`Ôn từ ${it.lemma}: ${it.meaningVi}`}
                onClick={() => onPick(it.wordId)}
              >
                <span>
                  <span className={styles.rowWord} lang="en">
                    {it.lemma}
                  </span>{' '}
                  <PosTag pos={it.pos} />
                </span>
                {it.ipaUs && (
                  <span className={styles.rowIpa} lang="en">
                    {it.ipaUs}
                  </span>
                )}
                <span className={styles.rowMeaning}>{it.meaningVi}</span>
              </button>
              {confirmId === it.wordId ? (
                <div className={styles.confirm} role="group" aria-label={`Xóa ${it.lemma}?`}>
                  <span className={styles.confirmText}>Xóa?</span>
                  <button
                    type="button"
                    className={styles.danger}
                    aria-label={`Xóa ${it.lemma} khỏi sổ từ`}
                    disabled={remove.isPending}
                    onClick={() =>
                      remove.mutate(it.wordId, {
                        onSuccess: () => onRemoved(it.wordId),
                        onSettled: () => setConfirmId(null),
                      })
                    }
                  >
                    Xóa
                  </button>
                  <button
                    type="button"
                    className={styles.ghost}
                    // Keep keyboard users in place: focus the safe choice.
                    autoFocus
                    onClick={() => setConfirmId(null)}
                  >
                    Hủy
                  </button>
                </div>
              ) : (
                <div className={styles.rowEnd}>
                  <span className={styles.badge} data-status={it.status}>
                    {VOCAB_STATUS_LABELS[it.status]}
                  </span>
                  {it.custom && (
                    <button
                      type="button"
                      className={styles.edit}
                      aria-label={`Sửa ${it.lemma}`}
                      aria-haspopup="dialog"
                      onClick={() => setDialog(it)}
                    >
                      <PenIcon size={18} />
                    </button>
                  )}
                  <button
                    type="button"
                    className={styles.remove}
                    aria-label={`Xóa ${it.lemma} khỏi sổ từ`}
                    onClick={() => setConfirmId(it.wordId)}
                  >
                    ×
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {remove.isError && (
        <p role="alert" className={styles.error}>
          Không xóa được: {remove.error.message}
        </p>
      )}
    </aside>
  );
}
