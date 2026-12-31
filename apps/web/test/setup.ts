import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';
import { fetchTransport, setApiTransport } from '../src/api/client';

// Component tests stub `fetch('/api/…')` with canned responses instead of the in-browser backend.
setApiTransport(fetchTransport);

// jsdom has <dialog> but not its methods (no focus trap, no Escape).
HTMLDialogElement.prototype.showModal = function () {
  this.open = true;
  this.querySelector<HTMLElement>('input')?.focus();
};
HTMLDialogElement.prototype.close = function () {
  if (!this.open) return;
  this.open = false;
  this.dispatchEvent(new Event('close'));
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
