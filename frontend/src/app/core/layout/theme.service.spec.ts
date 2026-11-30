import { TestBed } from '@angular/core/testing';
import { ThemeService } from './theme.service';

describe('ThemeService (D65)', () => {
  const root = document.documentElement;
  let systemChange: ((event: { matches: boolean }) => void) | undefined;

  beforeEach(() => {
    systemChange = undefined;
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: false,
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

  it('with a choice, ignores the system theme', () => {
    localStorage.setItem('theme', 'light');
    const service = TestBed.inject(ThemeService);

    systemChange?.({ matches: true });
    expect(service.theme()).toBe('light');
    expect(root.dataset['theme']).toBeUndefined();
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
