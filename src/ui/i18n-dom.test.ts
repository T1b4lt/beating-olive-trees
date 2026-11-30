import { afterEach, describe, expect, it } from 'vitest';
import { setLanguage } from '../i18n/i18n.ts';
import { applyTranslations, translated } from './i18n-dom.ts';

/** The part of `Element` the helpers use. */
class FakeElement {
  textContent = '';
  readonly attributes = new Map<string, string>();
  readonly children: FakeElement[] = [];
  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }
  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
  }
  querySelectorAll(): FakeElement[] {
    const all: FakeElement[] = [];
    const walk = (node: FakeElement): void => {
      for (const child of node.children) {
        if ([...child.attributes.keys()].some((key) => key.startsWith('data-i18n'))) all.push(child);
        walk(child);
      }
    };
    walk(this);
    return all;
  }
}

const fake = (): FakeElement & Element => new FakeElement() as unknown as FakeElement & Element;

describe('translated elements', () => {
  afterEach(() => setLanguage('en'));

  it('writes the text, title and label at once and again after a language change', () => {
    const root = fake();
    const button = translated(fake(), { text: 'menu.back' });
    const close = translated(fake(), { title: 'shop.closeTitle', 'aria-label': 'shop.closeLabel' });
    root.children.push(button, close);
    expect(button.textContent).toBe('Back');
    expect(close.getAttribute('aria-label')).toBe('Close the shop');

    setLanguage('es');
    applyTranslations(root);
    expect(button.textContent).toBe('Volver');
    expect(close.getAttribute('title')).toBe('Cerrar (E o Esc)');
    expect(close.getAttribute('aria-label')).toBe('Cerrar la tienda');
  });

  it('leaves unmarked elements alone', () => {
    const root = fake();
    const plain = fake();
    plain.textContent = 'W A S D';
    root.children.push(plain);
    setLanguage('es');
    applyTranslations(root);
    expect(plain.textContent).toBe('W A S D');
  });
});
