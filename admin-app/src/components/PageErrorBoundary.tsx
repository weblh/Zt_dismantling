import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Button, Result } from 'antd';

type Props = {
  children: ReactNode;
  title?: string;
};

type State = {
  error: Error | null;
};

/** 捕获页面渲染异常，避免整页白屏只剩备案号 */
export default class PageErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[PageErrorBoundary]', error, info.componentStack);
  }

  private handleRetry = () => {
    this.setState({ error: null });
  };

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;

    return (
      <div className="page-container" style={{ background: '#fff', minHeight: 360 }}>
        <Result
          status="error"
          title={this.props.title || '页面渲染失败'}
          subTitle={error.message || '请刷新重试；若反复出现请查看控制台报错'}
          extra={
            <Button type="primary" onClick={this.handleRetry}>
              重试
            </Button>
          }
        />
      </div>
    );
  }
}
