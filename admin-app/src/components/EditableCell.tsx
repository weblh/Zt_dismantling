import { useEffect, useRef, useState } from 'react';
import { Input, InputNumber, Select, Spin } from 'antd';

export type InlineEditType = 'text' | 'number' | 'select';

export interface EditableCellProps {
  value: unknown;
  type?: InlineEditType;
  options?: { label: string; value: string | number }[];
  /** 非编辑态展示；默认 String(value) */
  display?: React.ReactNode;
  onSave: (next: unknown) => Promise<void> | void;
  disabled?: boolean;
  /** number 精度 */
  precision?: number;
  /**
   * 清空数字时写入的值；默认 0。
   * 业务结账扣除项可传 null，避免删空后显示成 0。
   */
  emptyNumberValue?: number | null;
}

/** 单击单元格进入编辑，失焦/回车保存，Esc 取消 */
export default function EditableCell({
  value,
  type = 'text',
  options,
  display,
  onSave,
  disabled,
  precision = 2,
  emptyNumberValue = 0,
}: EditableCellProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<unknown>(value);
  const [saving, setSaving] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!editing) setDraft(value);
  }, [value, editing]);

  useEffect(() => {
    if (!editing) return;
    const input = wrapRef.current?.querySelector('input');
    input?.focus();
    input?.select?.();
  }, [editing]);

  if (disabled) {
    return <>{display ?? (value == null || value === '' ? '' : String(value))}</>;
  }

  const commit = async () => {
    if (saving) return;
    const prev = value;
    const next =
      type === 'number'
        ? draft == null || draft === ''
          ? emptyNumberValue
          : Number(draft)
        : draft;
    if (String(prev ?? '') === String(next ?? '')) {
      setEditing(false);
      return;
    }
    setSaving(true);
    try {
      await onSave(next);
      setEditing(false);
    } catch {
      setDraft(prev);
    } finally {
      setSaving(false);
    }
  };

  const cancel = () => {
    setDraft(value);
    setEditing(false);
  };

  if (!editing) {
    return (
      <div
        role="button"
        tabIndex={0}
        onClick={() => setEditing(true)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') setEditing(true);
        }}
        style={{
          cursor: 'pointer',
          minHeight: 22,
          padding: '0 4px',
          margin: '0 -4px',
          borderRadius: 4,
        }}
        title="点击编辑"
      >
        {display ?? (value == null || value === '' ? <span style={{ color: '#bbb' }}>—</span> : String(value))}
      </div>
    );
  }

  return (
    <div ref={wrapRef} style={{ minWidth: 72 }}>
      <Spin spinning={saving} size="small">
        {type === 'number' ? (
          <InputNumber
            size="small"
            value={draft as number | null}
            precision={precision}
            style={{ width: '100%' }}
            onChange={(v) => setDraft(v)}
            onBlur={() => {
              void commit();
            }}
            onPressEnter={() => {
              void commit();
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                cancel();
              }
            }}
          />
        ) : type === 'select' ? (
          <Select
            size="small"
            autoFocus
            defaultOpen
            showSearch
            optionFilterProp="label"
            filterOption={(input, option) => {
              const needle = String(input ?? '').toLowerCase().replace(/\s+/g, '');
              if (!needle) return true;
              const label = String(option?.label ?? '').toLowerCase().replace(/\s+/g, '');
              const val = String(option?.value ?? '').toLowerCase().replace(/\s+/g, '');
              return label.includes(needle) || val.includes(needle);
            }}
            value={draft as string | number}
            options={options}
            style={{ width: '100%' }}
            onChange={(v) => {
              setDraft(v);
              void (async () => {
                if (saving) return;
                if (String(value ?? '') === String(v ?? '')) {
                  setEditing(false);
                  return;
                }
                setSaving(true);
                try {
                  await onSave(v);
                  setEditing(false);
                } catch {
                  setDraft(value);
                } finally {
                  setSaving(false);
                }
              })();
            }}
            onBlur={() => {
              if (!saving) setEditing(false);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                cancel();
              }
            }}
          />
        ) : (
          <Input
            size="small"
            value={String(draft ?? '')}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={() => {
              void commit();
            }}
            onPressEnter={() => {
              void commit();
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                cancel();
              }
            }}
          />
        )}
      </Spin>
    </div>
  );
}
