import { useState } from 'react'
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react'
import { today } from './OperationsUI'
import { useRecords, Feedback } from './StudentServices'
import { WadiaSectionLoader } from './WadiaLoaders'

const modes = ['Month', 'Week', 'Day']
const names = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const iso = (date) => date.toISOString().slice(0, 10)
const from = (day) => new Date(day + 'T12:00:00Z')
const shift = (value, days) => new Date(value.getTime() + days * 86400000)
const monday = (date) => shift(date, -((date.getUTCDay() + 6) % 7))
const monthStart = (date) => new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1, 12))
const dayFormat = new Intl.DateTimeFormat('en-IN', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
})
const monthFormat = new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const colors = ['blue', 'rose', 'green', 'amber', 'violet']
export const clubColor = (id) =>
  colors[[...id].reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % colors.length]
const clockMinutes = (value) => {
  const [hours, minutes] = value.split(':').map(Number)
  return hours * 60 + minutes
}
const hourLabel = (minutes) => String(minutes / 60).padStart(2, '0') + ':00'
function CalendarEvent({ event, open, style }) {
  return (
    <button
      className={
        'club-calendar-event ' + clubColor(event.club_id) + (event.status === 'PENDING_APPROVAL' ? ' is-pending' : '')
      }
      onClick={() => open(event)}
      style={style}
    >
      <span>
        {event.start_time}–{event.end_time} · {event.short_code}
      </span>
      <strong>{event.title}</strong>
      <span>
        {event.room_number} · {event.venue_name}
      </span>
      {event.status === 'PENDING_APPROVAL' && <span>Pending approval</span>}
    </button>
  )
}

function TimeGrid({ days, events, open }) {
  const first = Math.floor(Math.min(480, ...events.map((event) => clockMinutes(event.start_time))) / 60) * 60
  const last = Math.ceil(Math.max(1140, ...events.map((event) => clockMinutes(event.end_time))) / 60) * 60
  const hours = Array.from({ length: (last - first) / 60 }, (_, i) => first + 60 * i)
  return (
    <div className="club-calendar-scroll">
      <div className={'club-time-grid' + (days.length === 1 ? ' single-day' : '')}>
        <div className="club-time-title">IST</div>
        {days.map((day) => (
          <h3 className="club-time-title" key={iso(day)} aria-current={iso(day) === today() ? 'date' : undefined}>
            {dayFormat.format(day)}
          </h3>
        ))}
        <div className="club-hour-axis">
          {hours.map((hour) => (
            <span key={hour}>{hourLabel(hour)}</span>
          ))}
        </div>
        {days.map((day) => {
          const items = events.filter((event) => event.event_date === iso(day))
          const laneEnds = []
          const placements = items.map((event) => {
            const start = clockMinutes(event.start_time),
              end = clockMinutes(event.end_time)
            const free = laneEnds.findIndex((lastEnd) => lastEnd <= start)
            const lane = free < 0 ? laneEnds.length : free
            laneEnds[lane] = Math.max(end, start + 50)
            return { event, start, end, lane }
          })
          return (
            <section
              key={iso(day)}
              className="club-time-day"
              aria-label={dayFormat.format(day)}
              style={{ height: hours.length * 72 }}
            >
              {placements.map(({ event, start, end, lane }) => (
                <CalendarEvent
                  key={event.id}
                  event={event}
                  open={open}
                  style={{
                    top: (start - first) * 1.2,
                    left: (lane / laneEnds.length) * 100 + '%',
                    width: 100 / laneEnds.length + '%',
                    minHeight: (end - start) * 1.2,
                  }}
                />
              ))}
            </section>
          )
        })}
      </div>
    </div>
  )
}

export default function ClubCalendar({ account, open, revision, clubId }) {
  const [mode, setMode] = useState('Month')
  const [cursor, go] = useState(() => from(today()))
  const start = mode === 'Month' ? monday(monthStart(cursor)) : mode === 'Week' ? monday(cursor) : cursor
  const length = mode === 'Month' ? 42 : mode === 'Week' ? 7 : 1
  const end = shift(start, length - 1)
  const {
    data = [],
    pending,
    error,
  } = useRecords(account, 'clubs/calendar/' + iso(start) + '/' + iso(end), true, revision)
  const events = data.filter((e) => !clubId || e.club_id === clubId)
  const days = Array.from({ length }, (_, i) => shift(start, i))
  function move(direction) {
    go(
      mode === 'Month'
        ? new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() + direction, 1, 12))
        : shift(cursor, direction * (mode === 'Week' ? 7 : 1)),
    )
  }
  return (
    <section className="panel club-calendar" aria-label="Activities calendar">
      <header className="club-calendar-tools">
        <h2>
          <CalendarDays size={19} aria-hidden="true" /> Activities calendar
        </h2>
        <div className="club-actions">
          <button className="button button-outline" onClick={() => go(from(today()))}>
            Today
          </button>
          <button
            className="button button-outline"
            aria-label={'Previous ' + mode.toLowerCase()}
            onClick={() => move(-1)}
          >
            <ChevronLeft size={16} />
          </button>
          <button className="button button-outline" aria-label={'Next ' + mode.toLowerCase()} onClick={() => move(1)}>
            <ChevronRight size={16} />
          </button>
        </div>
        <strong aria-live="polite">
          {mode === 'Month'
            ? monthFormat.format(cursor)
            : mode === 'Week'
              ? dayFormat.format(start) + ' – ' + dayFormat.format(end)
              : dayFormat.format(cursor)}
        </strong>
        <div className="club-actions" aria-label="Calendar views">
          {modes.map((option) => (
            <button
              key={option}
              className="button button-outline"
              aria-pressed={mode === option}
              onClick={() => setMode(option)}
            >
              {option}
            </button>
          ))}
        </div>
      </header>
      <Feedback message={error} />
      <div className="club-calendar-body">
        {pending ? (
          <WadiaSectionLoader height="28rem" message="Loading calendar events" />
        ) : (
          !error &&
          (mode === 'Month' ? (
            <div className="club-calendar-scroll">
              <div className="club-calendar-grid">
                {names.map((name) => (
                  <strong key={name} className="club-calendar-dayname">
                    {name}
                  </strong>
                ))}
                {days.map((day) => {
                  const key = iso(day)
                  const items = events.filter((event) => event.event_date === key)
                  return (
                    <section
                      className={
                        'club-calendar-cell' + (day.getUTCMonth() !== cursor.getUTCMonth() ? ' other-month' : '')
                      }
                      key={key}
                      aria-label={dayFormat.format(day)}
                    >
                      <button
                        className="club-date-number"
                        aria-label={'Open ' + dayFormat.format(day)}
                        aria-current={key === today() ? 'date' : undefined}
                        onClick={() => {
                          go(day)
                          setMode('Day')
                        }}
                      >
                        {day.getUTCDate()}
                      </button>
                      {items.map((event) => (
                        <CalendarEvent event={event} key={event.id} open={open} />
                      ))}
                    </section>
                  )
                })}
              </div>
            </div>
          ) : (
            <TimeGrid days={days} events={events} open={open} />
          ))
        )}
      </div>
    </section>
  )
}
