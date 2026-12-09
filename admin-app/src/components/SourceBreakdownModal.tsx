import type { SourceBreakdownItem } from '@/api/dashboard';
import { createPortal } from 'react-dom';

interface Props {
  open: boolean;
  title: string;
  total: number;
  unit?: string;
  bySource?: SourceBreakdownItem[];
  onClose: () => void;
  /** 全屏节点；不传则挂 document.body */
  getContainer?: () => HTMLElement;
}

/**
 * 不用 antd Modal 门户：全屏时挂 body 的弹层不可见。
 * 改为 portal 到全屏容器（或 body）内的自绘遮罩。
 */
export default function SourceBreakdownModal({
  open,
  title,
  total,
  unit = '辆',
  bySource = [],
  onClose,
  getContainer,
}: Props) {
  if (!open) return null;

  const host = (() => {
    try {
      const el = getContainer?.();
      if (el) return el;
    } catch {
      // ignore
    }
    return document.fullscreenElement instanceof HTMLElement
      ? document.fullscreenElement
      : document.body;
  })();

  const panel = (
    <div
      className="dash-source-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={`${title} 来源明细`}
      onClick={onClose}
    >
      <div className="dash-source-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="dash-source-dialog__head">
          <strong>{title} · 来源明细</strong>
          <button type="button" className="dash-source-dialog__close" onClick={onClose} aria-label="关闭">
            ×
          </button>
        </div>
        <p className="dash-source-dialog__hint">
          汇总为「收车」与「议价」两个简道云应用数据之和。
        </p>
        <div className="dash-source-dialog__total">
          <span>合计</span>
          <b>
            {total.toLocaleString()}
            <small>{unit}</small>
          </b>
        </div>
        <div className="dash-source-dialog__list">
          {(bySource.length
            ? bySource
            : [
                { source: '收车', value: 0 },
                { source: '议价', value: 0 },
              ]
          ).map((item) => (
            <div key={item.source || item.code} className="dash-source-dialog__row">
              <div>
                <div className="name">
                  {item.source === '议价' || item.code === 'pricing'
                    ? '议价系统'
                    : item.source === '收车' || item.code === 'receipt'
                      ? '收车系统'
                      : `${item.source || '未知'}系统`}
                </div>
                <div className="sub">
                  {item.source === '议价' || item.code === 'pricing'
                    ? '汽车拆解_收车议价'
                    : '汽车拆解-收车'}
                </div>
              </div>
              <div
                className="val"
                style={{
                  color: item.source === '议价' || item.code === 'pricing' ? '#fa8c16' : '#00b894',
                }}
              >
                {(item.value ?? 0).toLocaleString()}
                <small>{unit}</small>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );

  return createPortal(panel, host);
}
