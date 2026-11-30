import { HttpErrorResponse } from '@angular/common/http';
import {
  Component,
  EnvironmentInjector,
  ErrorHandler,
  Injector,
  createEnvironmentInjector,
  runInInjectionContext,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { text } from '../../../testing/text';
import { SKELETON_DELAY_MS } from './load-error';
import { MarketBlock, RemoteStatus, remote } from './market-block';

@Component({
  imports: [MarketBlock],
  template: `
    <app-market-block
      heading="Patrimônio"
      [status]="status"
      [slow]="slow"
      loadingText="Carregando a evolução do patrimônio…"
      errorHeading="Não conseguimos carregar a evolução"
      errorText="O resto da carteira continua disponível."
      (retry)="retried = retried + 1"
    >
      <span blockActions>Por classe</span>
      <p>Conteúdo</p>
    </app-market-block>
  `,
})
class Host {
  status: RemoteStatus = 'loading';
  slow = false;
  retried = 0;
}

describe('MarketBlock (handoff, "Estados do S1+"; microcopy, section 12)', () => {
  const render = async (status: RemoteStatus, slow = false) => {
    const fixture = TestBed.createComponent(Host);
    Object.assign(fixture.componentInstance, { status, slow });
    await fixture.whenStable();
    return fixture;
  };

  it('keeps the title while loading, with the skeleton and its text only when slow', async () => {
    expect(text((await render('loading')).nativeElement)).toBe('Patrimônio Por classe');
    const slow: HTMLElement = (await render('loading', true)).nativeElement;
    expect(text(slow)).toBe('Patrimônio Por classe Carregando a evolução do patrimônio…');
    expect(slow.querySelector('[aria-busy="true"]')).not.toBeNull();
  });

  it('shows its error inside the card with "Tentar de novo", which emits retry', async () => {
    const fixture = await render('error');
    const alert = fixture.nativeElement.querySelector('[role="alert"]');

    expect(text(alert)).toBe(
      'Não conseguimos carregar a evolução O resto da carteira continua disponível. Tentar de novo',
    );
    alert.querySelector('button').click();
    expect(fixture.componentInstance.retried).toBe(1);
  });

  it('shows the content when ready, the title in a polite live region', async () => {
    const element: HTMLElement = (await render('ready')).nativeElement;
    expect(text(element)).toBe('Patrimônio Por classe Conteúdo');
    expect(element.querySelector('[aria-live="polite"] h2')?.textContent?.trim()).toBe(
      'Patrimônio',
    );
  });
});

describe('remote (one call of a block, its own state)', () => {
  let handleError: ReturnType<typeof vi.fn>;
  const create = <T>(source: () => Subject<T>) =>
    runInInjectionContext(TestBed.inject(Injector), () => remote(source));

  beforeEach(() => {
    handleError = vi.fn();
    TestBed.configureTestingModule({
      providers: [{ provide: ErrorHandler, useValue: { handleError } }],
    });
  });

  it('goes loading → ready with the data, slow only after 300 ms, and drops the previous call', async () => {
    const calls: Subject<string>[] = [];
    const block = create(() => {
      calls.push(new Subject<string>());
      return calls.at(-1)!;
    });

    block.load();
    expect(block.status()).toBe('loading');
    expect(block.slow()).toBe(false);
    await new Promise((resolve) => setTimeout(resolve, SKELETON_DELAY_MS + 20));
    expect(block.slow()).toBe(true);

    block.load();
    expect(calls[0].observed).toBe(false);
    expect(block.slow()).toBe(false);
    calls[1].next('ok');
    expect(block.status()).toBe('ready');
    expect(block.data()).toBe('ok');
  });

  it('drops the call and the skeleton timer when the page goes away', () => {
    const call = new Subject<string>();
    const injector = createEnvironmentInjector([], TestBed.inject(EnvironmentInjector));
    const block = runInInjectionContext(injector, () => remote(() => call));

    block.load();
    expect(call.observed).toBe(true);
    injector.destroy();
    expect(call.observed).toBe(false);
  });

  it('shows a 5xx as an error without reporting it; anything else also goes to the ErrorHandler (U7a)', () => {
    const call = new Subject<string>();
    const block = create(() => call);

    block.load();
    call.error(new HttpErrorResponse({ status: 503 }));
    expect(block.status()).toBe('error');
    expect(handleError).not.toHaveBeenCalled();

    const other = new Subject<string>();
    const broken = create(() => other);
    broken.load();
    other.error(new HttpErrorResponse({ status: 400 }));
    expect(handleError).toHaveBeenCalledTimes(1);
  });
});
