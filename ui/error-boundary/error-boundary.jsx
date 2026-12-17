import { Component, createRef } from "react"
import { cn } from "../../lib/cn.js"
import { Alert, AlertTitle, AlertDescription } from "../alert/alert.jsx"
import { Button } from "../button/button.jsx"

const describeError = () => "An unexpected error occurred."

const toError = (value) => {
  if (value instanceof Error) return value
  try {
    return new Error(typeof value?.message === "string" ? value.message : String(value), { cause: value })
  } catch {
    return new Error(Object.prototype.toString.call(value), { cause: value })
  }
}

export class ErrorBoundary extends Component {
  state = { caught: false, error: null, retrying: false, failed: null }
  attempt = 0
  busy = false
  refocus = false
  actions = createRef()

  static getDerivedStateFromError(error) {
    return { caught: true, error }
  }

  componentDidUpdate(prevProps, prevState) {
    if (this.state.caught && prevState.caught && !Object.is(prevProps.resetKey, this.props.resetKey)) return this.reset()
    if (!this.refocus) return
    this.refocus = false
    if (this.state.caught) this.actions.current?.querySelector(".error-boundary-retry")?.focus()
  }

  reset = () => {
    this.attempt++
    this.busy = false
    this.refocus = !!this.actions.current?.contains(document.activeElement)
    this.setState({ caught: false, error: null, retrying: false, failed: null })
  }

  retry = async () => {
    if (this.busy) return
    this.busy = true
    const attempt = ++this.attempt
    this.setState({ retrying: true, failed: null })
    try {
      await this.props.onRetry?.()
    } catch (error) {
      if (attempt !== this.attempt) return
      this.busy = false
      this.setState({ retrying: false, failed: { error } })
      return
    }
    if (attempt === this.attempt) this.reset()
  }

  render() {
    const { children, name, resetKey, onRetry, describe = describeError, className, ...props } = this.props
    const { caught, error, retrying, failed } = this.state
    if (!caught) return children
    return (
      <Alert
        variant="destructive"
        className={cn("error-boundary", className)}
        {...props}
        data-state={retrying ? "retrying" : "error"}
      >
        <AlertTitle>{name ? `${name} stopped working` : "Something went wrong"}</AlertTitle>
        <AlertDescription>
          <p className="error-boundary-message">{describe(toError(error))}</p>
          {failed && <p className="error-boundary-retry-error">Retry failed: {describe(toError(failed.error))}</p>}
        </AlertDescription>
        <div className="error-boundary-actions" ref={this.actions}>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="error-boundary-retry"
            aria-disabled={retrying || undefined}
            onClick={this.retry}
          >
            Try again
          </Button>
        </div>
      </Alert>
    )
  }
}
