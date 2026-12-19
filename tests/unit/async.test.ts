// Demo-phase timeouts and cancellation (src/shared/async.ts).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CancelledError, isCancelled, isTimeout, TimeoutError, withTimeout } from '../../src/shared/async';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const never = () => new Promise<never>(() => undefined);

describe('withTimeout', () => {
  it('passes a fast answer through and leaves no timer running', async () => {
    await expect(withTimeout(Promise.resolve(42), 1000, 'fast')).resolves.toBe(42);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('passes a failure through unchanged', async () => {
    const error = new Error('storage broke');
    await expect(withTimeout(Promise.reject(error), 1000, 'broken')).rejects.toBe(error);
  });

  it('gives up after the limit with a TimeoutError', async () => {
    const result = withTimeout(never(), 2000, 'reader view');
    const check = expect(result).rejects.toBeInstanceOf(TimeoutError);
    await vi.advanceTimersByTimeAsync(2000);
    await check;
    await result.catch((error: unknown) => {
      expect(isTimeout(error)).toBe(true);
      expect((error as Error).message).toBe('reader view took longer than 2000 ms');
    });
  });

  it('stops waiting at once when cancelled (Esc, card closed)', async () => {
    const controller = new AbortController();
    const result = withTimeout(never(), 30_000, 'voices', controller.signal);
    controller.abort();
    await expect(result).rejects.toBeInstanceOf(CancelledError);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('an already-cancelled request never starts waiting', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(withTimeout(Promise.resolve(1), 1000, 'late', controller.signal)).rejects.toSatisfy(isCancelled);
  });

  it('an answer after the timeout is ignored', async () => {
    let answer: (value: number) => void = () => undefined;
    const slow = new Promise<number>((resolve) => (answer = resolve));
    const result = withTimeout(slow, 100, 'slow');
    const check = expect(result).rejects.toBeInstanceOf(TimeoutError);
    await vi.advanceTimersByTimeAsync(100);
    answer(7);
    await check;
  });
});
