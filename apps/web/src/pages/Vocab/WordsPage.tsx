/**
 * `/vocab/words`: every saved word, page by page, with search and filters (kept in the URL).
 * Words can be added, edited and removed here; clicking one opens it on the review card.
 */
import { VOCAB_STATUSES, type VocabSource, type VocabStatus } from '@daily-learning/shared';
import { useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useGenerateAudio, useVocabList } from '../../api/hooks';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { WordEditor, type WordDialogTarget } from './WordEditor';
import { WordFilters } from './WordFilters';
import { WordList } from './WordList';
import styles from './VocabPage.module.css';

const PAGE_SIZE = 50;

/** For searching: lower case, without Vietnamese accents. */
function fold(text: string): string {
  return text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd');
}

export function WordsPage() {
  useDocumentTitle('Sổ từ của tôi');
  const navigate = useNavigate();
  const audio = useGenerateAudio();
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState(params.get('q') ?? '');
  const [dialog, setDialog] = useState<WordDialogTarget>(null);
  const countRef = useRef<HTMLParagraphElement>(null);

  const sourceParam = params.get('source');
  const source: VocabSource | 'all' =
    sourceParam === 'read' || sourceParam === 'listen' ? sourceParam : 'all';
  const status: VocabStatus | 'all' =
    VOCAB_STATUSES.find((s) => s === params.get('status')) ?? 'all';
  const list = useVocabList({ source, status });

  const query = fold(search.trim());
  const items = (list.data?.items ?? []).filter(
    (it) => fold(it.lemma).includes(query) || fold(it.meaningVi).includes(query),
  );
  const pages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
  // Removing words can leave the URL past the last page.
  const page = Math.min(pages, Math.max(1, Math.trunc(Number(params.get('page'))) || 1));

  /** Changing a filter goes back to page 1. */
  const setFilter = (key: 'source' | 'status' | 'q', value: string) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete('page');
        if (value === '' || value === 'all') next.delete(key);
        else next.set(key, value);
        return next;
      },
      { replace: true },
    );
  const goTo = (n: number) => {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set('page', String(n));
        return next;
      },
      { replace: true },
    );
    // Back to the top of the list.
    countRef.current?.focus();
  };

  return (
    <>
      <header className={styles.header}>
        <div>
          <nav aria-label="Breadcrumb" className={styles.breadcrumb}>
            <Link to="/">Trang chủ</Link> › <Link to="/vocab">Từ vựng</Link> › Sổ từ
          </nav>
          <h1 className={styles.h1}>Sổ từ của tôi</h1>
        </div>
        <button
          type="button"
          className={styles.textButton}
          aria-haspopup="dialog"
          onClick={() => setDialog('add')}
        >
          Thêm từ
        </button>
      </header>

      <section aria-label="Tất cả từ đã lưu" className={styles.book}>
        <WordEditor
          target={dialog}
          onClose={() => setDialog(null)}
          onAudioNeeded={(wordId) => audio.mutate(wordId)}
          audio={{ wordId: audio.variables, status: audio.status, error: audio.error }}
        />
        <label className={styles.field}>
          Tìm từ
          <input
            type="search"
            autoComplete="off"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setFilter('q', e.target.value.trim());
            }}
          />
        </label>
        <WordFilters
          source={source}
          status={status}
          onSource={(v) => setFilter('source', v)}
          onStatus={(v) => setFilter('status', v)}
        />

        {list.isPending ? (
          <p role="status" className={styles.muted}>
            Đang tải…
          </p>
        ) : list.isError ? (
          <p role="alert" className={styles.error}>
            Không tải được sổ từ: {list.error.message}
          </p>
        ) : (
          <>
            <p ref={countRef} tabIndex={-1} className={styles.muted} aria-live="polite">
              {items.length} từ
            </p>
            {items.length === 0 ? (
              <p className={styles.muted}>
                {source === 'all' && status === 'all' && query === ''
                  ? 'Chưa có từ nào. Bấm "Thêm từ", hoặc "Lưu vào sổ từ để ôn" khi đọc hoặc nghe bài.'
                  : 'Không có từ nào khớp bộ lọc.'}
              </p>
            ) : (
              <WordList
                items={items.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)}
                showMeaning
                onPick={(wordId) => void navigate('/vocab', { state: { wordId } })}
                onEdit={setDialog}
              />
            )}
            {pages > 1 && (
              <nav aria-label="Phân trang" className={styles.pager}>
                <button
                  type="button"
                  className={styles.textButton}
                  disabled={page === 1}
                  onClick={() => goTo(page - 1)}
                >
                  Trang trước
                </button>
                <span className={styles.muted}>
                  Trang {page} / {pages}
                </span>
                <button
                  type="button"
                  className={styles.textButton}
                  disabled={page === pages}
                  onClick={() => goTo(page + 1)}
                >
                  Trang sau
                </button>
              </nav>
            )}
          </>
        )}
      </section>
    </>
  );
}
