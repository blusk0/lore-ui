import { buttonVariants } from './hlm-button';

const classesOf = (variant: 'destructive') => buttonVariants({ variant }).split(/\s+/);

describe('buttonVariants', () => {
  it('inks the destructive wash with --destructive-soft-fg, never --destructive', () => {
    const classes = classesOf('destructive');

    // --destructive on its own wash falls to 3.41:1 (dark hover, popover); the soft ink 5.08:1.
    expect(classes).toContain('text-(--destructive-soft-fg)');
    expect(classes).not.toContain('text-destructive');
  });

  it("draws dark's invalid border at 75%, which clears 1.4.11's 3:1", () => {
    expect(
      classesOf('destructive').filter((c) =>
        c.startsWith('dark:data-[matches-spartan-invalid=true]:border-destructive'),
      ),
    ).toEqual(['dark:data-[matches-spartan-invalid=true]:border-destructive/75']);
  });
});
