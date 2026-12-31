/** Filter chips of the saved words: source and status. */
import {
  VOCAB_STATUS_LABELS,
  VOCAB_STATUSES,
  type VocabSource,
  type VocabStatus,
} from '@daily-learning/shared';
import styles from './VocabPage.module.css';

const SOURCES: { value: VocabSource | 'all'; label: string }[] = [
  { value: 'all', label: 'Tất cả' },
  { value: 'read', label: 'Từ bài đọc' },
  { value: 'listen', label: 'Từ bài nghe' },
];

export interface WordFiltersProps {
  source: VocabSource | 'all';
  status: VocabStatus | 'all';
  onSource: (source: VocabSource | 'all') => void;
  onStatus: (status: VocabStatus | 'all') => void;
}

export function WordFilters({ source, status, onSource, onStatus }: WordFiltersProps) {
  return (
    <>
      <div role="group" aria-label="Lọc theo nguồn" className={styles.chips}>
        {SOURCES.map((s) => (
          <button
            key={s.value}
            type="button"
            className={styles.chip}
            aria-pressed={source === s.value}
            onClick={() => onSource(s.value)}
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
            onClick={() => onStatus(status === s ? 'all' : s)}
          >
            {VOCAB_STATUS_LABELS[s]}
          </button>
        ))}
      </div>
    </>
  );
}
