import { useState, useEffect, useCallback, useId } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useTheme, THEMES } from '../../../contexts/ThemeContext';
import { useAuth } from '../../../contexts/AuthContext';
import {
  getSchoolProfile,
  saveSchoolProfile,
  getBrandingFromRecentPapers,
} from '../../../utils/schoolProfileService';
import { isEmptySchoolProfile } from '../../../utils/schoolProfile';
import { deleteMyAccount, pickReauthMethod } from '../../../utils/accountService';
import { canSubmitDeletion, deletionErrorMessage } from '../../../utils/accountReauth';
import { useGooglePopupReady } from '../../../hooks/useGooglePopupReady';
import CharacterAvatar, {
  CHARACTERS,
  INTEREST_GROUPS,
  getCharacter,
} from '../../../shared/components/CharacterAvatar';
import { useToast } from '../../../shared/components/Toast';
import SeoHelmet from '../../../shared/components/SeoHelmet';
import LanguageToggle from '../../../shared/components/LanguageToggle';
import { CAN_CHOOSE_LANGUAGE } from '../../../i18n';
import PasswordResetConfirm from '../../../shared/components/PasswordResetConfirm';
import PlayPlanNotice from '../../../shared/components/PlayPlanNotice';
import { GuardianLinkPanel } from '../../parentPortal';
import { AdminThemePicker } from '../../adminShell';
import { getEnrolledFactors } from '../../../services/adminMfa';
import { requestPushPermission } from '../../../services/notifications/fcm';
import { canOpenPhoneSettings, openPhoneNotificationSettings } from '../../../services/notifications/phoneNotifications';
import usePushStatus from '../../../hooks/usePushStatus';
import { isNativePlatform } from '../../../utils/runtime';
import {
  LEGACY_TAB_PARAM,
  SECTION_PARAM,
  applySettingsTabToParams,
  resolveSettingsTab,
} from '../lib/settingsSection';
import {
  loadAccessibilityPrefs,
  saveAccessibilityPrefs,
} from '../../../utils/accessibility';
import {
  categoriesForAudience,
  normalizeNotificationPrefs,
} from '../../../engines/notification-engine/notificationPrefs';
import { LEARNER_GRADES } from '../../../config/curriculum';
import { NAME_MAX_LENGTH } from '../../../config/nameLimits';

/* ============================================================================
 * ZedExams — Settings module
 * ----------------------------------------------------------------------------
 * Role-aware settings UI for Admin / Teacher / Learner.
 * Every panel is Firestore-wired or localStorage-wired — there is no mock
 * UI in this file. Admin/Teacher tabs are deliberately limited to the
 * surfaces with a real backend; site-wide admin controls and user
 * management live on the /admin/* routes.
 * ========================================================================== */

/* ── Theme tokens ─────────────────────────────────────────────────────────── */
// The workspace theme's own tokens, so this page changes with the four themes
// and is dark in Night. No fixed colour except white on the red button.
const T = {
  primary:       'var(--zt-accent)',
  onPrimary:     'var(--zt-on-accent)',
  primaryText:   'var(--zt-accent-text)',
  primarySoft:   'var(--zt-banner-bg)',
  surface:       'var(--zt-surface)',
  panel:         'var(--zt-card)',
  border:        'var(--zt-line)',
  borderStrong:  'var(--zt-text-muted)',
  muted:         'var(--zt-text-muted)',
  text:          'var(--zt-text)',
  danger:        'var(--danger-fg)',
  dangerFill:    '#dc2626',
  font:          'inherit',
};

/* ── Tabs per role ────────────────────────────────────────────────────────── */
const TABS = {
  // Admin gets the personal-account preferences that map to their own
  // profile. Site-wide admin controls and user management live on /admin/*.
  admin: [
    { id: 'account',       label: 'Your details' },
    { id: 'security',      label: 'Password' },
    { id: 'notifications', label: 'Notifications' },
    { id: 'accessibility', label: 'Reading' },
    { id: 'appearance',    label: 'Colours' },
  ],
  teacher: [
    { id: 'school',        label: 'School Details' },
    { id: 'notifications', label: 'Notifications' },
    { id: 'accessibility', label: 'Accessibility' },
    { id: 'appearance',    label: 'Appearance' },
    { id: 'account',       label: 'Account' },
  ],
  // Theme/appearance is removed for learners — the dashboard already
  // hosts a global ThemeSelector, so duplicating it here just confuses
  // children. We also split profile + security into distinct sections,
  // add a Learning Preferences tab for grade/sounds/language, an
  // Accessibility tab (reduced motion, font size, high-contrast), and
  // a Parent/Guardian tab that shows who is linked (GuardianLinkPanel).
  learner: [
    { id: 'profile',       label: 'Profile' },
    { id: 'security',      label: 'Password & Security' },
    { id: 'notifications', label: 'Notifications' },
    { id: 'learning',      label: 'Learning Preferences' },
    { id: 'accessibility', label: 'Accessibility' },
    { id: 'parent',        label: 'Parent / Guardian' },
    { id: 'account',       label: 'Account' },
  ],
};

/* ── Validation helpers ───────────────────────────────────────────────────── */
const isNonEmpty = (v) => String(v ?? '').trim().length > 0;

/* ── Hooks ────────────────────────────────────────────────────────────────── */
function useIsMobile(bp = 768) {
  const [isMobile, setIsMobile] = useState(
    typeof window !== 'undefined' ? window.innerWidth < bp : false
  );
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const onResize = () => setIsMobile(window.innerWidth < bp);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [bp]);
  return isMobile;
}

/* Inject the hover/focus styles once. */
const STYLE_TAG_ID = 'zx-settings-runtime-style';

function ensureRuntimeAssets() {
  if (typeof document === 'undefined') return;

  if (!document.getElementById(STYLE_TAG_ID)) {
    const tag = document.createElement('style');
    tag.id = STYLE_TAG_ID;
    tag.textContent = `
      .zx-btn        { transition: filter .15s ease, background .15s ease, border-color .15s ease, box-shadow .15s ease; }
      .zx-btn:hover:not(:disabled)  { filter: brightness(.94); }
      .zx-btn:active:not(:disabled) { filter: brightness(.88); }
      .zx-btn:disabled              { opacity: .55; cursor: not-allowed; }
      .zx-input:focus, .zx-select:focus {
        outline: none;
        border-color: ${T.primary};
        box-shadow: 0 0 0 3px ${T.primarySoft};
      }
      .zx-tab:hover     { background: ${T.surface}; }
      .zx-link:hover    { text-decoration: underline; }
      .zx-fade-in       { animation: zxFadeIn .18s ease-out; }
      @keyframes zxFadeIn {
        from { opacity: 0; transform: translateY(-4px); }
        to   { opacity: 1; transform: translateY(0); }
      }

      .zx-grid-2 {
        display: grid;
        grid-template-columns: 1fr 1fr;
        column-gap: 20px;
      }

      @media (max-width: 640px) {
        .zx-grid-2 { grid-template-columns: 1fr; }
      }
    `;
    document.head.appendChild(tag);
  }
}

/* ── Reusable primitives ──────────────────────────────────────────────────── */

function FieldLabel({ children, required, hint, htmlFor }) {
  return (
    <label htmlFor={htmlFor} style={{
      display: 'block', fontSize: 13, fontWeight: 600,
      color: T.text, marginBottom: 6,
    }}>
      {children}
      {required && <span style={{ color: T.danger, marginLeft: 4 }}>*</span>}
      {hint && (
        <span style={{ color: T.muted, fontWeight: 400, marginLeft: 8 }}>
          {hint}
        </span>
      )}
    </label>
  );
}

function FieldError({ children }) {
  if (!children) return null;
  return (
    <div style={{
      color: T.danger, fontSize: 12, marginTop: 6, fontWeight: 500,
    }}>
      {children}
    </div>
  );
}

function TextField({
  label, value, onChange, type = 'text', required, error, hint,
  placeholder, autoComplete, disabled, id, maxLength,
}) {
  const autoId = useId();
  const inputId = id || autoId;
  return (
    <div style={{ marginBottom: 16 }}>
      {label && <FieldLabel htmlFor={inputId} required={required} hint={hint}>{label}</FieldLabel>}
      <input
        id={inputId}
        className="zx-input"
        type={type}
        value={value ?? ''}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        autoComplete={autoComplete}
        disabled={disabled}
        maxLength={maxLength}
        style={{
          width: '100%', boxSizing: 'border-box',
          padding: '10px 12px',
          fontFamily: T.font, fontSize: 16, color: T.text,
          background: disabled ? T.surface : T.panel,
          border: `1px solid ${error ? T.danger : T.border}`,
          borderRadius: 8,
        }}
      />
      <FieldError>{error}</FieldError>
    </div>
  );
}

function SelectField({ label, value, onChange, options, error, hint }) {
  const selectId = useId();
  return (
    <div style={{ marginBottom: 16 }}>
      {label && <FieldLabel htmlFor={selectId} hint={hint}>{label}</FieldLabel>}
      <select
        id={selectId}
        className="zx-select"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        style={{
          width: '100%', boxSizing: 'border-box',
          padding: '10px 12px',
          fontFamily: T.font, fontSize: 14, color: T.text,
          background: T.panel,
          border: `1px solid ${error ? T.danger : T.border}`,
          borderRadius: 8,
          cursor: 'pointer',
        }}
      >
        {options.map((opt) => {
          const v = typeof opt === 'string' ? opt : opt.value;
          const l = typeof opt === 'string' ? opt : opt.label;
          return <option key={v} value={v}>{l}</option>;
        })}
      </select>
      <FieldError>{error}</FieldError>
    </div>
  );
}

function Toggle({ label, description, checked, onChange, disabled }) {
  const toggleId = useId();
  return (
    <div style={{
      display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between',
      padding: '12px 0',
      gap: 16,
    }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div id={`${toggleId}-label`} style={{ fontSize: 14, fontWeight: 600, color: T.text }}>{label}</div>
        {description && (
          <div id={`${toggleId}-desc`} style={{ fontSize: 12, color: T.muted, marginTop: 2 }}>
            {description}
          </div>
        )}
      </div>
      <button
        type="button"
        className="zx-btn"
        role="switch"
        aria-checked={checked}
        aria-labelledby={`${toggleId}-label`}
        aria-describedby={description ? `${toggleId}-desc` : undefined}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        style={{
          flex: '0 0 auto',
          width: 44, height: 24, padding: 0,
          border: 'none', borderRadius: 999,
          background: checked ? T.primary : T.borderStrong,
          position: 'relative', cursor: disabled ? 'not-allowed' : 'pointer',
        }}
      >
        <span style={{
          position: 'absolute', top: 2,
          left: checked ? 22 : 2,
          width: 20, height: 20, borderRadius: '50%',
          background: T.panel,
          boxShadow: '0 1px 3px rgba(0,0,0,.25)',
          transition: 'left .15s ease',
        }} />
      </button>
    </div>
  );
}

function Button({
  children, onClick, variant = 'primary', type = 'button',
  disabled, loading, full, icon, danger, style,
}) {
  const palette = {
    primary: { bg: T.primary,    fg: T.onPrimary, border: T.primary },
    ghost:   { bg: 'transparent', fg: T.text,  border: T.border },
    soft:    { bg: T.surface,    fg: T.text,   border: T.border },
    danger:  { bg: T.dangerFill, fg: '#fff',   border: T.dangerFill },
  };
  const p = danger ? palette.danger : (palette[variant] || palette.primary);
  return (
    <button
      type={type}
      className="zx-btn"
      onClick={onClick}
      disabled={disabled || loading}
      style={{
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
        gap: 8,
        padding: '10px 16px', minHeight: 44,
        fontFamily: T.font, fontSize: 14, fontWeight: 600,
        color: p.fg, background: p.bg,
        border: `1px solid ${p.border}`,
        borderRadius: 8,
        cursor: 'pointer',
        width: full ? '100%' : 'auto',
        ...style,
      }}
    >
      {loading && <Spinner color={p.fg} />}
      {!loading && icon}
      <span>{loading ? 'Saving…' : children}</span>
    </button>
  );
}

function Spinner({ color = T.panel, size = 14 }) {
  return (
    <span
      aria-hidden="true"
      style={{
        display: 'inline-block', width: size, height: size,
        border: `2px solid ${color}`,
        borderTopColor: 'transparent',
        borderRadius: '50%',
        animation: 'zxSpin .7s linear infinite',
      }}
    >
      <style>{`@keyframes zxSpin { to { transform: rotate(360deg); } }`}</style>
    </span>
  );
}

function SectionCard({ title, description, children, footer }) {
  return (
    <section style={{
      background: T.panel,
      border: `1px solid ${T.border}`,
      borderRadius: 12,
      marginBottom: 20,
      overflow: 'hidden',
    }}>
      <header style={{ padding: '18px 20px 6px 20px' }}>
        <h2 style={{
          margin: 0, fontFamily: T.font,
          fontSize: 16, fontWeight: 700, color: T.text,
        }}>
          {title}
        </h2>
        {description && (
          <p style={{
            margin: '4px 0 0 0', fontFamily: T.font,
            fontSize: 13, color: T.muted,
          }}>
            {description}
          </p>
        )}
      </header>
      <div style={{ padding: '12px 20px 20px 20px' }}>{children}</div>
      {footer && (
        <footer style={{
          padding: '12px 20px',
          borderTop: `1px solid ${T.border}`,
          background: T.surface,
          display: 'flex', justifyContent: 'flex-end', gap: 8,
        }}>
          {footer}
        </footer>
      )}
    </section>
  );
}

/* ── Character avatar picker ──────────────────────────────────────────────── */

function CharacterAvatarPicker({ pushToast }) {
  const { userProfile, updateProfileFields } = useAuth();
  const [filter, setFilter] = useState('all');
  const [savingId, setSavingId] = useState(null);
  const selectedId = userProfile?.avatarCharacter || null;
  const selected = getCharacter(selectedId);

  const visible = filter === 'all'
    ? CHARACTERS
    : CHARACTERS.filter((c) => c.group === filter);

  const groups = [{ id: 'all', label: 'All' }, ...INTEREST_GROUPS];

  const handlePick = async (id) => {
    if (id === selectedId || savingId) return;
    setSavingId(id);
    try {
      await updateProfileFields({ avatarCharacter: id });
      pushToast('success', 'Avatar updated.');
    } catch (err) {
      pushToast('error', 'Could not save avatar. Please try again.');
      console.error('avatar save failed', err);
    } finally {
      setSavingId(null);
    }
  };

  return (
    <SectionCard
      title="Character avatar"
      description="Pick a character to show on your profile and in the nav bar."
    >
      {/* Current selection preview */}
      <div
        style={{
          display: 'flex', alignItems: 'center', gap: 14,
          padding: 12, marginBottom: 16,
          background: T.surface, border: `1px solid ${T.border}`, borderRadius: 10,
        }}
      >
        <div style={{
          width: 56, height: 56, borderRadius: '50%',
          overflow: 'hidden', flexShrink: 0,
          background: T.primarySoft,
          border: `2px solid ${T.primary}`,
        }}>
          {selected
            ? <CharacterAvatar characterId={selected.id} className="w-full h-full" />
            : (
              <div style={{
                width: '100%', height: '100%',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                color: T.primary, fontWeight: 700, fontSize: 18,
              }}>
                ?
              </div>
            )}
        </div>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 13, color: T.muted, marginBottom: 2 }}>
            Current avatar
          </div>
          <div style={{ fontSize: 15, fontWeight: 700, color: T.text }}>
            {selected ? selected.name : 'None selected yet'}
          </div>
        </div>
      </div>

      {/* Interest filter chips */}
      <div style={{
        display: 'flex', flexWrap: 'wrap', gap: 6,
        marginBottom: 14,
      }}>
        {groups.map((g) => {
          const active = filter === g.id;
          return (
            <button
              key={g.id}
              type="button"
              onClick={() => setFilter(g.id)}
              style={{
                padding: '6px 12px',
                fontFamily: T.font, fontSize: 13, fontWeight: 600,
                color: active ? T.onPrimary : T.text,
                background: active ? T.primary : T.panel,
                border: `1px solid ${active ? T.primary : T.border}`,
                borderRadius: 999, cursor: 'pointer',
              }}
            >
              {g.label}
            </button>
          );
        })}
      </div>

      {/* Character grid */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(96px, 1fr))',
          gap: 10,
        }}
      >
        {visible.map((c) => {
          const isSelected = c.id === selectedId;
          const isSaving = savingId === c.id;
          return (
            <button
              key={c.id}
              type="button"
              onClick={() => handlePick(c.id)}
              disabled={!!savingId}
              aria-pressed={isSelected}
              aria-label={`Select ${c.name}`}
              style={{
                position: 'relative',
                padding: 0, border: 'none', background: 'transparent',
                cursor: savingId ? 'wait' : 'pointer',
                borderRadius: 10, overflow: 'hidden',
                outline: isSelected ? `3px solid ${T.primary}` : `1px solid ${T.border}`,
                outlineOffset: isSelected ? -3 : -1,
                // Source tile is a square 512×512 cell of a 4×4 sprite.
                aspectRatio: '1 / 1',
                opacity: isSaving ? 0.6 : 1,
                transition: 'transform .12s ease, outline-color .12s ease',
                transform: isSelected ? 'scale(1.02)' : 'scale(1)',
              }}
            >
              <CharacterAvatar
                characterId={c.id}
                variant="tile"
                className="w-full h-full"
              />
              {isSelected && (
                <span
                  aria-hidden="true"
                  style={{
                    position: 'absolute', top: 6, right: 6,
                    width: 22, height: 22, borderRadius: '50%',
                    background: T.primary, color: T.onPrimary,
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: 13, fontWeight: 800,
                    boxShadow: '0 2px 6px rgba(0,0,0,.25)',
                  }}
                >
                  ✓
                </span>
              )}
            </button>
          );
        })}
      </div>
    </SectionCard>
  );
}

/* ── Appearance panel (theme switcher only) ───────────────────────────────── */

function AppearancePanel() {
  const { theme, setTheme } = useTheme();

  return (
    <SectionCard
      title="Appearance"
      description="Pick a theme. Changes apply instantly across the app."
    >
      <FieldLabel hint="Applies instantly across the app">Theme</FieldLabel>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {THEMES.map((t) => {
          const on = theme === t.id;
          return (
            <button
              key={t.id}
              type="button"
              className="zx-btn"
              onClick={() => setTheme(t.id)}
              aria-pressed={on}
              style={{
                display: 'inline-flex', alignItems: 'center', gap: 8,
                padding: '8px 14px',
                fontFamily: T.font, fontSize: 13, fontWeight: 600,
                background: on ? T.primarySoft : T.panel,
                color: on ? T.primaryText : T.text,
                border: `1px solid ${on ? T.primary : T.border}`,
                borderRadius: 8, cursor: 'pointer',
              }}
            >
              <span
                aria-hidden="true"
                style={{
                  width: 14, height: 14, borderRadius: '50%',
                  background: t.swatch,
                  border: `2px solid ${on ? T.primary : T.border}`,
                }}
              />
              {t.label}
            </button>
          );
        })}
      </div>
    </SectionCard>
  );
}

/* ── Admin panels ─────────────────────────────────────────────────────────── */

// The admin area wears the workspace themes, not the reading themes above.
function AdminAppearancePanel() {
  return (
    <SectionCard title="Colours" description="Changes the admin pages on this device straight away.">
      <AdminThemePicker named />
    </SectionCard>
  );
}

function AdminDetailsPanel({ pushToast }) {
  const { currentUser, userProfile, updateProfileFields } = useAuth();
  const [name, setName] = useState(userProfile?.displayName ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const stored = userProfile?.displayName ?? '';
  useEffect(() => { setName(stored); }, [stored]);

  const factor = getEnrolledFactors(currentUser)[0] || null;
  const enrolled = new Date(factor?.enrollmentTime || NaN);
  const since = Number.isFinite(enrolled.getTime())
    ? enrolled.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
    : '';

  const save = async () => {
    const next = name.trim();
    if (!next) { setError('Write your name.'); return; }
    setError('');
    setSaving(true);
    try {
      await updateProfileFields({ displayName: next });
      pushToast('success', 'Your name is saved.');
    } catch (err) {
      console.error('AdminDetailsPanel save failed', err);
      pushToast('error', 'Your name was not saved. Check your connection and try again.');
    } finally {
      setSaving(false);
    }
  };

  const line = { margin: '0 0 8px', fontSize: 14, lineHeight: 1.55, color: T.text };
  return (
    <>
      <SectionCard
        title="Your details"
        footer={<Button onClick={save} loading={saving} disabled={name.trim() === stored.trim()}>Save</Button>}
      >
        <TextField label="Your name" value={name} onChange={setName} error={error} autoComplete="name" maxLength={NAME_MAX_LENGTH} />
        <p style={{ ...line, margin: 0, overflowWrap: 'anywhere' }}>You sign in with <strong>{currentUser?.email || 'no email'}</strong>.</p>
      </SectionCard>
      <SectionCard title="Two-step sign-in">
        <p style={line}>
          {factor
            ? `On${since ? ` since ${since}` : ''}. You need a code from your authenticator app to sign in.`
            : 'Off. You are asked to set it up before you can open the admin pages.'}
        </p>
        <p style={{ ...line, margin: 0, color: T.muted }}>
          Lost your phone? Another super admin can reset it on your page under Users.
        </p>
      </SectionCard>
      <SectionCard title="Remove this account">
        <p style={{ ...line, margin: 0 }}>Admin accounts are removed by a super admin.</p>
      </SectionCard>
    </>
  );
}

/* ── Tabs sidebar ─────────────────────────────────────────────────────────── */

function TabSidebar({ tabs, active, onChange, isMobile }) {
  if (isMobile) {
    return (
      <div
        role="tablist"
        style={{
          // Wraps: a row that scrolls hid the section you are on.
          display: 'flex', flexWrap: 'wrap', gap: 4,
          padding: '8px 4px',
          border: `1px solid ${T.border}`,
          borderRadius: 12,
          background: T.panel,
        }}
      >
        {tabs.map((t) => {
          const on = active === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={on}
              className="zx-tab zx-btn"
              onClick={() => onChange(t.id)}
              style={{
                flex: '0 0 auto',
                padding: '8px 14px', minHeight: 44,
                fontFamily: T.font, fontSize: 14, fontWeight: 600,
                whiteSpace: 'nowrap',
                background: on ? T.primarySoft : 'transparent',
                color: on ? T.primaryText : T.text,
                border: `1px solid ${on ? T.primary : 'transparent'}`,
                borderRadius: 999,
                cursor: 'pointer',
              }}
            >
              {t.label}
            </button>
          );
        })}
      </div>
    );
  }
  return (
    <nav
      role="tablist"
      aria-orientation="vertical"
      style={{
        display: 'flex', flexDirection: 'column', gap: 4,
        padding: 12,
        background: T.panel,
        border: `1px solid ${T.border}`,
        borderRadius: 12,
        position: 'sticky', top: 16,
      }}
    >
      {tabs.map((t) => {
        const on = active === t.id;
        return (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={on}
            className="zx-tab zx-btn"
            onClick={() => onChange(t.id)}
            style={{
              textAlign: 'left',
              padding: '10px 12px',
              fontFamily: T.font, fontSize: 14, fontWeight: 600,
              background: on ? T.primarySoft : 'transparent',
              color: on ? T.primaryText : T.text,
              border: 'none',
              borderRadius: 8,
              cursor: 'pointer',
            }}
          >
            {t.label}
          </button>
        );
      })}
    </nav>
  );
}

/* ── Learner panels (Firestore-wired) ─────────────────────────────────────── */

// The grades a learner may put themselves in — the staged-rollout list, not
// the curriculum catalogue. This was a third hard-coded [4, 5, 6, 7] (after
// the wizard's and learnerPrefs') and would have gone on offering a closed
// grade after the other two stopped.
const GRADE_NUMBERS = LEARNER_GRADES;

// Notification categories + normalizer are shared with the Teacher Settings
// page — see src/engines/notification-engine/notificationPrefs.js (imported above).

const DEFAULT_LEARNER_LEARNING_PREFS = Object.freeze({
  soundEffects: true,
  showHints: true,
  autoplayLessons: false,
});

function normalizeLearningPrefs(input) {
  return {
    soundEffects:    input?.soundEffects    ?? DEFAULT_LEARNER_LEARNING_PREFS.soundEffects,
    showHints:       input?.showHints       ?? DEFAULT_LEARNER_LEARNING_PREFS.showHints,
    autoplayLessons: input?.autoplayLessons ?? DEFAULT_LEARNER_LEARNING_PREFS.autoplayLessons,
  };
}

function LearnerProfilePanel({ pushToast }) {
  const { currentUser, userProfile, updateProfileFields } = useAuth();
  const [displayName, setDisplayName] = useState('');
  const [school, setSchool] = useState('');
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState({});

  useEffect(() => {
    if (!userProfile) return;
    setDisplayName(userProfile.displayName ?? '');
    setSchool(userProfile.school ?? '');
  }, [userProfile]);

  const handleSave = async () => {
    const e = {};
    if (!isNonEmpty(displayName)) e.displayName = 'Name is required.';
    setErrors(e);
    if (Object.keys(e).length > 0) {
      pushToast('error', 'Please fix the highlighted fields.');
      return;
    }
    setSaving(true);
    try {
      await updateProfileFields({
        displayName: displayName.trim(),
        school: school.trim(),
      });
      pushToast('success', 'Profile updated.');
    } catch (err) {
      console.error('LearnerProfilePanel save failed', err);
      pushToast('error', 'Could not save profile. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <CharacterAvatarPicker pushToast={pushToast} />
      <SectionCard
        title="Your details"
        description="Used across your dashboard, results, and the parent view."
        footer={<Button onClick={handleSave} loading={saving}>Save changes</Button>}
      >
        <div className="zx-grid-2">
          <TextField
            label="Full name"
            required
            value={displayName}
            onChange={setDisplayName}
            error={errors.displayName}
            autoComplete="name"
            maxLength={NAME_MAX_LENGTH}
          />
          <TextField
            label="School"
            value={school}
            onChange={setSchool}
            placeholder="e.g. Lusaka Academy"
            autoComplete="organization"
          />
        </div>
        <div style={{
          padding: '10px 12px',
          background: T.surface,
          border: `1px solid ${T.border}`,
          borderRadius: 8,
          fontSize: 13,
          color: T.muted,
        }}>
          Signed in as <strong style={{ color: T.text }}>{currentUser?.email || '—'}</strong>.
          {' '}
          Email and grade live on your{' '}
          <Link to="/profile" className="zx-link" style={{ color: T.primaryText, fontWeight: 600 }}>
            Profile page
          </Link>
          .
        </div>
      </SectionCard>
    </>
  );
}

function LearnerSecurityPanel({ pushToast, role }) {
  const { currentUser, resetPassword } = useAuth();
  const [sending, setSending] = useState(false);
  const [confirmingReset, setConfirmingReset] = useState(false);

  const handleResetEmail = async () => {
    if (!currentUser?.email) {
      pushToast('error', 'No email on file for this account.');
      return;
    }
    setSending(true);
    try {
      await resetPassword(currentUser.email);
      pushToast('success', `Password reset email sent to ${currentUser.email}.`);
    } catch (err) {
      console.error('LearnerSecurityPanel resetPassword failed', err);
      pushToast('error', 'Could not send reset email. Please try again.');
    } finally {
      setSending(false);
      setConfirmingReset(false);
    }
  };

  return (
    <SectionCard
      title="Password & security"
      description={role === 'learner'
        ? 'Keep your account safe. ZedExams sends password resets through email so a parent or guardian can help if needed.'
        : 'Change your password with a link we send to your email.'}
      footer={<Button onClick={() => setConfirmingReset(true)} loading={sending}>Send password reset email</Button>}
    >
      <div style={{
        padding: 12,
        background: T.surface,
        border: `1px solid ${T.border}`,
        borderRadius: 10,
        fontSize: 14,
        color: T.text,
        lineHeight: 1.5,
      }}>
        <div style={{ fontWeight: 600, color: T.text, marginBottom: 4 }}>
          How password changes work
        </div>
        We email a secure link to{' '}
        <strong style={{ color: T.text }}>{currentUser?.email || 'your inbox'}</strong>.
        Click the link to pick a new password — it must be at least 8 characters.
      </div>
      <PasswordResetConfirm
        open={confirmingReset}
        email={currentUser?.email}
        loading={sending}
        onConfirm={handleResetEmail}
        onCancel={() => setConfirmingReset(false)}
      />
    </SectionCard>
  );
}

function DeleteAccountPanel({ pushToast }) {
  const { currentUser, userProfile } = useAuth();
  const navigate = useNavigate();
  const [confirming, setConfirming] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const [password, setPassword] = useState('');
  const [deleting, setDeleting] = useState(false);

  // Deleting is irreversible, so the server requires a recent re-auth: password
  // accounts confirm with their password, Google accounts via a popup.
  const reauthMethod = pickReauthMethod(currentUser?.providerData);
  useGooglePopupReady(currentUser, reauthMethod === 'oauth');
  const confirmed = confirmText.trim().toUpperCase() === 'DELETE';
  const canDelete = canSubmitDeletion({ method: reauthMethod, password, confirmed });

  const handleDelete = async () => {
    if (!canDelete || deleting) return;
    setDeleting(true);
    try {
      await deleteMyAccount({ password });
      // Auth user is gone; the session is signed out. Drop to the public
      // home page (ProtectedRoute would otherwise bounce to /login).
      pushToast('success', 'Your account and data have been permanently deleted.');
      navigate('/', { replace: true });
    } catch (err) {
      console.error('deleteMyAccount failed', err);
      pushToast('error', deletionErrorMessage(err));
      setDeleting(false);
    }
  };

  return (
    <SectionCard
      title="Delete account"
      description="Permanently delete your ZedExams account and personal data. This cannot be undone."
    >
      <div style={{
        padding: 14,
        background: T.surface,
        border: `1px solid ${T.danger}`,
        borderRadius: 10,
        fontSize: 14,
        color: T.text,
        lineHeight: 1.55,
      }}>
        <div style={{ fontWeight: 700, color: T.danger, marginBottom: 6 }}>
          This is permanent
        </div>
        Deleting your account removes your profile, results and quiz history,
        saved content, class memberships, subscription records and everything
        else tied to{' '}
        <strong style={{ color: T.text }}>{currentUser?.email || 'your account'}</strong>.
        You will be signed out immediately and will not be able to sign back in.
        <div style={{ marginTop: 8, fontSize: 13, color: T.muted }}>
          If you only want to stop paying, you can cancel your subscription
          instead and keep your account.
        </div>
        <PlayPlanNotice
          profile={userProfile || null}
          className="mt-3 text-sm"
          linkClassName="inline-flex min-h-[44px] items-center font-bold underline"
        />
      </div>

      {!confirming ? (
        <div style={{ marginTop: 16 }}>
          <Button danger onClick={() => setConfirming(true)}>
            Delete my account
          </Button>
        </div>
      ) : (
        <div style={{ marginTop: 16 }}>
          <TextField
            label={'Type DELETE to confirm'}
            value={confirmText}
            onChange={setConfirmText}
            placeholder="DELETE"
            autoComplete="off"
            disabled={deleting}
          />
          {reauthMethod === 'password' ? (
            <TextField
              label={'Your password'}
              type="password"
              value={password}
              onChange={setPassword}
              placeholder="Enter your password"
              autoComplete="current-password"
              hint="For your security, confirm it's really you before we permanently delete your account."
              disabled={deleting}
            />
          ) : (
            <div style={{ marginBottom: 16, fontSize: 13, color: T.text, lineHeight: 1.5 }}>
              You'll be asked to confirm with Google before your account is deleted.
            </div>
          )}
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <Button
              danger
              onClick={handleDelete}
              disabled={!canDelete}
              loading={deleting}
            >
              Permanently delete
            </Button>
            <Button
              variant="ghost"
              onClick={() => { setConfirming(false); setConfirmText(''); setPassword(''); }}
              disabled={deleting}
            >
              Cancel
            </Button>
          </div>
        </div>
      )}
    </SectionCard>
  );
}

const MUTE_PRESETS = [
  { label: 'Mute 1 hour', ms: 60 * 60 * 1000 },
  { label: 'Mute 8 hours', ms: 8 * 60 * 60 * 1000 },
  { label: 'Mute 24 hours', ms: 24 * 60 * 60 * 1000 },
];

// Quizzes, lesson plans and assigned work never reach an admin's bell.
const ADMIN_CATEGORIES = ['payments', 'account', 'system', 'announcements'];

function NotificationsPanel({ pushToast, role }) {
  const { currentUser, userProfile, updateProfileFields } = useAuth();
  const [prefs, setPrefs] = useState(() => normalizeNotificationPrefs(userProfile?.notificationPrefs));
  const [saving, setSaving] = useState(false);
  const { supported: pushSupported, permission: pushState, recheck: recheckPush } = usePushStatus(currentUser?.uid);
  const native = isNativePlatform();

  useEffect(() => {
    setPrefs(normalizeNotificationPrefs(userProfile?.notificationPrefs));
  }, [userProfile?.notificationPrefs]);

  const set = (k, v) => setPrefs((p) => ({ ...p, [k]: v }));
  const setCategory = (key, v) =>
    setPrefs((p) => ({ ...p, categories: { ...p.categories, [key]: v } }));
  const setChannel = (key, v) =>
    setPrefs((p) => ({ ...p, channels: { ...p.channels, [key]: v } }));
  const setQuiet = (key, v) =>
    setPrefs((p) => ({ ...p, quietHours: { ...p.quietHours, [key]: v } }));

  const persist = async (next, successMsg) => {
    setSaving(true);
    try {
      await updateProfileFields({ notificationPrefs: next });
      if (successMsg) pushToast('success', successMsg);
    } catch (err) {
      console.error('NotificationsPanel save failed', err);
      pushToast('error', 'Could not save preferences. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const handleSave = () => persist(prefs, 'Notification preferences saved.');

  const applyMute = (ms) => {
    const next = { ...prefs, muteUntil: Date.now() + ms };
    setPrefs(next);
    persist(next, 'Notifications muted.');
  };
  const clearMute = () => {
    const next = { ...prefs, muteUntil: null };
    setPrefs(next);
    persist(next, 'Notifications unmuted.');
  };

  const enablePush = async () => {
    if (!currentUser?.uid) return;
    const result = await requestPushPermission(currentUser.uid);
    await recheckPush();
    if (result === 'granted') pushToast('success', 'Push notifications enabled on this device.');
    else if (result === 'denied') pushToast('error', `Push is blocked. Allow notifications in your ${native ? 'phone' : 'browser'} settings.`);
    // 'error' = permission granted but no FCM token could be minted (e.g. web
    // push not configured for this deploy). Permission wasn't the blocker.
    else if (result === 'error') pushToast('error', "Couldn't enable push on this device right now. Please try again later.");
  };

  const muteActive = prefs.muteUntil && prefs.muteUntil > Date.now();
  const pushNeedsEnable =
    pushSupported === true && prefs.channels.push && pushState !== 'granted';
  // Turned off in the phone's settings: asking again shows nothing there.
  const openPhone = pushState === 'denied' && canOpenPhoneSettings();

  return (
    <>
      <SectionCard
        title="Notifications"
        description="Control how and when ZedExams reaches you. These settings sync across your devices."
      >
        <Toggle
          label="All notifications"
          description="Master switch. Turn this off to pause everything except critical account and payment alerts."
          checked={prefs.master}
          onChange={(v) => set('master', v)}
        />
        <Toggle
          label="In-app notifications"
          description="Show updates in your notification centre (the bell)."
          checked={prefs.channels.inApp}
          onChange={(v) => setChannel('inApp', v)}
        />
        <Toggle
          label="Push notifications"
          description="Send alerts to this device even when ZedExams is closed."
          checked={prefs.channels.push}
          onChange={(v) => setChannel('push', v)}
        />
        {pushNeedsEnable && (
          <div style={{ marginTop: 8 }}>
            <Button variant="ghost" onClick={openPhone ? openPhoneNotificationSettings : enablePush}>
              {openPhone ? 'Turned off on this phone. Open phone settings'
                : pushState === 'denied' ? `Push blocked in ${native ? 'phone settings' : 'browser'}` : 'Enable push on this device'}
            </Button>
          </div>
        )}
      </SectionCard>

      <SectionCard
        title="Categories"
        description="Choose what you hear about. Payments, Account and System always appear in your notification centre for your safety — turning them off here only stops their push alerts."
      >
        {/* Audience-scoped categories (the guardian's Sunday family
            report) are managed in the family app, not here — this page
            serves admin, teacher and learner accounts. */}
        {categoriesForAudience(null).filter((c) => role !== 'admin' || ADMIN_CATEGORIES.includes(c.key)).map((c) => (
          <Toggle
            key={c.key}
            label={c.critical ? `${c.label} (push only)` : c.label}
            description={c.hint}
            checked={prefs.categories[c.key] !== false}
            onChange={(v) => setCategory(c.key, v)}
            disabled={!prefs.master && !c.critical}
          />
        ))}
      </SectionCard>

      <SectionCard
        title="Quiet hours"
        description="Pause push notifications overnight. In-app notifications still arrive quietly so nothing is lost."
        footer={<Button onClick={handleSave} loading={saving}>Save changes</Button>}
      >
        <Toggle
          label="Enable quiet hours"
          description="No push alerts between the times below (Africa/Lusaka)."
          checked={prefs.quietHours.enabled}
          onChange={(v) => setQuiet('enabled', v)}
        />
        {prefs.quietHours.enabled && (
          <div style={{ display: 'flex', gap: 16, marginTop: 8, flexWrap: 'wrap' }}>
            <label style={{ fontSize: 13, color: T.muted }}>
              From{' '}
              <input
                type="time"
                value={prefs.quietHours.start}
                onChange={(e) => setQuiet('start', e.target.value)}
                style={{ marginLeft: 6, padding: '4px 8px', border: `1px solid ${T.border}`, borderRadius: 8, background: T.surface, color: T.text }}
              />
            </label>
            <label style={{ fontSize: 13, color: T.muted }}>
              To{' '}
              <input
                type="time"
                value={prefs.quietHours.end}
                onChange={(e) => setQuiet('end', e.target.value)}
                style={{ marginLeft: 6, padding: '4px 8px', border: `1px solid ${T.border}`, borderRadius: 8, background: T.surface, color: T.text }}
              />
            </label>
          </div>
        )}
      </SectionCard>

      <SectionCard
        title="Mute temporarily"
        description="Silence all notifications for a short while without changing your settings."
      >
        {muteActive ? (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 13, color: T.text }}>
              Muted until {new Date(prefs.muteUntil).toLocaleString()}.
            </span>
            <Button variant="ghost" onClick={clearMute} loading={saving}>Unmute now</Button>
          </div>
        ) : (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {MUTE_PRESETS.map((m) => (
              <Button key={m.label} variant="ghost" onClick={() => applyMute(m.ms)} loading={saving}>
                {m.label}
              </Button>
            ))}
          </div>
        )}
      </SectionCard>
    </>
  );
}

function LearnerLearningPanel({ pushToast }) {
  const { userProfile, updateLearnerGrade, updateProfileFields } = useAuth();
  const initialGrade = (() => {
    const g = Number(userProfile?.grade);
    return GRADE_NUMBERS.includes(g) ? g : GRADE_NUMBERS[0];
  })();
  const [grade, setGrade] = useState(initialGrade);
  const [learning, setLearning] = useState(() => normalizeLearningPrefs(userProfile?.learningPrefs));
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const g = Number(userProfile?.grade);
    if (GRADE_NUMBERS.includes(g)) setGrade(g);
    setLearning(normalizeLearningPrefs(userProfile?.learningPrefs));
  }, [userProfile?.grade, userProfile?.learningPrefs]);

  const set = (k, v) => setLearning((p) => ({ ...p, [k]: v }));

  const handleSave = async () => {
    setSaving(true);
    try {
      if (Number(userProfile?.grade) !== grade) {
        await updateLearnerGrade(grade);
      }
      await updateProfileFields({ learningPrefs: learning });
      pushToast('success', 'Learning preferences saved.');
    } catch (err) {
      console.error('LearnerLearningPanel save failed', err);
      pushToast('error', 'Could not save preferences. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <SectionCard
      title="Learning preferences"
      description="Tune ZedExams to match how you like to study."
      footer={<Button onClick={handleSave} loading={saving}>Save changes</Button>}
    >
      <SelectField
        label="My grade"
        hint="Quizzes, lessons, and daily exams are filtered to this grade."
        value={String(grade)}
        onChange={(v) => setGrade(Number(v))}
        options={GRADE_NUMBERS.map((g) => ({ value: String(g), label: `Grade ${g}` }))}
      />
      <div style={{ borderTop: `1px solid ${T.border}`, marginTop: 4 }}>
        <Toggle
          label="Sound effects"
          description="Play short sounds for correct answers and badges."
          checked={learning.soundEffects}
          onChange={(v) => set('soundEffects', v)}
        />
        <Toggle
          label="Show hints during practice"
          description="Reveal a hint button on practice quizzes."
          checked={learning.showHints}
          onChange={(v) => set('showHints', v)}
        />
        <Toggle
          label="Auto-advance lessons"
          description="Move to the next slide automatically when one finishes."
          checked={learning.autoplayLessons}
          onChange={(v) => set('autoplayLessons', v)}
        />
      </div>
      {CAN_CHOOSE_LANGUAGE && (
        <div style={{
          marginTop: 16,
          padding: 12,
          display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12,
          background: T.surface,
          border: `1px solid ${T.border}`,
          borderRadius: 10,
        }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 600, color: T.text, fontSize: 14 }}>App language</div>
            <div style={{ color: T.muted, fontSize: 12, marginTop: 2 }}>
              Switch between English and other supported languages.
            </div>
          </div>
          <LanguageToggle compact />
        </div>
      )}
    </SectionCard>
  );
}

function LearnerAccessibilityPanel({ pushToast, role }) {
  const [prefs, setPrefs] = useState(() => loadAccessibilityPrefs());

  const set = (k, v) => {
    const next = { ...prefs, [k]: v };
    setPrefs(next);
    // Apply immediately on change so the learner sees the effect without
    // a separate save click. saveAccessibilityPrefs also writes to
    // localStorage so the choice survives reloads.
    saveAccessibilityPrefs(next);
    pushToast('success', 'Accessibility setting updated.');
  };

  return (
    <SectionCard
      title="Accessibility"
      description="Make ZedExams easier to read and use. Changes apply right away."
    >
      <Toggle
        label="Reduce motion"
        description="Trim animations and transitions for less visual movement."
        checked={prefs.reducedMotion}
        onChange={(v) => set('reducedMotion', v)}
      />
      <Toggle
        label="High contrast"
        description="Stronger borders and darker text on every theme."
        checked={prefs.highContrast}
        onChange={(v) => set('highContrast', v)}
      />
      <SelectField
        label="Text size"
        hint={role === 'admin' ? 'Applies to most pages.' : 'Applies to most of the app. Restart any quiz already in progress.'}
        value={prefs.fontScale}
        onChange={(v) => set('fontScale', v)}
        options={[
          { value: 'small',  label: 'Small' },
          { value: 'medium', label: 'Medium (default)' },
          { value: 'large',  label: 'Large' },
        ]}
      />
    </SectionCard>
  );
}

function LearnerParentPanel() {
  return (
    <SectionCard
      title="Parent / Guardian"
      description="Who is linked to your account, and exactly what they can see."
    >
      {/* Read-only view of existing links. New links and share links are
          gone: results reach a parent through the learner's WhatsApp button. */}
      <GuardianLinkPanel />
    </SectionCard>
  );
}

/* ── Teacher panels (Firestore-wired) ─────────────────────────────────────── */

function TeacherSchoolProfilePanel({ pushToast }) {
  const { currentUser } = useAuth();
  const [form, setForm] = useState({
    schoolName: '',
    defaultDuration: '',
    defaultCoverInstructions: '',
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  // True when we pre-filled the form from the teacher's recent papers because
  // no saved profile existed yet (the one-time migration nudge).
  const [prefilled, setPrefilled] = useState(false);

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const fromProfile = (p) => ({
    schoolName: p.schoolName || '',
    defaultDuration: p.defaultDuration ? String(p.defaultDuration) : '',
    defaultCoverInstructions: p.defaultCoverInstructions || '',
  });

  useEffect(() => {
    const uid = currentUser?.uid;
    if (!uid) { setLoading(false); return undefined; }
    let cancelled = false;
    (async () => {
      const profile = await getSchoolProfile(uid);
      if (cancelled) return;
      if (profile && !isEmptySchoolProfile(profile)) {
        setForm(fromProfile(profile));
        setLoading(false);
        return;
      }
      // No saved profile — pre-fill from recent papers so existing branding
      // is one click from becoming the saved default.
      const recent = await getBrandingFromRecentPapers(uid);
      if (cancelled) return;
      if (recent && !isEmptySchoolProfile(recent)) {
        setForm(fromProfile(recent));
        setPrefilled(true);
      }
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [currentUser?.uid]);

  const handleSave = async () => {
    setSaving(true);
    try {
      await saveSchoolProfile(currentUser.uid, {
        schoolName: form.schoolName,
        defaultDuration: form.defaultDuration ? Number(form.defaultDuration) : null,
        defaultCoverInstructions: form.defaultCoverInstructions,
      });
      setPrefilled(false);
      pushToast('success', 'School details saved.');
    } catch (err) {
      console.error('school profile save failed', err);
      pushToast('error', err?.message || 'Could not save. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <SectionCard title="School details" description="Used to brand your exam papers and tests.">
        <div style={{ color: T.muted, fontSize: 14, padding: '8px 0' }}>
          Loading your saved details…
        </div>
      </SectionCard>
    );
  }

  return (
    <SectionCard
      title="School details"
      description="Set your school name and paper defaults once. New exam papers, tests, and mocks fill these in automatically — you can still change them per paper."
      footer={<Button onClick={handleSave} loading={saving}>Save school details</Button>}
    >
      {prefilled && (
        <div style={{
          padding: '10px 12px', marginBottom: 16,
          background: T.primarySoft, border: `1px solid ${T.primary}`,
          borderRadius: 8, fontSize: 13, color: T.text,
        }}>
          We filled these in from your most recent paper. Check them and click
          {' '}<strong style={{ color: T.text }}>Save</strong> to keep them as your defaults.
        </div>
      )}

      <div className="zx-grid-2">
        <TextField
          label="School name"
          value={form.schoolName}
          onChange={(v) => set('schoolName', v)}
          placeholder="e.g. Twatasha Primary School"
          autoComplete="organization"
        />
        <TextField
          label="Default paper duration"
          type="number"
          hint="minutes — optional"
          value={form.defaultDuration}
          onChange={(v) => set('defaultDuration', v)}
          placeholder="e.g. 90"
        />
      </div>

      <div style={{ marginBottom: 4 }}>
        <FieldLabel htmlFor="zx-standard-instructions" hint="Printed under the paper title — optional">Standard instructions</FieldLabel>
        <textarea
          id="zx-standard-instructions"
          className="zx-input"
          value={form.defaultCoverInstructions}
          onChange={(e) => set('defaultCoverInstructions', e.target.value)}
          rows={4}
          placeholder={'Write your name and class in the spaces provided.\nAnswer ALL questions.'}
          style={{
            width: '100%', boxSizing: 'border-box',
            padding: '10px 12px',
            fontFamily: T.font, fontSize: 14, color: T.text,
            background: T.panel,
            border: `1px solid ${T.border}`,
            borderRadius: 8, resize: 'vertical',
          }}
        />
      </div>
    </SectionCard>
  );
}

/* ── Main component ───────────────────────────────────────────────────────── */

const VALID_ROLES = ['admin', 'teacher', 'learner'];

export default function ZedExamsSettings({ role = 'admin' }) {
  // Inject font + runtime styles once.
  useEffect(() => { ensureRuntimeAssets(); }, []);

  const isMobile = useIsMobile(820);

  const safeRole = VALID_ROLES.includes(role) ? role : 'learner';
  const tabs = TABS[safeRole];

  // The open tab is DERIVED from the URL, not held beside it.
  //
  // Two things follow, and both were broken before. `?section=<id>` now
  // opens that section — the parent app's alerts row linked to
  // /settings?section=notifications and silently landed on Profile,
  // because only `?tab=` was ever read (see lib/settingsSection.js).
  // And because switching tabs pushes the new section into the URL
  // rather than into component state, the back button walks back through
  // the sections a person visited and the address bar is shareable.
  //
  // `?tab=` is still honoured for the links already out in the world
  // (the Assessment Studio's /settings?tab=school), and is dropped from
  // the URL on the first switch so the two spellings cannot disagree.
  const [searchParams, setSearchParams] = useSearchParams();
  const resolved = resolveSettingsTab({
    tab: searchParams.get(LEGACY_TAB_PARAM),
    section: searchParams.get(SECTION_PARAM),
    tabs,
  });
  const active = resolved || tabs[0].id;

  const setActive = useCallback((tabId) => {
    setSearchParams(
        (prev) => applySettingsTabToParams(new URLSearchParams(prev), tabId),
        {replace: false},
    );
    if (typeof window !== 'undefined') window.scrollTo({top: 0, behavior: 'smooth'});
  }, [setSearchParams]);

  // The admin shell already has the page's one <main>.
  const Body = role === 'admin' ? 'div' : 'main';
  const toast = useToast();
  const pushToast = useCallback((kind, message) => {
    if (kind === 'error') toast.error(message);
    else toast.success(message);
  }, [toast]);

  // Every panel renders against the signed-in user's own account or
  // localStorage, so a single dispatch covers all three roles. The role
  // gate is the per-role TABS list — tabs an account shouldn't see are
  // simply not in its sidebar.
  const renderActive = () => {
    switch (active) {
      case 'school':        return <TeacherSchoolProfilePanel pushToast={pushToast} />;
      case 'profile':       return <LearnerProfilePanel pushToast={pushToast} />;
      case 'security':      return <LearnerSecurityPanel pushToast={pushToast} role={safeRole} />;
      case 'notifications': return <NotificationsPanel pushToast={pushToast} role={safeRole} />;
      case 'learning':      return <LearnerLearningPanel pushToast={pushToast} />;
      case 'accessibility': return <LearnerAccessibilityPanel pushToast={pushToast} role={safeRole} />;
      case 'parent':        return <LearnerParentPanel />;
      case 'appearance':    return safeRole === 'admin' ? <AdminAppearancePanel /> : <AppearancePanel />;
      case 'account':       return safeRole === 'admin' ? <AdminDetailsPanel pushToast={pushToast} /> : <DeleteAccountPanel pushToast={pushToast} />;
      default:              return null;
    }
  };

  return (
    <div
      style={{
        fontFamily: T.font,
        color: T.text,
        background: T.surface,
        minHeight: '100%',
        padding: isMobile ? 12 : 24,
        boxSizing: 'border-box',
      }}
    >
      <SeoHelmet title={safeRole === 'admin' ? 'My account' : 'Settings'} path={safeRole === 'admin' ? '/admin/account' : '/settings'} noIndex />
      {/* Header */}
      <header style={{
        display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between',
        gap: 16, flexWrap: 'wrap',
        marginBottom: 16,
      }}>
        <div>
          <h1 style={{
            margin: 0, fontFamily: T.font,
            fontSize: isMobile ? 22 : 28, fontWeight: 700, color: T.text,
          }}>
            {safeRole === 'admin' ? 'My account' : 'Settings'}
          </h1>
          <p style={{
            margin: '4px 0 0 0', color: T.muted, fontSize: 14,
          }}>
            {safeRole === 'admin' ? 'Your own name, sign-in, alerts and colours.' : (
              <>Signed in as <strong style={{ color: T.text, textTransform: 'capitalize' }}>{safeRole}</strong>. Manage your preferences below.</>
            )}
          </p>
        </div>
      </header>

      {/* Layout grid */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: isMobile ? '1fr' : '240px 1fr',
          gap: isMobile ? 12 : 20,
          alignItems: 'start',
        }}
      >
        <TabSidebar
          tabs={tabs}
          active={active}
          onChange={setActive}
          isMobile={isMobile}
        />
        <Body style={{ minWidth: 0 }}>
          {renderActive()}
        </Body>
      </div>

    </div>
  );
}

/* ── Named exports for tests / external composition ───────────────────────── */
export {
  TABS,
  isNonEmpty,
};
