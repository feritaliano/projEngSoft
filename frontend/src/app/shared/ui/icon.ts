import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

// Paths of the Figma icons (icon/Mais, icon/Adicionar, icon/Excluir, icon/Editar, icon/Abrir) and of the theme button
// (sun, moon; D65, drawn in the same 18 px stroke), stroked with currentColor to follow the theme. `box` is the side of
// the viewBox when it differs from the size shown; `fill` paints the path instead of stroking it.
interface IconShape {
  size: number;
  path: string;
  box?: number;
  fill?: boolean;
}

const ICONS = {
  plus: { size: 16, path: 'M8 3.33333V8M8 8V12.6667M8 8H3.33333M8 8H12.6667' },
  add: { size: 18, path: 'M9 3.75V14.25M3.75 9H14.25' },
  edit: { size: 18, path: 'M10.125 4.875L13.125 7.875M3 15H6L14.25 6.75L11.25 3.75L3 12V15Z' },
  delete: {
    size: 18,
    path: 'M2.25 4.5H3.75M3.75 4.5H6M3.75 4.5L4.5 15H13.5L14.25 4.5M6 4.5H12M6 4.5V3H12V4.5M12 4.5H14.25M14.25 4.5H15.75M7.5 8.25V12.75M10.5 8.25V12.75',
  },
  open: { size: 18, path: 'M6.75 4.5L11.25 9L6.75 13.5' },
  sun: {
    size: 18,
    path: 'M12.5 9A3.5 3.5 0 1 1 5.5 9A3.5 3.5 0 1 1 12.5 9ZM9 1.5V3M9 15V16.5M1.5 9H3M15 9H16.5M3.7 3.7L4.76 4.76M13.24 13.24L14.3 14.3M3.7 14.3L4.76 13.24M13.24 4.76L14.3 3.7',
  },
  moon: { size: 18, path: 'M15.75 9.59A6.75 6.75 0 1 1 8.41 2.25A5.25 5.25 0 0 0 15.75 9.59Z' },
  // "info_outline" of Material Icons (Google, Apache 2.0): the trigger of "Como foi calculado" (C1).
  info: {
    size: 18,
    box: 24,
    fill: true,
    path: 'M11 7h2v2h-2zm0 4h2v6h-2zm1-9C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8z',
  },
} as const satisfies Record<string, IconShape>;

export type IconName = keyof typeof ICONS;

/** Decorative icon of the design system: the accessible name is always on the button or link around it. */
@Component({
  selector: 'app-icon',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'inline-flex shrink-0', '[attr.name]': 'name()' },
  template: `
    <svg
      aria-hidden="true"
      [attr.width]="icon().size"
      [attr.height]="icon().size"
      [attr.viewBox]="'0 0 ' + box() + ' ' + box()"
      [attr.fill]="icon().fill ? 'currentColor' : 'none'"
      [attr.stroke]="icon().fill ? null : 'currentColor'"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
    >
      <path [attr.d]="icon().path" />
    </svg>
  `,
})
export class Icon {
  readonly name = input.required<IconName>();
  protected readonly icon = computed((): IconShape => ICONS[this.name()]);
  protected readonly box = computed(() => this.icon().box ?? this.icon().size);
}
