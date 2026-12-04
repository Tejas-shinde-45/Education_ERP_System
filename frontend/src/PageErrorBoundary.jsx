import { Component } from 'react'

export default class PageErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { error: null }
  }

  static getDerivedStateFromError(error) {
    return { error }
  }

  componentDidCatch(error, info) {
    console.error('Page rendering failed:', error, info.componentStack)
  }

  componentDidUpdate(previousProps) {
    if (this.state.error && previousProps.resetKey !== this.props.resetKey) {
      this.setState({ error: null })
    }
  }

  render() {
    if (this.state.error) {
      return (
        <section className="panel" role="alert" aria-live="assertive">
          <h2>This page could not be displayed</h2>
          <p>{this.state.error.message || 'An unexpected rendering error occurred.'}</p>
          <button className="button button-outline" onClick={() => this.setState({ error: null })}>
            Retry
          </button>
        </section>
      )
    }
    return this.props.children
  }
}
