import { ArrowRight, Database, Layers, Monitor, Route } from 'lucide-react'

const layers = [
  {
    name: 'React frontend',
    icon: Monitor,
    path: 'frontend/src/',
    description: 'Renders the dashboard and role-specific screens. Sends requests when users open or update records.',
  },
  {
    name: 'Workspace API',
    icon: Route,
    path: '/api/workspace/',
    description: 'Routes requests to Django handlers. Django sessions identify the user, and CSRF checks protect write requests.',
  },
  {
    name: 'Django apps',
    icon: Layers,
    path: 'backend/apps/',
    description: 'Check permissions, apply feature rules, and assemble the records returned to React.',
  },
  {
    name: 'PostgreSQL',
    icon: Database,
    path: 'Django ORM',
    description: 'Stores relational records and versioned workspace collections.',
  },
]

const apps = [
  ['Accounts', 'Sessions, demo roles, and access'],
  ['Students', 'Student profiles, notices, and acknowledgments'],
  ['Admissions', 'Applications and admission decisions'],
  ['Faculty', 'Faculty records'],
  ['Academics', 'Courses, subjects, and learning materials'],
  ['Timetable', 'Boards, lesson placements, and collision checks'],
  ['Attendance', 'Session attendance records'],
  ['Examinations', 'Assessments and results'],
  ['Finance', 'Student billing and payments'],
  ['Mentoring', 'Mentor assignments and support records'],
  ['Clubs', 'Club membership, event proposals, and participation'],
  ['Activities', 'Events, participation, and the audit log'],
  ['Quality', 'Accreditation data and the shared workspace snapshot'],
]

export default function ArchitectureDiagram() {
  return <section className="panel erp-architecture" aria-labelledby="erp-architecture-title">
    <header className="panel-header">
      <div>
        <h2 id="erp-architecture-title">ERP Architecture</h2>
        <p>How a request moves from an ERP screen to the database.</p>
      </div>
    </header>
    <ol className="erp-architecture-flow" aria-label="Request flow">
      {layers.map(({ name, icon: Icon, path, description }, index) => <li key={name}>
        <div className="erp-architecture-node">
          <Icon aria-hidden="true" size={21} />
          <h3>{name}</h3>
          <code>{path}</code>
          <p>{description}</p>
        </div>
        {index < layers.length - 1 && <ArrowRight className="erp-architecture-arrow" size={18} aria-hidden="true" />}
      </li>)}
    </ol>
    <details className="erp-architecture-apps">
      <summary>Django app directory</summary>
      <dl>
        {apps.map(([name, description]) => <div key={name}>
          <dt>{name}</dt>
          <dd>{description}</dd>
        </div>)}
      </dl>
    </details>
  </section>
}
