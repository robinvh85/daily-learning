/**
 * Saved words with their status, remove + confirm, and edit for the words the learner added.
 * Shared by the word book (review page) and the page of all words.
 */
import { VOCAB_STATUS_LABELS } from '@daily-learning/shared';
import type { VocabItemDto } from '@daily-learning/shared/api';
import { useState } from 'react';
import { useRemoveWord } from '../../api/hooks';
import { PenIcon } from '../../components/Icons';
import { PosTag } from '../../components/PosTag/PosTag';
import styles from './VocabPage.module.css';

export interface WordListProps {
  items: VocabItemDto[];
  showMeaning?: boolean;
  /** The word on the review card, highlighted in the list. */
  currentId?: number | null;
  /** Review this word now. */
  onPick: (wordId: number) => void;
  onEdit: (item: VocabItemDto) => void;
  onRemoved?: (wordId: number) => void;
}

export function WordList({
  items,
  showMeaning = false,
  currentId = null,
  onPick,
  onEdit,
  onRemoved,
}: WordListProps) {
  const [confirmId, setConfirmId] = useState<number | null>(null);
  const remove = useRemoveWord();

  return (
    <>
      <ul className={styles.rows} aria-label="Danh sách từ đã lưu">
        {items.map((it) => (
          <li
            key={it.wordId}
            className={styles.row}
            aria-current={currentId === it.wordId ? 'true' : undefined}
          >
            <button
              type="button"
              className={styles.rowText}
              aria-label={`Ôn từ ${it.lemma}${showMeaning ? `: ${it.meaningVi}` : ''}`}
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
              {showMeaning && <span className={styles.rowMeaning}>{it.meaningVi}</span>}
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
                      onSuccess: () => onRemoved?.(it.wordId),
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
                    onClick={() => onEdit(it)}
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
      {remove.isError && (
        <p role="alert" className={styles.error}>
          Không xóa được: {remove.error.message}
        </p>
      )}
    </>
  );
}
