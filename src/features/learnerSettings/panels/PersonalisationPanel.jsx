// Personalisation panel — global ZedExams theme + the learner-scoped look-and-feel
// prefs (accent, card style, nav, dashboard layout, background). The Settings
// shell reads learnerSettings.personalisation live and applies data-accent /
// data-card-style / data-nav to the root, so committing here previews instantly.

import { useSettingsSave } from '../components/SaveContext'
import { useTheme } from '../../../contexts/ThemeContext'
import { Panel, Section, Toggle, OptionCards, Note } from '../components/ui'
import ReadingThemeSwatches from '../components/ReadingThemeSwatches'
import {
  normalizePersonalisation,
  ACCENT_OPTIONS,
  CARD_STYLE_OPTIONS,
  NAV_STYLE_OPTIONS,
  DASHBOARD_LAYOUT_OPTIONS,
  BACKGROUND_OPTIONS,
} from '../lib/learnerPrefs'

export default function PersonalisationPanel({ section }) {
  const { commit, profile, readProfile } = useSettingsSave()
  const { theme, setTheme, setThemeMode } = useTheme()

  const ps = normalizePersonalisation(profile?.learnerSettings?.personalisation)

  // Merge one personalisation key and persist the whole normalized object.
  const set = (key, value) => {
    const current = normalizePersonalisation(readProfile().learnerSettings?.personalisation)
    commit({ 'learnerSettings.personalisation': { ...current, [key]: value } })
  }

  const isDark = theme === 'midnight'
  // A MODE, not a palette — see the note on LearnerHeader's NightToggle.
  const onDarkMode = (value) => {
    setThemeMode(value ? 'dark' : 'light')
    set('darkMode', value)
  }

  return (
    <Panel section={section}>
      <Note tone="accent">
        Every change previews live and saves automatically — no need to hit save.
      </Note>

      <Section title="Reading theme" hint="Your global ZedExams colour palette. Applies everywhere.">
        {/* Self-previewing swatches — each shows its own text colour on its
            own page background, so the choice is visible before it is made.
            The same component backs the picker in the reader and quiz
            toolbars, so a theme looks the same wherever it is offered. */}
        <ReadingThemeSwatches value={theme} onChange={setTheme} />
        <Toggle
          title="Dark mode"
          hint="Switch to the Midnight palette."
          checked={isDark}
          onChange={onDarkMode}
        />
      </Section>

      <Section title="Accent colour" hint="Recolours buttons and highlights instantly.">
        <OptionCards options={ACCENT_OPTIONS} value={ps.accent} onChange={(v) => set('accent', v)} />
      </Section>

      <Section title="Card style" hint="How cards and panels are shaped across your dashboard.">
        <OptionCards options={CARD_STYLE_OPTIONS} value={ps.cardStyle} onChange={(v) => set('cardStyle', v)} />
      </Section>

      <Section title="Navigation style" hint="Switches the settings nav between a sidebar and top tabs.">
        <OptionCards options={NAV_STYLE_OPTIONS} value={ps.navStyle} onChange={(v) => set('navStyle', v)} />
      </Section>

      <Section title="Dashboard layout" hint="Choose how densely your dashboard packs in content.">
        <OptionCards options={DASHBOARD_LAYOUT_OPTIONS} value={ps.dashboardLayout} onChange={(v) => set('dashboardLayout', v)} />
      </Section>

      <Section title="Background" hint="An optional decorative backdrop behind your pages.">
        <OptionCards options={BACKGROUND_OPTIONS} value={ps.background} onChange={(v) => set('background', v)} />
      </Section>
    </Panel>
  )
}
