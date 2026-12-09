import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { DownOutlined, SearchOutlined } from '@ant-design/icons';
import { Drawer, Empty, Input, Spin } from 'antd';
import './mobile-search-select.css';

export type MobileSearchSelectOption = {
  value: string | number;
  label: ReactNode;
  disabled?: boolean;
  /** 供搜索匹配的纯文本；未传时尽量从 label 提取 */
  searchText?: string;
};

export type MobileSearchSelectProps = {
  value?: string | number | null;
  onChange?: (value: string | number | undefined) => void;
  options?: MobileSearchSelectOption[];
  placeholder?: string;
  allowClear?: boolean;
  disabled?: boolean;
  showSearch?: boolean;
  loading?: boolean;
  className?: string;
  style?: CSSProperties;
  /** 打开/关闭面板时回调（可用于刷新选项） */
  onOpenChange?: (open: boolean) => void;
  /** 搜索框变更（可用于远程补全） */
  onSearch?: (keyword: string) => void;
  /** 无匹配时的文案 */
  notFoundContent?: ReactNode;
  /** 面板标题，可选 */
  title?: string;
};

function optionSearchText(opt: MobileSearchSelectOption): string {
  if (opt.searchText) return opt.searchText;
  if (typeof opt.label === 'string' || typeof opt.label === 'number') return String(opt.label);
  return String(opt.value ?? '');
}

/** H5 / 移动端：底部上滑搜索选择（清空 + 搜索 + 单选列表） */
export default function MobileSearchSelect({
  value,
  onChange,
  options = [],
  placeholder = '请选择',
  allowClear = true,
  disabled = false,
  showSearch = true,
  loading = false,
  className,
  style,
  onOpenChange,
  onSearch,
  notFoundContent,
  title,
}: MobileSearchSelectProps) {
  const [open, setOpen] = useState(false);
  const [keyword, setKeyword] = useState('');

  useEffect(() => {
    if (!open) setKeyword('');
  }, [open]);

  const selected = useMemo(
    () => options.find((o) => String(o.value) === String(value ?? '')),
    [options, value],
  );

  const filtered = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    if (!kw) return options;
    return options.filter((o) => {
      const text = `${optionSearchText(o)} ${o.value}`.toLowerCase();
      return text.includes(kw);
    });
  }, [options, keyword]);

  const setOpenSafe = (next: boolean) => {
    if (disabled && next) return;
    setOpen(next);
    onOpenChange?.(next);
  };

  const handlePick = (opt: MobileSearchSelectOption) => {
    if (opt.disabled) return;
    onChange?.(opt.value);
    setOpenSafe(false);
  };

  const handleClear = () => {
    onChange?.(undefined);
    setOpenSafe(false);
  };

  const display =
    selected?.label ??
    (value != null && value !== '' ? String(value) : null);

  return (
    <>
      <button
        type="button"
        className={`mss-trigger${disabled ? ' is-disabled' : ''}${className ? ` ${className}` : ''}`}
        style={style}
        disabled={disabled}
        onClick={() => setOpenSafe(true)}
      >
        <span className={`mss-trigger__text${display == null ? ' is-placeholder' : ''}`}>
          {display ?? placeholder}
        </span>
        <DownOutlined className="mss-trigger__arrow" />
      </button>

      <Drawer
        open={open}
        onClose={() => setOpenSafe(false)}
        placement="bottom"
        size="70vh"
        closable={false}
        title={null}
        className="mss-drawer"
        styles={{
          body: { padding: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' },
          header: { display: 'none' },
        }}
        destroyOnHidden
      >
        <div className="mss-sheet">
          <div className="mss-sheet__bar">
            {allowClear ? (
              <button type="button" className="mss-sheet__clear" onClick={handleClear}>
                清空
              </button>
            ) : (
              <span />
            )}
            {title ? <span className="mss-sheet__title">{title}</span> : <span />}
            <button type="button" className="mss-sheet__close" onClick={() => setOpenSafe(false)}>
              关闭
            </button>
          </div>

          {showSearch ? (
            <div className="mss-sheet__search">
              <Input
                allowClear
                value={keyword}
                onChange={(e) => {
                  const next = e.target.value;
                  setKeyword(next);
                  onSearch?.(next);
                }}
                placeholder="搜索"
                prefix={<SearchOutlined style={{ color: '#bfbfbf' }} />}
                className="mss-sheet__search-input"
              />
            </div>
          ) : null}

          <div className="mss-sheet__list">
            {loading ? (
              <div className="mss-sheet__empty">
                <Spin />
              </div>
            ) : filtered.length === 0 ? (
              <div className="mss-sheet__empty">
                {notFoundContent ?? <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无数据" />}
              </div>
            ) : (
              filtered.map((opt) => {
                const checked = String(opt.value) === String(value ?? '');
                return (
                  <button
                    key={String(opt.value)}
                    type="button"
                    disabled={opt.disabled}
                    className={`mss-option${checked ? ' is-active' : ''}${opt.disabled ? ' is-disabled' : ''}`}
                    onClick={() => handlePick(opt)}
                  >
                    <span className={`mss-option__radio${checked ? ' is-checked' : ''}`} />
                    <span className="mss-option__label">{opt.label}</span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      </Drawer>
    </>
  );
}
