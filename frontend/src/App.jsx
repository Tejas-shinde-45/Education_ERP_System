import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  Activity, ArrowDownRight, ArrowUpRight, Bell, BookOpen, CalendarDays,
  Check, ChevronLeft, ChevronRight, CircleHelp, ClipboardCheck, CreditCard,
  Download, GraduationCap, LayoutDashboard, Menu, MoreHorizontal, Search, Settings2, Upload, Printer,
  ShieldCheck, SlidersHorizontal, Sparkles, Users, X,
} from 'lucide-react'
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ComposedChart, Legend, Line,
  Pie, PieChart, PolarAngleAxis, RadialBar, RadialBarChart, ResponsiveContainer,
  Scatter, Tooltip, XAxis, YAxis,
} from 'recharts'
import { admissionTrend, attendanceTrend, departments as mockDepartments, feeCollection as mockFeeCollection, genderMix, gradeDistribution, invoices, semesterResults, sessions, students } from './data'
import AcademicWorkspace, { academicPages, registersFor, Select } from './AcademicWorkspace'
import { AdmissionsDecisions } from './RegistrarWorkspace'
import { Timetable } from './TimetableWorkspace'
import AcademicsWorkspace from './AcademicsWorkspace'
import StudentFinance from './StudentFinance'
import { Administration, CampusOverview, Directory, Mentoring, Teaching } from './CampusWorkspace'
import Activities from './ActivityWorkspace'
import { CohortSummary, ManageNotices, MentorAlerts, NoticeNotifications, StudentNotice, ProfileChangeQueue, ProfileRequestAlerts, StudentProfile, ProfileAvatar, useNoticeFeed } from './StudentServices'
import FacultyPortfolio from './FacultyPortfolio'
import './profile-navigation.css'
import { ActivityAudit } from './ActivityAudit'
import { service, bootstrap, workspaceRequest } from './educationServices'
import Clubs from './ClubsWorkspace'
import { campusSummary } from './campusSummary'
import { enrollApplicant } from './studentEnrollment'
import { activityRegister, auditEntry, has, isAdmin } from './campusData'
import SemesterResults from './SemesterResults'
import PrintLetterhead from './PrintLetterhead'
import ThemeSettings, { animationsStorageKey, collapsibleNavigationKey, initialAnimations, initialTheme, themeStorageKey } from './ThemeSettings'
import ArchitectureDiagram from './ArchitectureDiagram'
import ModuleOverview from './ModuleOverview'
import { defaultDegree, degreeOptions } from './accountDirectory'
import CompletionTracker, { completionsPath } from './CompletionTracker'
import { overviewChoice, overviewSection, parentTeacherAssignmentPage, parentTeacherPages } from './moduleDirectory'
import ParentTeacherAssignments from './ParentTeacherAssignments'
import SchemaInspector, { schemaPath } from './SchemaInspector'
import { wadiaCollege, wadiaCrest } from './wadiaBrand.js'
import PageErrorBoundary from './PageErrorBoundary.jsx'
import { NAVIGATION_LABELS, navigationAllowed } from './navigation.js'
import { frontendPreview } from './previewConfig.js'

export const navItems = [
  { label: 'Overview', icon: LayoutDashboard },
  { label: 'Manage notices', icon: Bell },
  { label: 'Parent-Teacher', icon: Users },
  { label: 'Activities audit log', icon: ShieldCheck },
  { label: 'Students & Admissions', icon: GraduationCap },
  { label: 'Admissions decisions', icon: ClipboardCheck },
  { label: 'Faculty & HR', icon: Users },
  { label: 'Academics', icon: BookOpen },
  { label: 'Timetable', icon: CalendarDays },
  { label: 'Finance', icon: CreditCard },
  { label: 'Examinations', icon: ClipboardCheck },
  { label: 'Academic modules', icon: BookOpen },
  { label: 'NBA SAR Center', icon: ShieldCheck },
  { label: 'Users & audit', icon: Settings2 },
]

const campusPages = ['Academics', 'Examinations', 'Mentoring & student support', 'Activities & approvals', 'Users & audit']
export const pageLabels = [...navItems.map(item => item.label), ...parentTeacherPages, 'Reports & analytics', 'Settings', 'My Profile']
const pageLabelSet = new Set(pageLabels)
const pageSlug = label => label.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

export function pageFromLocation() {
  const base = import.meta.env.BASE_URL
  const pathname = window.location.pathname
  if (pathname === schemaPath) return 'Database Schema'
  if (pathname === completionsPath || pathname === completionsPath + '/') return 'Module completions'
  const route = pathname.startsWith(base) ? pathname.slice(base.length).replace(/\/$/, '') : ''
  if (route === 'student-profile') return 'My Profile'
  if (route.startsWith('parent-teacher/')) {
    return parentTeacherPages.find(label => 'parent-teacher/' + pageSlug(label) === route) || 'Parent-Teacher'
  }
  return pageLabels.find(label => pageSlug(label) === route) || 'Overview'
}

export function pageUrl(label) {
  if (label === 'Database Schema') return schemaPath
  if (label === 'Module completions') return completionsPath
  const base = import.meta.env.BASE_URL
  if (parentTeacherPages.includes(label)) return base + 'parent-teacher/' + pageSlug(label) + '/'
  return label === 'Overview' ? base : base + pageSlug(label) + '/'
}

const colors = ['#1878d2', '#35b8a6', '#a6b7cc']
function App({ store }) {
  const readOnly = Boolean(store.readOnly)
  const preview = Boolean(store.preview || frontendPreview)
  const [switchingAccount, setSwitchingAccount] = useState(false)
  const [avatarRevision, setAvatarRevision] = useState(0)
  const [routePage, setActiveState] = useState(pageFromLocation)
  const canInspectSchema = store.canInspectSchema
  const setActive = label => {
    if (!pageLabelSet.has(label) && !['Database Schema', 'Module completions'].includes(label)) return
    setActiveState(label)
    const target = pageUrl(label)
    if (window.location.pathname !== target) window.history.pushState({ erpPage: label }, '', target)
  }
  useEffect(() => {
    const syncRoute = () => setActiveState(pageFromLocation())
    window.addEventListener('popstate', syncRoute)
    return () => window.removeEventListener('popstate', syncRoute)
  }, [])
  useEffect(() => {
    const hash = window.location.hash
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView()
  }, [routePage])
  useLayoutEffect(() => {
    document.title = (routePage === 'Overview' ? 'MES Wadia College ERP' : routePage + ' | MES Wadia College ERP')
  }, [routePage])
  const [theme, setTheme] = useState(initialTheme)
  useLayoutEffect(() => {
    document.documentElement.dataset.colorScheme = theme === 'wadia-dark' ? 'dark' : 'light'
  }, [theme])
  const [animations, setAnimations] = useState(initialAnimations)
  const navigationRef = useRef(null)
  const pageContentRef = useRef(null)
  const [collapsibleNavigation, setCollapsibleNavigation] = useState(() => localStorage.getItem(collapsibleNavigationKey) === 'on')
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const openNavigationButton = useRef(null)
  const closeNavigationButton = useRef(null)
  const [notice, setNotice] = useState(store.serviceError || '')
  const [academicData, setAcademicData] = useState(store.initial)
  const [examView, setExamView] = useState(() => overviewChoice(['Assessment marks', 'Semester results'], 'Assessment marks'))
  const [studentFocus, setStudentFocus] = useState('')
  const [selectedDegree, setSelectedDegree] = useState(defaultDegree)
  const [activityView, setActivityView] = useState(() => overviewChoice(['Register', 'Calendar', 'Review queue'], '') ? 'General activities' : 'Club calendar')
  const campus = academicData.campus
  const clubOwners = new Set(campus.accounts.filter(item => item.role === 'Student' && has(item, 'Club Authority')).map(item => item.id))
  const account = campus.accounts.find(item => item.id === store.account.id) || store.account
  const noticeFeed = useNoticeFeed(account, !readOnly)
  const canSelectDegree = !readOnly && ['Super Admin', 'System Admin'].includes(account.role)
  const directoryDegree = canSelectDegree ? selectedDegree : ''
  const canOpenCompletions = readOnly || ['Super Admin', 'System Admin'].includes(account.role)
  const admin = preview || ['Super Admin', 'System Admin'].includes(account.role)
  const hod = preview || has(account, 'HOD')
  const canPublishNotices = admin || account.role === 'Faculty'
  const canEditTimetable = admin || (account.role === 'Faculty' && hod)
  const canOpenProfile = !readOnly && ['Student', 'Faculty'].includes(account.role)
  const teamAllowed = label => label === parentTeacherAssignmentPage ? !readOnly && ['Super Admin', 'System Admin'].includes(account.role)
    : label === 'My Profile' ? canOpenProfile : readOnly ? label === 'Overview' : label === 'Profile change requests'
    ? account.role === 'Faculty' && has(account, 'Parent-Teacher')
    : preview ? pageLabelSet.has(label) : admin || label === 'Overview' || label === 'Academic modules' ||
    (label === 'Manage notices' && canPublishNotices) ||
    (label === 'Mentoring & student support' && account.role === 'Faculty') ||
    (campusPages.includes(label) && !['Users & audit', 'Mentoring & student support'].includes(label)) ||
    (label === 'Student clubs' && ['Student', 'Faculty'].includes(account.role)) ||
    (label === 'Timetable' && ['Student', 'Faculty'].includes(account.role)) ||
    (hod && ['NBA SAR Center', 'Reports & analytics'].includes(label))
  const allowed = label => teamAllowed(label) &&
    (!NAVIGATION_LABELS.includes(label) || navigationAllowed(label, account))

  const availableParentTeacherPages = parentTeacherPages.filter(allowed)
  const inParentTeacher = routePage === 'Parent-Teacher' || parentTeacherPages.includes(routePage)
  const active = routePage === 'Parent-Teacher' ? availableParentTeacherPages[0] || routePage : routePage
  const lastPage = useRef(active)
  const academicPage = academicPages.includes(active)
  const canOpenPage = page => {
    if (page === 'Settings') return true
    if (page === 'Database Schema') return canInspectSchema
    if (page === 'Module completions') return canOpenCompletions
    if (page === 'Parent-Teacher') return availableParentTeacherPages.length > 0
    return allowed(page)
  }

  useLayoutEffect(() => {
    const navigation = navigationRef.current
    const current = navigation.querySelector('.nav-link.active')
    if (!current) {
      delete navigation.dataset.highlight
      return
    }

    const positionHighlight = () => {
      navigation.style.setProperty('--nav-highlight-top', current.offsetTop + 'px')
      navigation.style.setProperty('--nav-highlight-height', current.offsetHeight + 'px')
      navigation.dataset.highlight = ''
    }
    positionHighlight()
    const observer = new ResizeObserver(positionHighlight)
    observer.observe(navigation)
    observer.observe(current)
    return () => observer.disconnect()
  }, [active, account, preview, readOnly])

  useLayoutEffect(() => {
    const changedPage = lastPage.current !== active
    lastPage.current = active
    if (!changedPage || !animations || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

    const transition = pageContentRef.current?.animate?.([{ opacity: 0.9 }, { opacity: 1 }], {
      duration: 160, easing: 'ease-out',
    })
    return () => transition?.cancel()
  }, [active, animations])

  function navigate(label) {
    setActive(label)
    if (sidebarOpen) closeSidebar()
  }

  function openSidebar() {
    setSidebarOpen(true)
    requestAnimationFrame(() => closeNavigationButton.current?.focus())
  }

  function closeSidebar() {
    setSidebarOpen(false)
    requestAnimationFrame(() => openNavigationButton.current?.focus())
  }

  function changeTheme(value) {
    setTheme(value)
    localStorage.setItem(themeStorageKey, value)
  }

  function changeAnimations(enabled) {
    setAnimations(enabled)
    localStorage.setItem(animationsStorageKey, enabled ? 'on' : 'off')
  }

  function changeCollapsibleNavigation(enabled) {
    setCollapsibleNavigation(enabled)
    setSidebarOpen(false)
    localStorage.setItem(collapsibleNavigationKey, enabled ? 'on' : 'off')
  }

  async function saveCampus(area, records, action, target, before, after, reason) {
    if (area === activityRegister) await service(account, 'events/' + target, { before, after, reason })
    const event = auditEntry(account, action, area, target, before, after)
    setAcademicData(current => ({
      ...current,
      registers: area === activityRegister ? { ...current.registers, [area]: [...current.registers[area].filter(r => r.id !== target), ...(after ? [after] : [])] } : current.registers,
      campus: { ...current.campus, ...(area === activityRegister ? {} : { [area]: records }), audit: [event, ...current.campus.audit] },
    }))
  }
  async function saveParentTeacherAssignments(mentors) {
    const next = { ...academicData, campus: { ...campus, mentors } }
    await store.save(next)
    setAcademicData(current => ({ ...current, campus: { ...current.campus, mentors } }))
  }
  function updateOperations(operations) {
    const event = auditEntry(account, 'Saved', active, 'Workspace records')
    setAcademicData(current => ({ ...current, operations, campus: { ...current.campus, audit: [event, ...current.campus.audit] } }))
  }
  async function saveCompletion(activity, completion, evidence) {
    const updated = { ...activity, completion }
    await service(account, 'events/' + activity.id, { before: activity, after: updated })
    const event = auditEntry(account, 'Completion · ' + completion.status, activityRegister, activity.id, activity, updated)
    setAcademicData(current => ({
      ...current,
      registers: { ...current.registers, [activityRegister]: current.registers[activityRegister].map(item => item.id === activity.id ? updated : item) },
      evidence: evidence ? [...current.evidence.filter(item => item.id !== evidence.id), evidence] : current.evidence,
      campus: { ...current.campus, audit: [event, ...current.campus.audit] },
    }))
  }
  function confirmEnrollment(applicant, draft, date) {
    const student = enrollApplicant(applicant, campus.accounts, draft, date)
    const { onboarding, ...application } = applicant
    const next = { ...application, studentId: student.id }
    const event = auditEntry(account, 'Enrolled applicant', 'Admissions', applicant.id, { status: applicant.status }, { studentId: student.id, prn: student.prn })
    setAcademicData(current => {
      if (current.operations.applicants.find(item => item.id === applicant.id)?.studentId) return current
      return { ...current, operations: { ...current.operations, applicants: current.operations.applicants.map(item => item.id === applicant.id ? next : item) },
        campus: { ...current.campus, accounts: [...current.campus.accounts, student], audit: [event, ...current.campus.audit] } }
    })
  }
  useEffect(() => {
    if (readOnly) return
    Promise.resolve().then(() => store.save(academicData))
      .catch(error => setNotice(error.message))
  }, [academicData, readOnly, store])

  async function refreshActivityCalendar() {
    const snapshot = await bootstrap()
    setAcademicData(current => ({ ...current, registers: { ...current.registers, [activityRegister]: snapshot.events } }))
  }

  function action(label) {
    setNotice(preview ? `${label} is available in this local browser preview.` : `${label} is ready to connect to the ERP API.`)
    window.setTimeout(() => setNotice(''), 3200)
  }

  return (
    <div className="app-shell" data-theme={theme} data-animations={animations ? 'on' : 'off'}
      data-navigation={collapsibleNavigation ? 'rail' : 'pinned'}>
      <aside className={`sidebar ${sidebarOpen ? 'sidebar-open' : ''}`} id="erp-sidebar"
        onKeyDown={event => { if (sidebarOpen && event.key === 'Escape') closeSidebar() }}>
        <div className="brand-lockup">
          <img className="wadia-sidebar-crest" src={wadiaCrest.href} alt="" />
          <div><strong>M.E.S's Wadia College of Engineering</strong><small>ACADEMIC ERP</small></div>
          {collapsibleNavigation && sidebarOpen && <button ref={closeNavigationButton} className="icon-button sidebar-close"
            aria-label="Collapse navigation" onClick={closeSidebar}><X size={18} /></button>}
        </div>
        {canSelectDegree && <div className="institution-switch">
          <select className="institution-degree-select" aria-label="Degree" value={selectedDegree}
            onChange={event => setSelectedDegree(event.target.value)}>
            <option value="">All degrees</option>
            {degreeOptions.map(degree => <option key={degree} value={degree}>{degree}</option>)}
          </select>
        </div>}
        <div className="nav-section-label">WORKSPACE</div>
        <nav ref={navigationRef} className="primary-nav academic-nav" aria-label="Primary navigation">
          <span className="nav-highlight" aria-hidden="true" />
          {navItems.filter(({ label }) => canOpenPage(label)).map(({ label, icon: Icon }) => {
            const selected = label === 'Parent-Teacher' ? inParentTeacher : active === label
            return <button key={label} className={`nav-link ${selected ? 'active' : ''}`}
              aria-current={selected ? 'page' : undefined}
              title={collapsibleNavigation ? label : undefined} onClick={() => navigate(label)}>
              <Icon size={17} strokeWidth={1.8} /><span>{label}</span>
            </button>
          })}
          <div className="nav-section-label tools-label">TOOLS</div>
          {allowed('Reports & analytics') && <button className={`nav-link ${active === 'Reports & analytics' ? 'active' : ''}`}
            aria-current={active === 'Reports & analytics' ? 'page' : undefined}
            onClick={() => navigate('Reports & analytics')}><Activity size={17} /><span>Reports & analytics</span></button>}
          <button className={`nav-link ${['Settings', 'Database Schema', 'Module completions'].includes(active) ? 'active' : ''}`}
            aria-current={active === 'Settings' ? 'page' : undefined} onClick={() => navigate('Settings')}>
            <Settings2 size={17} /><span>Settings</span>
          </button>
        </nav>
        <div className="sidebar-bottom">
          <div className="term-card"><div className="term-heading"><span className="live-dot" /> CURRENT TERM</div><b>Fall Semester 2025</b><div className="term-progress"><span /></div><small>Week 09 of 16 <span>56%</span></small></div>
          {canOpenProfile && <button type="button" className="sidebar-profile" onClick={() => navigate('My Profile')}
            title="My Profile" aria-label="My Profile" aria-current={active === 'My Profile' ? 'page' : undefined}>
            <ProfileAvatar account={account} revision={avatarRevision} />
            <span className="sidebar-profile-label"><strong>My Profile</strong><small>{account.name}</small></span>
          </button>}
          {!readOnly && !store.demoAccounts?.length && <button className="button button-outline" onClick={async () => {
              try { await workspaceRequest('session', { logout: true }); window.location.reload() }
              catch (error) { setNotice(error.message) }
            }}>Sign out</button>}
        </div>
      </aside>

      <main className="main-shell">
        <header className="topbar">
          <div className="topbar-left">
            {collapsibleNavigation && !sidebarOpen && <button ref={openNavigationButton}
              className="icon-button menu-button" aria-label="Expand navigation" aria-controls="erp-sidebar"
              aria-expanded={false} onClick={openSidebar}><Menu size={19} /></button>}
            <div className="breadcrumb"><span>{inParentTeacher && routePage !== 'Parent-Teacher' ? 'Parent-Teacher' : 'Wadia College'}</span><ChevronRight size={14} /><b>{routePage}</b></div>
          </div>
          <div className="topbar-actions">
            <div className="system-status">{!readOnly && !preview && <span className="live-dot" />} {store.label}</div>
            {!readOnly && <><NoticeNotifications account={account} feed={noticeFeed} /><div className="top-divider" /><button className="help-button" onClick={() => action('Help center')}><CircleHelp size={17} /><span>Help center</span></button></>}
          </div>
        </header>

        <PageErrorBoundary resetKey={active + account.id}>
        <div ref={pageContentRef} className="page-content" key={JSON.stringify([account.id, active])}>
          {active !== 'Timetable' && <PrintLetterhead/>}
          <div className="page-heading">
            <div><h1>{inParentTeacher ? 'Parent-Teacher' : active === 'Overview' ? readOnly ? 'Overview' : 'Welcome, ' + account.name : active}</h1>
              <p>{readOnly ? 'Institutional dashboard' : hod ? 'Head of department' : clubOwners.has(account.id) ? 'Student · Club owner' : account.role}{account.department && ' · ' + account.department}</p></div>
          </div>

          {active === 'Overview' && account.role === 'Student' && <StudentNotice account={account} feed={noticeFeed} />}
          {inParentTeacher && availableParentTeacherPages.length > 0 && <nav aria-label="Parent-Teacher sections" className="sis-tabs">
            {availableParentTeacherPages.map(label => <button key={label} type="button"
              className={'button ' + (active === label ? 'button-primary' : 'button-outline')}
              aria-current={active === label ? 'page' : undefined} onClick={() => navigate(label)}>{label}</button>)}
          </nav>}
          {inParentTeacher && !availableParentTeacherPages.includes(active) &&
            <p role="status">This section is unavailable for your account.</p>}
          {readOnly && !preview && <div className="workspace-controls" role="status">
            <span><strong>Read-only preview.</strong> The ERP backend is unavailable. This dashboard shows fictional sample data. Editing is unavailable.</span>
            <button className="button button-outline" onClick={() => window.location.reload()}>Retry connection</button>
          </div>}
          {active === 'Manage notices' && canPublishNotices && <div id="notice-composer"><ManageNotices account={account} campus={campus} feed={noticeFeed}/></div>}
          {active === 'Overview' && !readOnly && account.role !== 'Student' && <MentorAlerts account={account}/>}
          {active === 'Overview' && !readOnly && (account.role === 'Student' || allowed('Profile change requests')) &&
            <ProfileRequestAlerts account={account}
              openProfile={() => navigate(account.role === 'Student' ? 'My Profile' : 'Profile change requests')}/>}
          {active === 'My Profile' && (canOpenProfile
            ? account.role === 'Student'
              ? <StudentProfile campus={campus} account={account} onUpdated={() => setAvatarRevision(value => value + 1)} />
              : <FacultyPortfolio account={account} onUpdated={() => setAvatarRevision(value => value + 1)} />
            : <p role="status">My Profile is available to student and faculty accounts.</p>)}
          {active === 'Profile change requests' && allowed(active) && <ProfileChangeQueue account={account}/>}
          {active === parentTeacherAssignmentPage && allowed(active) &&
            <ParentTeacherAssignments campus={campus} onSave={saveParentTeacherAssignments} />}
          {active === 'Activities audit log' && admin && <ActivityAudit account={account}/>}
          {active === 'Reports & analytics' && admin && ['', 'cohort'].includes(overviewSection()) && <CohortSummary account={account}/>}
          {active === 'Overview' && <div id="campus-dashboard" className="campus-stack">
            {admin ? <Dashboard action={action} setActive={label => allowed(label) && setActive(label)}
              summary={campusSummary(academicData)} readOnly={readOnly}/> :
              <CampusOverview campus={campus} registers={academicData.registers} account={account} navigate={setActive}/>}
          </div>}
          {active === 'Settings' && <div className="campus-stack">
            {canOpenCompletions && <section className="panel settings-completions-link">
              <div><h2>Module completions</h2><p>Track remaining work, verification and ideas by module.</p></div>
              <a className="button button-outline" href={completionsPath}>Open module completions <ChevronRight size={15} /></a>
            </section>}
            <ModuleOverview pageUrl={pageUrl}
              canOpen={canOpenPage}
              canOpenRegister={id => registersFor(account).some(register => register.id === id)}/>
            {canInspectSchema && <section className="panel">
              <h2>Database Schema &amp; ER Diagram</h2>
              <p>Inspect live tables, foreign keys, and schema health.</p>
              <a className="button button-outline" href={schemaPath} onClick={event => {
                if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
                event.preventDefault()
                navigate('Database Schema')
              }}>Open schema inspector</a>
            </section>}
            <div id="themes"><ThemeSettings theme={theme} onChange={changeTheme}
              animations={animations} onAnimationsChange={changeAnimations}
              collapsibleNavigation={collapsibleNavigation} onCollapsibleNavigationChange={changeCollapsibleNavigation}/></div>
            <div id="erp-architecture"><ArchitectureDiagram/></div>
          </div>}
          {active === 'Database Schema' && (canInspectSchema ? <SchemaInspector/> :
            <section className="panel" role="alert"><p>Access is restricted to system administrators.</p>
              <button className="button button-outline" onClick={() => navigate('Settings')}>Back to Settings</button>
            </section>)}
          {active === 'Module completions' && (canOpenCompletions
            ? <CompletionTracker connected={!readOnly && !preview} pageUrl={pageUrl} canOpen={canOpenPage} />
            : <section className="panel" role="alert"><p>Module completions is available to system administrators.</p></section>)}
          {active === 'Timetable' && allowed(active) && <Timetable key={account.id} data={academicData.operations}
            update={updateOperations} account={account} canEdit={canEditTimetable} accounts={campus.accounts}
            activities={academicData.registers[activityRegister]} theme={theme}/>}
          {active === 'Admissions decisions' && allowed(active) && <AdmissionsDecisions data={academicData.operations} update={updateOperations} enroll={confirmEnrollment}
            students={campus.accounts} openStudents={id => { setStudentFocus(id); setActive('Mentoring & student support') }}/>}
          {active === 'Finance' && allowed(active) && <StudentFinance data={academicData.operations} update={updateOperations} students={campus.accounts.filter(item => item.role === 'Student' && item.active)}/>}
          {academicPage && allowed(active) && !(active === 'Reports & analytics' && overviewSection() === 'cohort' && admin) &&
            <AcademicWorkspace key={active + account.id} active={active} data={academicData} update={setAcademicData} account={account}/>}
          {active === 'Academics' && allowed(active) && <AcademicsWorkspace campus={campus} account={account}
            attendancePanel={courseId => <Teaching campus={campus} account={account} save={saveCampus} mode="attendance" initialCourse={courseId}/>}/>}
          {active === 'Examinations' && allowed(active) && <div className="academic-workspace campus-stack">
            <div className="workspace-controls academic-controls"><Select label="Examinations workspace" value={examView} onChange={setExamView} choices={['Assessment marks', 'Semester results']}/></div>
            {examView === 'Assessment marks' ? <Teaching key={account.id + active} campus={campus} account={account} save={saveCampus} mode="marks"/>
              : <SemesterResults key={account.id} campus={campus} account={account} save={saveCampus}/>}
          </div>}
          {active === 'Mentoring & student support' && allowed(active) && <Mentoring key={account.id + studentFocus} initialStudent={studentFocus} campus={campus}
            account={account} save={saveCampus} activities={academicData.registers[activityRegister]}/>}
          {active === 'Activities & approvals' && allowed(active) && <>
            <div className="workspace-controls" aria-label="Activity workspace">
              {['Club calendar','General activities'].map(view => <button key={view} className={'button button-' + (activityView === view ? 'primary' : 'outline')}
                aria-pressed={activityView === view} onClick={() => setActivityView(view)}>{view}</button>)}
            </div>
            {activityView === 'Club calendar' ? <Clubs account={account} initialView="Calendar" onCalendarChanged={refreshActivityCalendar}/> :
              <Activities key={account.id} data={academicData} account={account} save={saveCampus} saveCompletion={saveCompletion}/>}
          </>}
          {active === 'Student clubs' && allowed(active) && <Clubs account={account} onCalendarChanged={refreshActivityCalendar}/>}
          {active === 'Users & audit' && allowed(active) && <Administration campus={campus} account={account} save={saveCampus} degree={directoryDegree}/>}
          {admin && active === 'Students & Admissions' && <Directory key={'students:' + directoryDegree}
            campus={campus} role="Student" navigate={setActive} degree={directoryDegree}/>}
          {admin && active === 'Faculty & HR' && <Directory key={'faculty:' + directoryDegree}
            campus={campus} role="Faculty" navigate={setActive} degree={directoryDegree}/>}

          <footer className="page-footer"><span>© 2025 {wadiaCollege}</span><span><ShieldCheck size={15} /> {readOnly ? 'Fictional sample data' : store.label}</span></footer>
        </div>
        </PageErrorBoundary>
      </main>
      {!readOnly && Boolean(store.demoAccounts?.length) && <details className="floating-demo">
        <summary aria-label="Switch demo account" title="Switch demo account"><Users size={22} aria-hidden="true" /></summary>
        <label className="panel floating-demo-panel">
          <span>Switch demo account</span>
          <select aria-label="Demo account" value={account.id} disabled={switchingAccount} onChange={async event => {
              const demoAccount = event.target.value
              setSwitchingAccount(true)
              try {
                await store.save(academicData)
                await workspaceRequest('session', { demoAccount })
                if (active === 'My Profile' && !store.demoAccounts.some(person =>
                  person.id === demoAccount && ['Faculty', 'Student'].includes(person.role))) {
                  window.location.assign(pageUrl('Overview'))
                } else window.location.reload()
              } catch (error) {
                setNotice(error.message)
                setSwitchingAccount(false)
              }
            }}>
              {['Super Admin', 'System Admin', 'Faculty', 'Student'].map(role => {
                const accounts = store.demoAccounts.filter(person => person.role === role)
                return accounts.length > 0 && <optgroup key={role} label={role}>
                  {accounts.map(person => <option key={person.id} value={person.id}>{person.name} · {person.addons.includes('HOD') ? 'HOD' : role}</option>)}
                </optgroup>
              })}
            </select>
        </label>
      </details>}
      {collapsibleNavigation && sidebarOpen && <button className="mobile-scrim" aria-label="Collapse navigation" onClick={closeSidebar} />}
      {notice && <div className="toast"><Check size={16} />{notice}</div>}
    </div>
  )
}

function Dashboard({ action, setActive, summary, readOnly }) {
  const apiDepartments = summary?.faculty?.by_department || []
  const departmentChartData = apiDepartments.length ? apiDepartments.map((item) => ({ name: item.name, students: item.student_count, faculty: item.faculty_count, hours: item.average_weekly_hours || 0, target: item.target_hours || 18 })) : mockDepartments
  const apiAdmissions = summary?.students?.admissions_by_year || []
  const admissionsChartData = apiAdmissions.length ? apiAdmissions.map((item) => ({ year: String(item.year), enrolled: item.enrolled, target: item.target ?? Math.round(item.enrolled * 1.04) })) : admissionTrend
  const apiGender = summary?.students?.gender_distribution || []
  const genderChartData = apiGender.length ? apiGender.map((item) => ({ name: item.gender.replaceAll('_', ' '), value: Math.round(item.count * 100 / (summary.students.active || 1)) })) : genderMix
  const apiAttendance = summary?.attendance?.daily || []
  const attendanceChartData = apiAttendance.length ? apiAttendance.map((item) => ({ day: summary?.local ? item.day.slice(5) : item.day.slice(-2), rate: item.rate })) : attendanceTrend
  const amountInCrores = (value) => Number(value) < 10000000
    ? `₹ ${(Number(value || 0) / 100000).toFixed(2)} L` : `₹ ${(Number(value || 0) / 10000000).toFixed(2)} Cr`
  const latestAdmissions = admissionsChartData.at(-1)?.enrolled || 0
  return <>
    <DataTools context="Overview" headers={['Metric', 'Value']} rows={[
      ['Active students', summary?.students?.active ?? 8642], ['Active faculty', summary?.faculty?.active ?? 349],
      ['Attendance rate', `${summary?.attendance?.rate ?? 87.4}%`], ['Fee collection', summary?.finance?.collected ?? '₹ 16.6 Cr'],
    ]} readOnly={readOnly} onImport={(count) => action(`${count} overview row${count === 1 ? '' : 's'} parsed for review`)} />
    <section className="kpi-grid" aria-label="Institution metrics">
      <MetricCard label="ENROLLED STUDENTS" value={summary ? (summary.students.active || 0).toLocaleString('en-IN') : '8,642'} change={readOnly ? "Sample" : "Live"} positive note={summary ? 'active records' : 'vs. previous year'} icon={GraduationCap} color="blue" spark={[42, 50, 47, 60, 55, 64, 59, 76]} />
      <MetricCard label="FACULTY & STAFF" value={summary ? (summary.faculty.active || 0).toLocaleString('en-IN') : '349'} change={readOnly ? "Sample" : "Live"} positive note={summary ? 'active faculty' : 'vs. previous year'} icon={Users} color="teal" spark={[40, 44, 42, 51, 48, 59, 62, 69]} />
      <MetricCard label="ATTENDANCE RATE" value={summary ? `${summary.attendance.rate}%` : '87.4%'} change={readOnly ? "Sample" : "Live"} positive note={summary ? `${summary.attendance.records} marked records` : 'vs. previous month'} icon={ClipboardCheck} color="violet" spark={[68, 74, 72, 78, 72, 76, 70, 65]} />
      <MetricCard label="FEE COLLECTION" value={summary ? amountInCrores(summary.finance.collected) : '₹ 16.6 Cr'} change={readOnly ? "Sample" : "Live"} positive note={summary ? `${amountInCrores(summary.finance.invoiced)} invoiced` : 'of ₹ 21.4 Cr invoiced'} icon={CreditCard} color="amber" spark={[32, 40, 36, 48, 51, 57, 63, 73]} />
    </section>

    <section className="chart-grid dashboard-row-primary">
      <Panel title="Admissions overview" subtitle={summary?.local ? "Admitted applicants by intake year" : "Year-over-year enrollment"} tag={summary?.local ? "DEMO ADMISSIONS" : "2019 — 2025"} className="admissions-panel" action={!readOnly && <button className="panel-link" onClick={() => setActive('Students & Admissions')}>View admissions <ChevronRight size={14} /></button>}>
        <div className="chart-summary"><strong>{latestAdmissions.toLocaleString('en-IN')}</strong><span>{summary?.local ? "admitted applicants" : "new enrollments"}</span><span className="trend-pill"><ArrowUpRight size={13} /> {readOnly ? 'Sample' : summary ? 'live' : '8.8%'}</span></div>
        <div className="chart-area admissions-chart"><ResponsiveContainer width="100%" height="100%"><BarChart data={admissionsChartData} barGap={9} margin={{ top: 4, right: 4, left: -18, bottom: 0 }}><CartesianGrid vertical={false} stroke="#edf1f5" /><XAxis dataKey="year" axisLine={false} tickLine={false} tick={{ fill: '#7f8ca0', fontSize: 14 }} dy={9} /><YAxis axisLine={false} tickLine={false} tick={{ fill: '#7f8ca0', fontSize: 14 }} tickFormatter={(value) => `${value / 1000}k`} /><Tooltip cursor={{ fill: '#f3f7fb' }} contentStyle={{ border: '1px solid #e4eaf1', borderRadius: 5, fontSize: 15 }} /><Bar dataKey="enrolled" name="Enrolled" fill="var(--accent, #1976cc)" radius={[3, 3, 0, 0]} maxBarSize={28} /><Bar dataKey="target" name={summary?.local ? "Applications" : "Target"} fill="#dce8f4" radius={[3, 3, 0, 0]} maxBarSize={28} /></BarChart></ResponsiveContainer></div>
        <div className="chart-legend"><span><i className="legend-blue" /> {summary?.local ? "Admitted" : "Enrolled"}</span><span><i className="legend-pale" /> {summary?.local ? "Applications" : "Target"}</span><small>Source: Admissions office</small></div>
      </Panel>

      <Panel title="Student demographics" subtitle="Active student body" tag={(summary?.students?.active ?? 8642).toLocaleString("en-IN") + " TOTAL"}>
        <div className="donut-wrap"><ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={genderChartData} dataKey="value" nameKey="name" innerRadius="67%" outerRadius="88%" paddingAngle={3} stroke="none">{genderChartData.map((item, index) => <Cell key={item.name} fill={colors[index % colors.length]} />)}</Pie><Tooltip contentStyle={{ border: '1px solid #e4eaf1', borderRadius: 5, fontSize: 15 }} formatter={(value) => [`${value}%`]} /></PieChart></ResponsiveContainer><div className="donut-center"><strong>{summary ? (summary.students.active || 0).toLocaleString('en-IN') : '8,642'}</strong><span>STUDENTS</span></div></div>
        <div className="demographic-legend">{genderChartData.map((item, index) => <div key={item.name}><span className="demographic-label"><i style={{ background: colors[index % colors.length] }} />{item.name}</span><b>{item.value}%</b></div>)}</div>
        <div className="panel-footnote">{summary?.local ? "From active demo student profiles" : "Demographic data updated 18 Nov 2025"}</div>
      </Panel>
    </section>

    <section className="chart-grid dashboard-row-secondary">
      <Panel title="Department performance" subtitle="Faculty-to-student ratio & teaching load" tag="5 DEPARTMENTS">
        <div className="department-chart"><ResponsiveContainer width="100%" height="100%"><ComposedChart data={departmentChartData} margin={{ top: 6, right: 8, left: -20, bottom: 0 }}><CartesianGrid vertical={false} stroke="#edf1f5" /><XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: '#7f8ca0', fontSize: 12 }} interval={0} dy={8} /><YAxis yAxisId="left" axisLine={false} tickLine={false} tick={{ fill: '#7f8ca0', fontSize: 12 }} /><YAxis yAxisId="right" orientation="right" axisLine={false} tickLine={false} tick={{ fill: '#7f8ca0', fontSize: 12 }} /><Tooltip contentStyle={{ border: '1px solid #e4eaf1', borderRadius: 5, fontSize: 15 }} /><Bar yAxisId="left" dataKey="faculty" name="Faculty" fill="#8fc5ef" radius={[3, 3, 0, 0]} maxBarSize={25} /><Line yAxisId="right" dataKey="hours" name="Teaching hrs / week" stroke="var(--accent, #1765b5)" strokeWidth={2} dot={{ r: 3, fill: 'var(--accent, #1765b5)' }} /></ComposedChart></ResponsiveContainer></div>
        <div className="chart-legend"><span><i className="legend-sky" /> Faculty count</span><span><i className="legend-line" /> Teaching hours / week</span>{!readOnly && <button className="panel-link" onClick={() => setActive('Faculty & HR')}>Faculty insights <ChevronRight size={14} /></button>}</div>
      </Panel>

      <Panel title="Attendance pulse" subtitle={summary?.local ? "Daily session attendance · 2025–26" : "Daily attendance · November"} tag={summary?.local ? "SESSION RECORDS" : "30 DAYS"} action={!readOnly && <button className="icon-button tiny-icon" aria-label="Attendance options" onClick={() => action('Attendance options')}><MoreHorizontal size={18} /></button>}>
        <div className="attendance-stat"><strong>{summary ? `${summary.attendance.rate}%` : '87.4%'}</strong><span className="trend-pill"><ArrowUpRight size={13} /> {readOnly ? 'Sample' : summary ? 'live' : '2.3%'}</span><small>{summary ? `${summary.attendance.records} records` : 'vs. October'}</small></div>
        <div className="attendance-chart"><ResponsiveContainer width="100%" height="100%"><AreaChart data={attendanceChartData} margin={{ top: 5, right: 3, left: -26, bottom: 0 }}><defs><linearGradient id="attendanceFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#2da5c7" stopOpacity={0.2} /><stop offset="95%" stopColor="#2da5c7" stopOpacity={0.01} /></linearGradient></defs><CartesianGrid vertical={false} stroke="#edf1f5" /><XAxis dataKey="day" axisLine={false} tickLine={false} tick={{ fill: '#8b97a7', fontSize: 12 }} /><YAxis domain={[65, 100]} axisLine={false} tickLine={false} tick={{ fill: '#8b97a7', fontSize: 12 }} tickFormatter={(value) => `${value}%`} /><Tooltip contentStyle={{ border: '1px solid #e4eaf1', borderRadius: 5, fontSize: 15 }} formatter={(value) => [`${value}%`, 'Attendance']} /><Area type="monotone" dataKey="rate" stroke="#2099bd" strokeWidth={2} fill="url(#attendanceFill)" /></AreaChart></ResponsiveContainer></div>
        <div className="attendance-foot"><span><i className="legend-cyan" /> Daily rate</span><span className="defaulter"><b>{summary?.attendance?.below75 ?? 428}</b> below 75% threshold</span></div>
      </Panel>
    </section>

    <section className="bottom-grid">
      <Panel title={summary?.local ? "Tuesday’s schedule" : "Today’s schedule"} subtitle={summary?.local ? "Fall 2025" : "Tuesday, 18 November"} tag={summary?.local ? "SAMPLE DAY" : "3 UPCOMING"} action={!readOnly && <button className="panel-link" onClick={() => setActive('Timetable')}>Open timetable <ChevronRight size={14} /></button>}>
        <div className="schedule-list">{(summary?.schedule || sessions).map((session, index) => <div className="schedule-item" key={session.course}><div className="schedule-time">{session.time.split(' – ')[0]}<span>{session.time.split(' – ')[1]}</span></div><div className={`schedule-indicator ${index === 0 ? 'on' : ''}`} /><div className="schedule-detail"><b>{session.course}</b><span>{session.faculty} <i /> {session.room}</span></div><span className={`schedule-status ${index === 0 ? 'status-live' : ''}`}>{session.status}</span></div>)}</div>
      </Panel>
      <Panel title="Finance snapshot" subtitle="Current academic year" tag={readOnly ? "SAMPLE LEDGER" : "AS OF TODAY"} action={!readOnly && <button className="panel-link" onClick={() => setActive('Finance')}>View finance <ChevronRight size={14} /></button>}>
        <div className="finance-overview"><div><span>TOTAL COLLECTED</span><b>{summary ? amountInCrores(summary.finance.collected) : '₹ 16.6 Cr'}</b><i><ArrowUpRight size={13} /> {readOnly ? 'sample ledger totals' : summary ? 'live ledger totals' : '12.6% vs last year'}</i></div><div><span>OUTSTANDING DUES</span><b>{summary ? amountInCrores(summary.finance.outstanding) : '₹ 4.8 Cr'}</b><i className="finance-warning"><ArrowDownRight size={13} /> {summary ? 'invoiced less paid' : '6.2% from last month'}</i></div></div>
        <div className="finance-progress"><span style={{ width: `${summary && Number(summary.finance.invoiced) ? Math.min(100, Number(summary.finance.collected) / Number(summary.finance.invoiced) * 100) : 77.5}%` }} /></div><div className="finance-progress-label"><span>{summary && Number(summary.finance.invoiced) ? `${(Number(summary.finance.collected) / Number(summary.finance.invoiced) * 100).toFixed(1)}% of invoiced fees collected` : '77.5% of invoiced fees collected'}</span><b>{summary ? `${amountInCrores(summary.finance.invoiced)} invoiced` : '₹ 21.4 Cr invoiced'}</b></div>
        <div className="defaulter-strip"><span className="defaulter-icon"><Sparkles size={15} /></span><span><b>{summary?.local ? "Demo student ledger" : "Fee recovery is on track"}</b><small>{summary?.local ? "Totals include recorded refunds and applied awards." : "Collection is 4.2% ahead of the semester target."}</small></span><ChevronRight size={15} /></div>
      </Panel>
    </section>
  </>
}

function MetricCard({ label, value, change, positive, note, icon: Icon, color, spark }) {
  return <article className="metric-card"><div className="metric-top"><span>{label}</span><span className={`metric-icon ${color}`}><Icon size={17} strokeWidth={1.8} /></span></div><div className="metric-value">{value}</div><div className="metric-bottom"><span className={`metric-change ${positive ? 'up' : 'down'}`}>{positive ? <ArrowUpRight size={13} /> : <ArrowDownRight size={13} />}{change}</span><span>{note}</span><svg className={`sparkline ${positive ? 'spark-up' : 'spark-down'}`} viewBox="0 0 80 28" preserveAspectRatio="none"><polyline points={spark.map((n, i) => `${i * 11},${27 - n / 4}`).join(' ')} /></svg></div></article>
}

function Panel({ title, subtitle, tag, action, className = '', children }) {
  return <article className={`panel ${className}`}><div className="panel-header"><div><h2>{title}</h2><p>{subtitle}</p></div><div className="panel-header-right">{tag && <span className="panel-tag">{tag}</span>}{action}</div></div>{children}</article>
}

function StatusPill({ value }) {
  const text = String(value ?? '')
  const state = text.toLowerCase().replaceAll(' ', '-')
  return <span className={`status-pill ${state}`}>{text || '—'}</span>
}

function DataTools({ context, headers, rows, onImport, readOnly }) {
  const input = useRef(null)
  const safeName = context.toLowerCase().replaceAll(/[^a-z0-9]+/g, '-')
  function download(filename, content) {
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8' }))
    link.download = filename
    link.click()
    URL.revokeObjectURL(link.href)
  }
  function cell(value) { return `"${String(value ?? '').replaceAll('"', '""')}"` }
  function exportRows(values) {
    download(`${safeName}-export.csv`, [headers, ...values].map((row) => row.map(cell).join(',')).join('\r\n'))
  }
  function parseCsv(source) {
    const result = []; let row = []; let value = ''; let quoted = false
    for (let i = 0; i < source.length; i += 1) {
      const char = source[i]
      if (quoted && char === '"' && source[i + 1] === '"') { value += '"'; i += 1 }
      else if (char === '"') quoted = !quoted
      else if (!quoted && char === ',') { row.push(value); value = '' }
      else if (!quoted && char === '\n') { row.push(value.replace(/\r$/, '')); result.push(row); row = []; value = '' }
      else value += char
    }
    if (value || row.length) { row.push(value.replace(/\r$/, '')); result.push(row) }
    return result.filter((line) => line.some((item) => item.trim()))
  }
  async function handleImport(event) {
    const file = event.target.files?.[0]
    if (!file) return
    try {
      const parsed = parseCsv(await file.text())
      if (!parsed.length) throw new Error('The CSV file is empty.')
      if (headers.some((header, index) => parsed[0][index]?.trim().toLowerCase() !== header.toLowerCase())) {
        throw new Error(`Use the ${context} CSV template so columns match this workspace.`)
      }
      const imported = parsed.slice(1)
      onImport(imported)
    } catch (error) {
      window.alert(error.message || 'This CSV could not be imported.')
    } finally { event.target.value = '' }
  }
  return <div className={`data-tools ${context === 'Overview' ? 'dashboard-data-tools' : ''}`}>
    {!readOnly && <><input ref={input} type="file" accept=".csv,text/csv" onChange={handleImport} hidden />
    <button className="button button-outline" onClick={() => input.current?.click()}><Upload size={14} /> Import</button></>}
    <button className="button button-outline" onClick={() => exportRows(rows)}><Download size={14} /> Export</button>
    <button className="button button-outline" onClick={() => download(`${safeName}-template.csv`, `${headers.map(cell).join(',')}\r\n`)}>Template</button>
    <button className="button button-outline print-action" onClick={() => window.print()}><Printer size={14} /> Print</button>
  </div>
}

export default App
