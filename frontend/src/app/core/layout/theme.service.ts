import { DOCUMENT, DestroyRef, Injectable, inject, signal } from '@angular/core';

export type Theme = 'light' | 'dark';

/** localStorage key, also read by the inline script of index.html before the first paint. */
const STORAGE_KEY = 'theme';

function storedTheme(): Theme | null {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return stored === 'light' || stored === 'dark' ? stored : null;
  } catch {
    return null;
  }
}

/**
 * Light or dark theme (D65): the data-theme attribute of <html>, first set by the inline script of index.html (stored
 * choice, else the system); if the script did not run, the service applies the same rule. Without a stored choice it
 * follows the system; the header button stores one.
 */
@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly root = inject(DOCUMENT).documentElement;
  private readonly current = signal<Theme>(
    this.root.dataset['theme'] === 'dark' ? 'dark' : 'light',
  );
  readonly theme = this.current.asReadonly();
  private chosen = false;

  constructor() {
    const system =
      typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null;
    const stored = storedTheme();
    this.chosen = stored !== null;
    if (!this.root.dataset['theme']) this.apply(stored ?? (system?.matches ? 'dark' : 'light'));
    const follow = (event: MediaQueryListEvent) => {
      if (!this.chosen) this.apply(event.matches ? 'dark' : 'light');
    };
    system?.addEventListener('change', follow);
    inject(DestroyRef).onDestroy(() => system?.removeEventListener('change', follow));
  }

  toggle(): void {
    const next = this.theme() === 'dark' ? 'light' : 'dark';
    this.apply(next);
    this.chosen = true;
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Storage blocked (private window, site data off): the choice lasts until the page closes.
    }
  }

  private apply(theme: Theme): void {
    this.root.dataset['theme'] = theme;
    this.current.set(theme);
  }
}
