import { TestBed } from '@angular/core/testing';
import { ThemeService } from './theme.service';

describe('ThemeService (D65)', () => {
  const root = document.documentElement;
  let systemChange: ((event: { matches: boolean }) => void) | undefined;
  let systemDark: boolean;

  beforeEach(() => {
    systemChange = undefined;
    systemDark = false;
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: systemDark,
      addEventListener: (_: string, listener: (event: { matches: boolean }) => void) => {
        if (query === '(prefers-color-scheme: dark)') systemChange = listener;
      },
      removeEventListener: vi.fn(),
    }));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    delete root.dataset['theme'];
    localStorage.clear();
  });

  it('starts from the theme the index.html script applied', () => {
    root.dataset['theme'] = 'dark';

    expect(TestBed.inject(ThemeService).theme()).toBe('dark');
  });

  it('with data-theme empty at startup (inline script did not run), applies the system theme', () => {
    systemDark = true;

    expect(TestBed.inject(ThemeService).theme()).toBe('dark');
    expect(root.dataset['theme']).toBe('dark');
  });

  it('without a stored choice, follows a change of the system theme', () => {
    const service = TestBed.inject(ThemeService);

    systemChange?.({ matches: true });
    expect(service.theme()).toBe('dark');
    expect(root.dataset['theme']).toBe('dark');

    systemChange?.({ matches: false });
    expect(service.theme()).toBe('light');
    expect(root.dataset['theme']).toBe('light');
  });

  it('toggle switches the theme, applies data-theme and stores the choice', () => {
    const service = TestBed.inject(ThemeService);

    service.toggle();
    expect(service.theme()).toBe('dark');
    expect(root.dataset['theme']).toBe('dark');
    expect(localStorage.getItem('theme')).toBe('dark');

    service.toggle();
    expect(service.theme()).toBe('light');
    expect(root.dataset['theme']).toBe('light');
    expect(localStorage.getItem('theme')).toBe('light');
  });

  it('with a choice, ignores the system theme, also at startup without data-theme', () => {
    localStorage.setItem('theme', 'light');
    systemDark = true;
    const service = TestBed.inject(ThemeService);
    expect(service.theme()).toBe('light');

    systemChange?.({ matches: true });
    expect(service.theme()).toBe('light');
    expect(root.dataset['theme']).toBe('light');
  });

  it('an invalid stored value counts as no choice: follows the system theme', () => {
    localStorage.setItem('theme', 'blue');
    const service = TestBed.inject(ThemeService);

    systemChange?.({ matches: true });
    expect(service.theme()).toBe('dark');
    expect(root.dataset['theme']).toBe('dark');
  });

  it('a getItem that throws, without any toggle, follows a change of the system theme', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    const service = TestBed.inject(ThemeService);

    systemChange?.({ matches: true });
    expect(service.theme()).toBe('dark');
    expect(root.dataset['theme']).toBe('dark');
  });

  it('a blocked localStorage does not break the toggle, and the choice still stops following the system', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    const service = TestBed.inject(ThemeService);

    service.toggle();
    expect(service.theme()).toBe('dark');
    expect(root.dataset['theme']).toBe('dark');

    systemChange?.({ matches: false });
    expect(service.theme()).toBe('dark');
  });
});
