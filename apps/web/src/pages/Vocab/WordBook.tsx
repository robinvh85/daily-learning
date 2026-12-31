/**
 * "Sổ từ của tôi" next to the review card: the newest saved words of the chosen filters, without
 * their meaning. Clicking a word puts it on the review card, due or not. All words are on
 * `/vocab/words`.
 */
import type { VocabSource, VocabStatus } from '@daily-learning/shared';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useVocabList } from '../../api/hooks';
import { WordEditor, type WordDialogTarget, type WordEditorProps } from './WordEditor';
import { WordFilters } from './WordFilters';
import { WordList } from './WordList';
import styles from './VocabPage.module.css';

/** Most words shown for one filter. */
const MAX_WORDS = 50;

export interface WordBookProps extends Pick<
  WordEditorProps,
  'onEdited' | 'onAudioNeeded' | 'audio'
> {
  /** The word on the review card, highlighted in the list. */
  currentId: number | null;
  /** Review this word now. */
  onPick: (wordId: number) => void;
  onRemoved: (wordId: number) => void;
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
  const [dialog, setDialog] = useState<WordDialogTarget>(null);
  const list = useVocabList({ source, status });
  const total = list.data?.items.length ?? 0;

  const params = new URLSearchParams();
  if (source !== 'all') params.set('source', source);
  if (status !== 'all') params.set('status', status);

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
      <WordEditor
        target={dialog}
        onClose={() => setDialog(null)}
        onEdited={onEdited}
        onAudioNeeded={onAudioNeeded}
        audio={audio}
      />
      <WordFilters source={source} status={status} onSource={setSource} onStatus={setStatus} />
      <div className={styles.bookHead}>
        <p className={styles.muted}>
          {list.data && (total > MAX_WORDS ? `${MAX_WORDS} / ${total} từ` : `${total} từ`)}
        </p>
        <Link
          to={{ pathname: '/vocab/words', search: params.toString() }}
          className={styles.allLink}
        >
          Xem tất cả
        </Link>
      </div>

      {list.isPending ? (
        <p role="status" className={styles.muted}>
          Đang tải…
        </p>
      ) : list.isError ? (
        <p role="alert" className={styles.error}>
          Không tải được sổ từ: {list.error.message}
        </p>
      ) : total === 0 ? (
        <p className={styles.muted}>
          {source === 'all' && status === 'all'
            ? 'Chưa có từ nào. Bấm "Thêm từ", hoặc "Lưu vào sổ từ để ôn" khi đọc hoặc nghe bài.'
            : 'Không có từ nào khớp bộ lọc.'}
        </p>
      ) : (
        <WordList
          items={list.data.items.slice(0, MAX_WORDS)}
          currentId={currentId}
          onPick={onPick}
          onEdit={setDialog}
          onRemoved={onRemoved}
        />
      )}
    </aside>
  );
}
