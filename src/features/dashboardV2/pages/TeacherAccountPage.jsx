import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { ChevronRight, LogOut, Moon, ShieldCheck, Sun } from 'lucide-react'
import { useAuth } from '../../../contexts/AuthContext'
import { DARK_TEACHER_THEME_IDS } from '../../../contexts/teacherThemeCore'
import { useTeacherThemeValue } from '../../../contexts/teacherThemeStore'
import { livePlanLabel, resolveTeacherPlan } from '../../../engines/payment-engine/teacherPlans'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import { ACCOUNT_PAGES, TEACHER_ACCOUNT_PATH } from '../../../shared/constants/teacherPhoneTools'
import { teacherFromAuth } from '../../../shared/utils/dashboardV2Data'
import { declarePageParent } from '../../../shared/utils/navHistoryCore.js'
import { requestTeacherLogout, toggleTeacherTheme } from '../../../shared/utils/teacherShellActions'
import ensureDashboardFonts from '../lib/dashboardFonts'
import '../../../shared/styles/dashboardV2.css'
import '../components/teacherWorkspaceSection.css'

ensureDashboardFonts()

const ADMIN_ROW = {
  id: 'admin', title: 'Admin Panel', description: 'Go back to the admin side', icon: ShieldCheck, tint: 'rose', route: '/admin',
}

/** One row: a link when it opens a page, a button when it does something here. */
function Row({ title, description, icon: RowIcon, tint, route, onSelect }) {
  const inner = (
    <>
      <span className={`tws-card-icon tdv2m-acct-icon tint-${tint}`} aria-hidden="true">
        <RowIcon size={20} strokeWidth={1.9} />
      </span>
      <span className="tdv2m-last-text">
        <span className="tdv2m-last-title">{title}</span>
        <span className="tdv2m-last-meta">{description}</span>
      </span>
      {route ? <ChevronRight size={18} strokeWidth={2} aria-hidden="true" /> : null}
    </>
  )
  return route
    ? <Link to={route} className="tdv2-card tdv2m-last" aria-label={title}>{inner}</Link>
    : <button type="button" onClick={onSelect} className="tdv2-card tdv2m-last tdv2m-acct-btn" aria-label={title}>{inner}</button>
}

/**
 * "My profile" on a teacher's phone: what the picture in the top corner opens,
 * as a learner's does. It holds what a computer keeps in the sidebar's Settings
 * group and account menu; a phone has neither (owner, 2026-12-28).
 */
export default function TeacherAccountPage() {
  const { currentUser, userProfile, isAdmin } = useAuth() || {}
  const dark = DARK_TEACHER_THEME_IDS.includes(useTeacherThemeValue())
  // Opened from a link with nothing behind it, the phone's Back goes Home.
  useEffect(() => declarePageParent('/teacher'), [])

  const teacher = teacherFromAuth({
    displayName: userProfile?.displayName || currentUser?.displayName,
    email: userProfile?.email || currentUser?.email,
  })
  const plan = resolveTeacherPlan(userProfile) === 'free' ? 'Free plan' : livePlanLabel(userProfile)
  const about = [userProfile?.school, plan].filter(Boolean).join(' · ')

  return (
    <div className="tdv2m">
      <SeoHelmet title="My profile" path={TEACHER_ACCOUNT_PATH} noIndex />
      <main className="tdv2m-content">
        <section className="tdv2-card tdv2m-acct-who" aria-label="Your account">
          <span className="tdv2-avatar tdv2m-acct-avatar" aria-hidden="true">{teacher.initials}</span>
          <div style={{ minWidth: 0 }}>
            <h1 className="tdv2m-acct-name">{teacher.name}</h1>
            <span className="tdv2m-acct-about">{about}</span>
            {teacher.email ? <span className="tdv2m-acct-about">{teacher.email}</span> : null}
          </div>
        </section>
        <div className="tdv2m-acct-rows">
          {[...ACCOUNT_PAGES, ...(isAdmin === true ? [ADMIN_ROW] : [])].map((row) => <Row key={row.id} {...row} />)}
          <Row
            title={dark ? 'Light colours' : 'Dark colours'}
            description={dark ? 'Turn the dark screen off' : 'Turn on the dark screen'}
            icon={dark ? Sun : Moon}
            tint="green"
            onSelect={toggleTeacherTheme}
          />
          <Row title="Log out" description="It asks you first" icon={LogOut} tint="rose" onSelect={requestTeacherLogout} />
        </div>
      </main>
    </div>
  )
}
