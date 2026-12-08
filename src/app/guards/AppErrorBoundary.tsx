import React from 'react';
import { Result, Button } from 'antd';

export class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; error: unknown }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: unknown) {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error('[AppErrorBoundary] Uncaught Error:', error, errorInfo);
  }

  render() {
    // Lỗi crash runtime (lỗi render/API không bắt) → mẫu Error500 chung.
    // Boundary nằm ngoài Router nên dùng window.location, không dùng navigate.
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4">
          <Result
            status="500"
            title="500"
            subTitle="Xin lỗi, có lỗi xảy ra từ phía máy chủ."
            extra={[
              <Button
                key="home"
                type="primary"
                onClick={() => {
                  window.location.href = '/';
                }}
              >
                Quay lại trang chủ
              </Button>,
              <Button key="retry" onClick={() => window.location.reload()}>
                Thử lại
              </Button>,
            ]}
          />
        </div>
      );
    }
    return this.props.children;
  }
}
