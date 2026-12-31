import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { Dialog } from '../../src/components/shared/Dialog';

it('names the dialog and delegates native cancellation and backdrop clicks to its owner', () => {
  const close = vi.fn();
  render(<Dialog labelledBy="title" onClose={close}>
    <h2 id="title">Example dialog</h2><button>Inside</button>
  </Dialog>);
  const dialog = screen.getByRole('dialog', { name: 'Example dialog' });
  expect(dialog).toHaveAttribute('open');
  fireEvent.click(screen.getByText('Inside'));
  expect(close).not.toHaveBeenCalled();
  fireEvent.click(dialog);
  expect(close).toHaveBeenCalledTimes(1);
  const cancel = new Event('cancel', { cancelable: true });
  fireEvent(dialog, cancel);
  expect(cancel.defaultPrevented).toBe(true);
  expect(close).toHaveBeenCalledTimes(2);
});
