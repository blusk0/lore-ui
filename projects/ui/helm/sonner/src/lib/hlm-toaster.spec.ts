import { Component, provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { toast, toastState } from '@spartan-ng/brain/sonner';
import { axe } from 'vitest-axe';
import { LoreButton } from '@lore/ui/button';
import { expectOnlyTokenColours } from '@lore/ui/testing';
import { HlmToasterImports } from '../index';

/**
 * The shell's shape: one toaster for the whole application, mounted beside the
 * controls a maker is actually using. The button is not decoration — it is what
 * holds focus while a toast arrives, which is half of what this file asserts.
 */
@Component({
  imports: [HlmToasterImports, LoreButton],
  template: `
    <button loreBtn data-testid="save">Save</button>
    <hlm-toaster />
  `,
})
class Host {}

/**
 * The one axe rule brain's toast markup still breaks, and nothing else may be
 * added to this list. See the test at the bottom of the file, which fails if it
 * is ever fixed upstream. (`list` was the second, until 970 C9.)
 */
const BRAIN_MARKUP_RULES = ['aria-allowed-role'];

async function setup() {
  await TestBed.configureTestingModule({
    imports: [Host],
    providers: [provideZonelessChangeDetection()],
  }).compileComponents();

  const fixture = TestBed.createComponent(Host);
  await fixture.whenStable();

  const el = fixture.nativeElement as HTMLElement;

  return {
    fixture,
    el,
    save: el.querySelector<HTMLButtonElement>('[data-testid="save"]')!,
    regions: () => el.querySelectorAll('section[aria-label^="Notifications"]'),
    lists: () => el.querySelectorAll('[data-sonner-toaster]'),
    toasts: () => el.querySelectorAll<HTMLElement>('[data-sonner-toast]'),
    async speak(fire: () => void) {
      fire();
      await fixture.whenStable();
    },
  };
}

describe('HlmToaster', () => {
  afterEach(() => {
    // brain's toast store is module-global, so a toast outlives the fixture that
    // fired it and would otherwise be counted by the next test.
    toastState.reset();
  });

  it('renders one notification region, and only one, for the mounted toaster', async () => {
    const { regions, lists, speak } = await setup();

    // Nothing at rest: brain renders no region until there is something to say,
    // so an idle application has no stray landmark in its accessibility tree.
    expect(regions().length).toBe(0);

    await speak(() => toast('Material saved.'));

    // The one that D6 asks for, and the reason the mount belongs in the shell
    // rather than on a screen: two toasters would announce every message twice.
    expect(regions().length).toBe(1);
    expect(lists().length).toBe(1);
  });

  it('announces a toast without taking focus off the control the maker is using', async () => {
    const { save, toasts, speak } = await setup();

    save.focus();
    expect(document.activeElement).toBe(save);

    await speak(() => toast('Material saved.'));

    // The single most common way a toast is got wrong. Brain never moves focus
    // on its own — `alt+T` moves it *into* the region when a maker asks — so the
    // announcement comes to them and the keyboard stays where they left it.
    expect(toasts().length).toBe(1);
    expect(document.activeElement).toBe(save);
    expect(toasts()[0].contains(document.activeElement)).toBe(false);
  });

  it('carries the live-region markup on the toast itself', async () => {
    const { toasts, speak } = await setup();

    await speak(() => toast('Material saved.'));

    const announced = toasts()[0];
    expect(announced.getAttribute('role')).toBe('status');
    // Atomic: the message is read as one utterance rather than as whichever
    // words changed since the last toast.
    expect(announced.getAttribute('aria-atomic')).toBe('true');
    expect(announced.textContent).toContain('Material saved.');
  });

  it("bridges brain's appearance variables onto the lore token layer", async () => {
    const { lists, speak } = await setup();
    await speak(() => toast('Material saved.'));

    const list = lists()[0] as HTMLElement;
    // Brain ships its own light/dark toast palette as literals inside the
    // package. Every surface it paints is read through a --brn-sonner-* hook, so
    // re-pointing the hooks is what puts the toast on the same tokens as the
    // dialog and the sheet — and is why it follows `.dark` with no second knob.
    expect(list.style.getPropertyValue('--brn-sonner-toast-normal-background')).toBe(
      'var(--popover)',
    );
    expect(list.style.getPropertyValue('--brn-sonner-toast-normal-color')).toBe(
      'var(--popover-foreground)',
    );
    expect(list.style.getPropertyValue('--brn-sonner-toast-normal-border-color')).toBe(
      'var(--border)',
    );
    expect(list.style.getPropertyValue('--brn-sonner-border-radius')).toBe('var(--radius-lg)');
    expect(list.style.getPropertyValue('--brn-sonner-font-family')).toBe('var(--font-sans)');
  });

  it("inks a failure's icon from the destructive token, and paints nothing off-token", async () => {
    const { el, toasts, speak } = await setup();
    await speak(() => toast.error("Couldn't archive this material."));

    // The type is carried by brain's icon *shape* and by the words; the ink is a
    // third, redundant channel rather than the only one. `richColors` is off for
    // exactly that reason — it would paint from brain's palette, not from ours.
    expect(toasts()[0].getAttribute('class')).toContain(
      '[&_[data-icon]]:text-(--destructive-soft-fg)',
    );

    expectOnlyTokenColours(el);
  });

  it('reports no axe violations of its own while a toast is showing', async () => {
    const { el, speak } = await setup();
    await speak(() => toast.error("Couldn't archive this material."));

    const result = await axe(el);
    const violations = result.violations.map(
      (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join('; ')}`,
    );

    // Everything this repository owns is clean. The one exception is brain's own
    // markup and is named, not swept up.
    expect(
      violations.filter((v) => !BRAIN_MARKUP_RULES.some((r) => v.startsWith(`${r}:`))),
    ).toEqual([]);
  });

  it('makes every child of the toast list a list item, however many toasts stack', async () => {
    const { lists, toasts, speak } = await setup();

    await speak(() => toast('Material saved.'));
    await speak(() => toast.error("Couldn't archive this material."));
    await speak(() => toast('Material restored.'));
    expect(toasts().length).toBe(3);

    // axe's `list` rule (WCAG 1.3.1) admits an `li` or an element whose role is
    // `listitem`, and nothing else. Brain 1.3 puts its `brn-sonner-toast` host
    // between the `ol` and the `li`, so the host is what must carry the role; an
    // `ol` whose children are only `li` elements needs brain 1.11.3.
    for (const list of lists()) {
      expect(
        [...list.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim()),
      ).toEqual([]);
      for (const child of list.children) {
        expect(child.tagName === 'LI' || child.getAttribute('role') === 'listitem').toBe(true);
      }
    }

    // The role goes on the host only: the item inside is still the live region.
    for (const announced of toasts()) {
      expect(announced.tagName).toBe('LI');
      expect(announced.parentElement?.getAttribute('role')).toBe('listitem');
      expect(announced.getAttribute('role')).toBe('status');
    }
  });

  it("leaves exactly the one structural finding brain's own markup carries", async () => {
    const { el, speak } = await setup();
    await speak(() => toast.error("Couldn't archive this material."));

    const result = await axe(el);

    // `BrnSonnerToaster` renders `<ol><brn-sonner-toast><li role="status">…`.
    // The `li` carries a role `li` does not allow (`aria-allowed-role`, a
    // best-practice rule rather than a WCAG one). It is inside a package under
    // node_modules, which this repository never patches (030 C3, 130 D2), and
    // re-roling the `li` would move the live region; brain 1.11.3 fixes it.
    //
    // `list` is absent because the toaster names each host a list item (970 C9).
    //
    // This assertion is deliberately an equality and not a subset: when a brain
    // upgrade fixes the finding, this test fails and the allowance above is
    // deleted rather than outliving the defect it excuses.
    expect([...new Set(result.violations.map((v) => v.id))].sort()).toEqual(BRAIN_MARKUP_RULES);
  });
});
