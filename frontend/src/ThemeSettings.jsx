export const themeStorageKey = 'education-erp-theme'
export const animationsStorageKey = 'education-erp-animations'
export const collapsibleNavigationKey = 'education-erp-collapsible-navigation'

const themeOptions = [
  { id: 'classic', name: 'Classic', description: 'Original dark blue and white.' },
  { id: 'wadia-blue', name: 'Wadia Blue & Yellow', description: 'Deep-blue navigation, sky-blue buttons and yellow selections.' },
  { id: 'wadia-dark', name: 'Wadia Dark', description: 'Charcoal gray surfaces with Wadia yellow accents.' },
]

export function initialTheme() {
  const saved = localStorage.getItem(themeStorageKey)
  return themeOptions.some(option => option.id === saved) ? saved : 'classic'
}

export function initialAnimations() {
  return localStorage.getItem(animationsStorageKey) !== 'off'
}

export default function ThemeSettings({
  theme, onChange, animations, onAnimationsChange, collapsibleNavigation, onCollapsibleNavigationChange,
}) {
  return <section className="panel theme-settings">
    <fieldset>
      <legend>Themes</legend>
      <p>Your selection applies immediately and is saved in this browser.</p>
      <div className="theme-options">
        {themeOptions.map(option => <label className="theme-option" key={option.id}>
          <input type="radio" name="erp-theme" value={option.id} checked={theme === option.id}
            onChange={() => onChange(option.id)} />
          <span className={'theme-preview theme-preview-' + option.id} aria-hidden="true"><i/><i/><i/></span>
          <strong>{option.name}</strong>
          <small>{option.description}</small>
        </label>)}
      </div>
    </fieldset>
    <div id="navigation-animations" className="appearance-setting">
      <div>
        <label htmlFor="erp-animations">Animations</label>
        <p id="erp-animations-help">Slide the sidebar highlight and fade between sections. Respects your device’s reduced motion setting.</p>
      </div>
      <input type="checkbox" role="switch" id="erp-animations" aria-describedby="erp-animations-help"
        checked={animations} onChange={event => onAnimationsChange(event.target.checked)} />
    </div>
    <div id="navigation-layout" className="appearance-setting">
      <div>
        <label htmlFor="erp-collapsible-navigation">Collapsible navigation</label>
        <p id="erp-collapsible-navigation-help">Keep blue icons visible in a slim rail. Hover or use the keyboard to expand it. On touch screens, use the navigation button.</p>
      </div>
      <input type="checkbox" role="switch" id="erp-collapsible-navigation" aria-describedby="erp-collapsible-navigation-help"
        checked={collapsibleNavigation} onChange={event => onCollapsibleNavigationChange(event.target.checked)} />
    </div>
  </section>
}
