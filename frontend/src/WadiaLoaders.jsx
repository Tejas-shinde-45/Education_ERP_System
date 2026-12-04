const logo = import.meta.env.BASE_URL + 'images/wadia-logo.png'

function LoaderContent({ message, size }) {
  return (
    <div className="wadia-loader-content" aria-hidden="true">
      <img src={logo} width={size} height={size} alt="" />
      {message && <span>{message}</span>}
    </div>
  )
}

export function WadiaPageLoader() {
  return (
    <div className="wadia-page-loader" role="status" aria-live="polite" aria-busy="true" aria-label="MES Wadia College ERP loading">
      <LoaderContent size={224} />
    </div>
  )
}

export function WadiaSectionLoader({ height = '10rem', message = 'Loading' }) {
  return (
    <div
      className="wadia-section-loader"
      style={{ minHeight: height }}
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-label={message}
    >
      <LoaderContent size={48} message={message} />
    </div>
  )
}
