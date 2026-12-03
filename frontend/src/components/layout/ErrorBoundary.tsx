import { Component, type ErrorInfo, type ReactNode } from "react";
import { AlertTriangle } from "lucide-react";

interface Props {
  children: ReactNode;
  /** When this changes (e.g. the route), the boundary resets. */
  resetKey?: string;
}

interface State {
  error: Error | null;
}

/** Keeps one broken screen from blanking the whole app. */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error("Unhandled UI error", error, info.componentStack);
  }

  componentDidUpdate(prev: Props): void {
    if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null });
  }

  render(): ReactNode {
    if (!this.state.error) return this.props.children;
    return (
      <div role="alert" className="mx-auto max-w-lg rounded-xl bg-white p-8 text-center ring-1 ring-slate-200">
        <AlertTriangle className="mx-auto size-8 text-status-serious" />
        <h2 className="mt-3 text-lg font-semibold">This page hit a problem</h2>
        <p className="mt-1 text-sm text-slate-500">{this.state.error.message}</p>
        <button
          type="button"
          onClick={() => this.setState({ error: null })}
          className="mt-5 text-sm font-medium text-brand-600 hover:text-brand-700"
        >
          Try again
        </button>
      </div>
    );
  }
}
