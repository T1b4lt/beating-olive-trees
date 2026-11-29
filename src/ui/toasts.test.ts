import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createToasts, MAX_TOASTS, TOAST_DURATION_MS } from './toasts.ts';

/** A tiny stand-in for the few DOM features the toast stack uses (the tests run in Node, without a DOM). */
class FakeElement {
  className = '';
  textContent = '';
  parent: FakeElement | null = null;
  readonly children: FakeElement[] = [];
  readonly attributes = new Map<string, string>();
  removals = 0;
  readonly classList = {
    add: (name: string): void => {
      if (!this.classList.contains(name)) this.className = `${this.className} ${name}`.trim();
    },
    contains: (name: string): boolean => this.className.split(/\s+/).includes(name),
  };

  readonly ownerDocument: FakeDocument;

  constructor(ownerDocument: FakeDocument) {
    this.ownerDocument = ownerDocument;
  }

  append(...nodes: FakeElement[]): void {
    for (const node of nodes) {
      node.parent = this;
      this.children.push(node);
    }
  }

  remove(): void {
    this.removals++;
    if (!this.parent) return;
    this.parent.children.splice(this.parent.children.indexOf(this), 1);
    this.parent = null;
  }

  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
  }
}

/** The fake document: creates elements and uses the global (fake) timers as its window. */
class FakeDocument {
  readonly defaultView = globalThis as unknown as Window;
  createElement(): FakeElement {
    return new FakeElement(this);
  }
}

/** A toast stack on a fake root. */
function setup() {
  const root = new FakeElement(new FakeDocument());
  const toasts = createToasts(root as unknown as HTMLElement);
  const stack = root.children[0];
  if (!stack) throw new Error('no stack');
  const show = (text: string): FakeElement => {
    toasts.show({ text, tone: 'info' });
    const toast = stack.children.at(-1);
    if (!toast) throw new Error('no toast');
    return toast;
  };
  return { toasts, stack, show };
}

describe('toasts', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('removes a toast after its lifetime', () => {
    const { stack, show } = setup();
    const toast = show('hello');
    vi.advanceTimersByTime(TOAST_DURATION_MS);
    expect(toast.classList.contains('toast--leaving')).toBe(true);
    vi.advanceTimersByTime(300);
    expect(stack.children).toHaveLength(0);
    expect(toast.removals).toBe(1);
  });

  it('removes a toast pushed out early only once', () => {
    const { stack, show, toasts } = setup();
    const first = show('first');
    for (let i = 0; i < MAX_TOASTS; i++) show(`more ${i}`);
    expect(first.classList.contains('toast--leaving')).toBe(true);
    vi.advanceTimersByTime(300);
    expect(first.removals).toBe(1);
    // Its own lifetime ends later: nothing happens to it any more.
    vi.advanceTimersByTime(TOAST_DURATION_MS);
    expect(first.removals).toBe(1);
    expect(stack.children).toHaveLength(0);
    expect(vi.getTimerCount()).toBe(0);
    toasts.dispose();
  });
});
