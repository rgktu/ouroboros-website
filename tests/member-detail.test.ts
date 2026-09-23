import { beforeEach, expect, it, vi } from 'vitest';
import { renderToString } from 'react-dom/server';
import { createElement } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { RecordDetail } from '../client/src/pages/RecordDetail';
const query = vi.hoisted(() => ({
  data: undefined as unknown,
  loading: false,
  error: '',
  reload: vi.fn(),
}));
vi.mock('../client/src/hooks/useQuery', () => ({ useQuery: () => query }));
vi.mock('../client/src/context/Auth', () => ({
  useAuth: () => ({ can: (name: string) => name !== 'accounts.manage' }),
}));
vi.mock('../client/src/context/Toast', () => ({ useToast: () => vi.fn() }));
const render = () =>
  renderToString(
    createElement(
      MemoryRouter,
      { initialEntries: ['/members/member-id'] },
      createElement(
        Routes,
        null,
        createElement(Route, { path: '/:resource/:id', element: createElement(RecordDetail) }),
      ),
    ),
  );
beforeEach(() => {
  query.data = {
    id: 'member-id',
    name: 'Existing Member',
    rank: 4,
    status: 'AKTIV',
    updatedAt: '2026-09-23T12:00:00Z',
  };
  query.error = '';
  query.loading = false;
});
it('renders member details even though the old leadership-tasks resource no longer exists', () => {
  const html = render();
  expect(html).toContain('Existing Member');
  expect(html).toContain('Allgemeine Informationen');
  expect(html).toContain('4 · Dealer');
});
it('renders failed requests as normal retryable errors', () => {
  query.data = undefined;
  query.error = 'Eintrag nicht gefunden.';
  expect(render()).toContain('role="alert"');
  expect(render()).toContain('Erneut versuchen');
});
