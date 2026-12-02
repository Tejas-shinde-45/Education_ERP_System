export const themeStorageKey = 'education-erp-theme'

const themeOptions = [
  { id: 'classic', name: 'Classic', description: 'Original dark blue and white.' },
  { id: 'wadia-blue', name: 'Wadia Blue & Yellow', description: 'Deep-blue navigation, sky-blue buttons and yellow selections.' },
]

export function initialTheme() {
  return localStorage.getItem(themeStorageKey) === 'wadia-blue' ? 'wadia-blue' : 'classic'
}

export default function ThemeSettings({ theme, onChange }) {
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
  </section>
}
