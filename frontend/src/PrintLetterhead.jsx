import { wadiaAccreditation, wadiaCrest, wadiaName } from './wadiaBrand.js'

export default function PrintLetterhead() {
  return <header className="wadia-print-letterhead">
    <img src={wadiaCrest.href} alt="Wadia College of Engineering crest" />
    <div>
      <span className="wadia-print-society">{wadiaName[0]}</span>
      <strong>{wadiaName[1]}</strong>
      <span className="wadia-print-accreditation">{wadiaAccreditation}</span>
    </div>
  </header>
}
