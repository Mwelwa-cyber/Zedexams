const icon = (d) => `<svg class="gl-i" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`
export const ICONS = {
  back: icon('<path d="M15 5l-7 7 7 7"/>'),
  close: icon('<path d="M6 6l12 12M18 6L6 18"/>'),
  go: icon('<path d="M9 5l7 7-7 7"/>'),
  tick: icon('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
  play: icon('<path d="M8 5.5v13l10.5-6.5Z"/>'),
  pause: icon('<path d="M8.5 5.5v13M15.5 5.5v13"/>'),
  again: icon('<path d="M5 12a7 7 0 1 0 2.2-5.1"/><path d="M7.6 3v4.2h4.2"/>'),
  sound: icon('<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5Z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>'),
  quiet: icon('<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5Z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>'),
}
