import { Component, type ErrorInfo, type ReactNode } from 'react';
import { RotateCcw, ShieldAlert } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    message: '',
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Terjadi kesalahan tampilan pada meja.',
    };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {
    // Handled cleanly via fallback UI
  }

  handleRecover = () => {
    this.setState({ hasError: false, message: '' });
  };

  handleHardReload = () => {
    window.location.reload();
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-[100dvh] w-full bg-[#140d09] text-[#f2ece0] flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-2xl border border-[#5c2c28] bg-[#1a110c] p-6 shadow-2xl space-y-4">
          <div className="flex items-center gap-2.5 text-[#f0b4ae]">
            <ShieldAlert className="w-6 h-6 shrink-0" aria-hidden="true" />
            <h1 className="font-display text-lg font-extrabold">
              Meja Mengalami Gangguan Sementara
            </h1>
          </div>
          <p className="text-xs text-[#ddd4c4] leading-relaxed">
            {this.state.message}
          </p>
          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={this.handleRecover}
              className="min-h-[44px] flex-1 inline-flex items-center justify-center gap-2 rounded-lg bg-[#c69032] px-4 py-2 text-xs font-extrabold text-[#1a110b] hover:bg-[#d49e3f] cursor-pointer"
            >
              Coba Lanjutkan
            </button>
            <button
              type="button"
              onClick={this.handleHardReload}
              className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#442d1f] bg-[#261912] px-4 py-2 text-xs font-semibold text-[#ede5d4] hover:bg-[#332219] cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              Muat Ulang
            </button>
          </div>
        </div>
      </div>
    );
  }
}
