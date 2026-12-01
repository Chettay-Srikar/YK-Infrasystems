import { Component, type ErrorInfo, type ReactNode } from 'react'

interface ErrorBoundaryProps {
  children: ReactNode
  scope?: 'app' | 'route'
  resetKey?: string
}

interface ErrorBoundaryState {
  hasError: boolean
  isChunkError: boolean
}

function isDynamicImportError(error: Error): boolean {
  const msg = (error.message || '').toLowerCase()
  return (
    msg.includes('failed to fetch dynamically imported module') ||
    msg.includes('loading chunk') ||
    msg.includes('importing a module script failed') ||
    error.name === 'ChunkLoadError'
  )
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props)
    this.state = { hasError: false, isChunkError: false }
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      isChunkError: isDynamicImportError(error),
    }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // Log sanitized diagnostic info for developers without rendering internals to the UI
    console.error(`[ErrorBoundary:${this.props.scope ?? 'route'}]`, {
      name: error.name,
      message: error.message,
      componentStack: info.componentStack?.split('\n').slice(0, 6).join('\n'),
    })
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, isChunkError: false })
    }
  }

  handleRetry = () => {
    if (this.state.isChunkError) {
      window.location.reload()
      return
    }
    this.setState({ hasError: false, isChunkError: false })
  }

  handleGoBack = () => {
    this.setState({ hasError: false, isChunkError: false })
    if (window.history.length > 1) {
      window.history.back()
    } else {
      window.location.assign('/')
    }
  }

  handleGoHome = () => {
    this.setState({ hasError: false, isChunkError: false })
    window.location.assign('/')
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children
    }

    const isAppScope = this.props.scope === 'app'

    return (
      <div
        role="alert"
        className={
          isAppScope
            ? 'min-h-screen flex items-center justify-center bg-slate-50 p-6'
            : 'rounded-lg border border-red-200 bg-white p-8 my-4 max-w-xl mx-auto'
        }
      >
        <div className="w-full max-w-md mx-auto text-center space-y-4">
          <div className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-red-50 border border-red-200 text-red-700 font-semibold text-base">
            !
          </div>
          <div className="space-y-1">
            <h2 className="text-lg font-semibold text-slate-900">
              {this.state.isChunkError
                ? 'Unable to Load Page Module'
                : 'Something Went Wrong'}
            </h2>
            <p className="text-sm text-slate-600">
              {this.state.isChunkError
                ? 'A network interruption or application update prevented this page from loading. Reload to continue.'
                : 'An unexpected error occurred while rendering this section. Your saved data is unaffected.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
            <button
              type="button"
              onClick={this.handleRetry}
              className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 cursor-pointer"
            >
              {this.state.isChunkError ? 'Reload Application' : 'Try Again'}
            </button>
            <button
              type="button"
              onClick={this.handleGoBack}
              className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Go Back
            </button>
            <button
              type="button"
              onClick={this.handleGoHome}
              className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Return to Dashboard
            </button>
          </div>
        </div>
      </div>
    )
  }
}
