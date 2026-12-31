import type { VocabItemDto } from '@daily-learning/shared/api';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { WordsPage } from '../src/pages/Vocab/WordsPage';
import { expectNoAxeViolations } from './axe';

const word = (n: number, extra: Partial<VocabItemDto> = {}): VocabItemDto => ({
  wordId: n,
  lemma: `word${n}`,
  ipaUs: '/x/',
  pos: 'noun',
  meaningVi: `nghĩa ${n}`,
  custom: null,
  status: n % 2 ? 'new' : 'learning',
  sourceLesson: null,
  due: '',
  savedAt: '',
  ...extra,
});

/** 101 words: 2 full pages and one word, "station", on page 3. */
const words = [
  ...Array.from({ length: 100 }, (_, i) => word(i + 1)),
  word(101, { lemma: 'station', meaningVi: 'Nhà ga, điểm đỗ' }),
];

function Location() {
  const { pathname, search, state } = useLocation();
  return <output>{`${pathname}${search} ${JSON.stringify(state)}`}</output>;
}

function renderPage(url = '/vocab/words') {
  let items = words;
  const calls: { method: string; url: string }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((u: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      calls.push({ method, url: u });
      const json = (data: unknown) => Promise.resolve(new Response(JSON.stringify(data)));
      if (method === 'DELETE') {
        const wordId = Number(u.split('/').pop());
        items = items.filter((i) => i.wordId !== wordId);
        return json({ wordId, saved: false });
      }
      if (method === 'POST') return json({ wordId: 500, lemma: 'new' });
      const status = new URL(u, 'http://x').searchParams.get('status');
      return json({ items: items.filter((i) => status === 'all' || i.status === status) });
    }),
  );
  const utils = render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MemoryRouter initialEntries={[url]}>
        <Routes>
          <Route path="/vocab/words" element={<WordsPage />} />
          <Route path="*" element={null} />
        </Routes>
        <Location />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { ...utils, calls };
}

const rows = async () =>
  within(await screen.findByRole('list', { name: 'Danh sách từ đã lưu' })).getAllByRole('listitem');

describe('WordsPage', () => {
  it('lists every word with its meaning, 50 per page', async () => {
    const user = userEvent.setup();
    const { container } = renderPage();
    expect(await rows()).toHaveLength(50);
    expect(screen.getByText('101 từ')).toBeInTheDocument();
    expect(screen.getByText('nghĩa 1')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Trang trước' })).toBeDisabled();
    await expectNoAxeViolations(container);

    await user.click(screen.getByRole('button', { name: 'Trang sau' }));
    expect(screen.getByText('word51')).toBeInTheDocument();
    expect(screen.getByText('101 từ')).toHaveFocus();
    await user.click(screen.getByRole('button', { name: 'Trang sau' }));
    expect(await rows()).toHaveLength(1);
    expect(screen.getByText('Trang 3 / 3')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Trang sau' })).toBeDisabled();
  });

  it('searches words and meanings without accents, from page 1', async () => {
    const user = userEvent.setup();
    renderPage('/vocab/words?page=2');
    expect(await screen.findByText('Trang 2 / 3')).toBeInTheDocument();
    const search = screen.getByRole('searchbox', { name: 'Tìm từ' });
    await user.type(search, 'diem do');
    expect(await rows()).toHaveLength(1);
    expect(screen.getByText('station')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('/vocab/words?q=diem+do null');

    await user.type(search, 'zzz');
    expect(screen.getByText('Không có từ nào khớp bộ lọc.')).toBeInTheDocument();
    await user.clear(search);
    expect(screen.getByText('Trang 1 / 3')).toBeInTheDocument();
  });

  it('reads the filters from the URL and changes them', async () => {
    const user = userEvent.setup();
    const { calls } = renderPage('/vocab/words?status=learning&source=read');
    expect(await screen.findByText('50 từ')).toBeInTheDocument();
    expect(calls[0]!.url).toBe('/api/vocab?source=read&status=learning');
    expect(screen.getByRole('button', { name: 'Từ bài đọc' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await user.click(screen.getByRole('button', { name: 'Mới' }));
    expect(await screen.findByText('51 từ')).toBeInTheDocument();
  });

  it('goes back to the last page when its only word is removed', async () => {
    const user = userEvent.setup();
    renderPage('/vocab/words?page=3');
    await user.click(await screen.findByRole('button', { name: 'Xóa station khỏi sổ từ' }));
    await user.click(screen.getByRole('button', { name: 'Xóa station khỏi sổ từ' }));
    expect(await screen.findByText('Trang 2 / 2')).toBeInTheDocument();
    expect(await rows()).toHaveLength(50);
  });

  it('adds a word and generates its audio', async () => {
    const user = userEvent.setup();
    const { calls } = renderPage();
    await user.click(screen.getByRole('button', { name: 'Thêm từ' }));
    const form = screen.getByRole('form', { name: 'Thêm từ' });
    await user.type(within(form).getByLabelText('Từ'), 'new');
    await user.type(within(form).getByLabelText('Nghĩa'), 'mới');
    await user.type(within(form).getByLabelText('Câu ví dụ'), 'A new day.');
    await user.click(within(form).getByRole('button', { name: 'Lưu vào sổ từ' }));
    await waitFor(() =>
      expect(calls.filter((c) => c.method === 'POST').map((c) => c.url)).toEqual([
        '/api/vocab',
        '/api/vocab/500/audio',
      ]),
    );
  });

  it('opens a word on the review card', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Ôn từ word2: nghĩa 2' }));
    expect(screen.getByRole('status')).toHaveTextContent('/vocab {"wordId":2}');
  });
});
