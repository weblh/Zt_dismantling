import { useMemo, useState, type ReactNode } from 'react';
import { Button, Checkbox, Input, Popover, Tooltip } from 'antd';
import { SearchOutlined, TableOutlined } from '@ant-design/icons';

export interface ColumnVisibilityField {
  key: string;
  label: string;
  /** 不可取消勾选（如关键固定列） */
  locked?: boolean;
  icon?: ReactNode;
}

export interface ColumnVisibilityPanelProps {
  fields: ColumnVisibilityField[];
  /** 当前隐藏的列 key */
  hiddenKeys: string[];
  onHiddenKeysChange: (hiddenKeys: string[]) => void;
  /** 触发按钮样式 */
  buttonText?: string;
  size?: 'small' | 'middle' | 'large';
}

function matchKeywords(label: string, query: string) {
  const parts = query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  if (!parts.length) return true;
  const hay = label.toLowerCase();
  return parts.every((p) => hay.includes(p));
}

/**
 * 简道云风格「显示字段」：工具栏按钮 + 可搜索勾选列显隐。
 */
export default function ColumnVisibilityPanel({
  fields,
  hiddenKeys,
  onHiddenKeysChange,
  buttonText,
  size = 'middle',
}: ColumnVisibilityPanelProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');

  const hiddenSet = useMemo(() => new Set(hiddenKeys), [hiddenKeys]);

  const filtered = useMemo(
    () => fields.filter((f) => matchKeywords(f.label, query)),
    [fields, query],
  );

  const visibleCount = fields.filter((f) => !hiddenSet.has(f.key)).length;
  const allVisible = fields.length > 0 && visibleCount === fields.length;
  const someVisible = visibleCount > 0 && !allVisible;

  const setVisible = (key: string, visible: boolean) => {
    const field = fields.find((f) => f.key === key);
    if (field?.locked && !visible) return;

    if (visible) {
      onHiddenKeysChange(hiddenKeys.filter((k) => k !== key));
      return;
    }
    // 至少保留一列可见
    const wouldRemain = fields.filter((f) => f.key !== key && !hiddenSet.has(f.key));
    if (wouldRemain.length === 0) return;
    if (!hiddenSet.has(key)) onHiddenKeysChange([...hiddenKeys, key]);
  };

  const toggleAll = (checked: boolean) => {
    if (checked) {
      onHiddenKeysChange([]);
      return;
    }
    // 全不选：保留第一个非 locked，其余隐藏
    const keep =
      fields.find((f) => f.locked)?.key || fields[0]?.key;
    if (!keep) {
      onHiddenKeysChange([]);
      return;
    }
    onHiddenKeysChange(fields.filter((f) => f.key !== keep).map((f) => f.key));
  };

  const content = (
    <div style={{ width: 280 }} onMouseDown={(e) => e.stopPropagation()}>
      <Input
        allowClear
        size="small"
        prefix={<SearchOutlined style={{ color: '#bfbfbf' }} />}
        placeholder="搜索 (多个关键词用空格隔开)"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        style={{ marginBottom: 10 }}
      />
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          padding: '4px 2px 8px',
          borderBottom: '1px solid #f0f0f0',
          marginBottom: 4,
        }}
      >
        <Checkbox
          indeterminate={someVisible}
          checked={allVisible}
          onChange={(e) => toggleAll(e.target.checked)}
        >
          全选
        </Checkbox>
        <span style={{ marginLeft: 'auto', color: '#8c8c8c', fontSize: 12 }}>
          {visibleCount}/{fields.length}
        </span>
      </div>
      <div style={{ maxHeight: 320, overflow: 'auto', paddingRight: 4 }}>
        {filtered.length === 0 ? (
          <div style={{ color: '#8c8c8c', padding: '12px 4px', fontSize: 13 }}>无匹配字段</div>
        ) : (
          filtered.map((f) => {
            const checked = !hiddenSet.has(f.key);
            return (
              <label
                key={f.key}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '6px 2px',
                  cursor: f.locked && checked ? 'default' : 'pointer',
                  userSelect: 'none',
                }}
              >
                <Checkbox
                  checked={checked}
                  disabled={f.locked && checked}
                  onChange={(e) => setVisible(f.key, e.target.checked)}
                />
                <span
                  style={{
                    width: 18,
                    height: 18,
                    borderRadius: 3,
                    background: '#f5f5f5',
                    color: '#8c8c8c',
                    fontSize: 11,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  {f.icon ?? 'T'}
                </span>
                <span style={{ fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {f.label}
                </span>
              </label>
            );
          })
        )}
      </div>
    </div>
  );

  const trigger = (
    <Button icon={<TableOutlined />} size={size}>
      {buttonText}
    </Button>
  );

  return (
    <Popover
      trigger="click"
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setQuery('');
      }}
      placement="bottomRight"
      arrow={false}
      content={content}
    >
      {buttonText ? (
        trigger
      ) : (
        <Tooltip title="显示字段">{trigger}</Tooltip>
      )}
    </Popover>
  );
}
