import { Component, type ReactNode } from 'react';

interface State { error: Error | null }
export default class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null };
  static getDerivedStateFromError(error: Error): State { return { error }; }
  render() {
    if (this.state.error) {
      return (
        <div className="fixed inset-0 flex items-center justify-center bg-[#807898] font-game">
          <div className="panel w-[460px] px-8 py-6 text-center">
            <h2 className="text-[26px] font-black text-bark mb-2">Ой! Что-то пошло не так</h2>
            <p className="text-[14px] font-bold text-bark/70 mb-4">{this.state.error.message}</p>
            <button className="btn btn-primary" onClick={() => window.location.reload()}>Перезапустить</button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
