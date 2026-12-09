import { useMemo, useState, type ReactNode } from 'react';
import { AutoComplete, Button, Checkbox, DatePicker, Input, Popover, Select, Space } from 'antd';
import { FilterOutlined, ReloadOutlined } from '@ant-design/icons';
import dayjs, { type Dayjs } from 'dayjs';
import {
  filterRowsByFieldConditions,
  formatDateRangeValue,
  parseDateRangeValue,
  type FieldFilterOp,
} from '@/utils/fieldFilterOps';

export interface FuzzySelectOption {
  label: string;
  value: string;
}

export interface FuzzyField {
  key: string;
  label: string;
  /**
   * 有选项时搜索区渲染可搜索下拉（输入即模糊过滤选项）。
   * 未声明时若传入 optionSource，会按该字段去重自动生成（低基数）。
   */
  options?: FuzzySelectOption[];
  /** 日期字段：用日期选择器，避免时分秒格式导致筛空 */
  inputType?: 'text' | 'date';
}

const META_FIELDS: FuzzyField[] = [
  { key: 'submitter', label: '提交人' },
  { key: 'submitTime', label: '提交时间', inputType: 'date' },
  { key: 'updateTime', label: '更新时间', inputType: 'date' },
];

/** 自动从数据生成下拉时的最大去重数量，超过则退回普通输入框 */
const AUTO_SELECT_MAX_UNIQUE = 80;

function normalize(value: unknown) {
  return String(value ?? '').toLowerCase().replace(/\s+/g, '');
}

function fuzzyIncludes(value: unknown, keyword: string) {
  const needle = normalize(keyword);
  if (!needle) return true;
  return normalize(value).includes(needle);
}

/** Select / 下拉：输入关键字模糊匹配 label 或 value */
export function fuzzySelectFilterOption(
  input: string,
  option?: { label?: ReactNode; value?: string | number | null },
) {
  const needle = normalize(input);
  if (!needle) return true;
  return (
    normalize(option?.label).includes(needle) ||
    normalize(option?.value).includes(needle)
  );
}

/**
 * 勾选字段后，用单个关键字在选中字段上做模糊匹配（任一字段命中即可）。
 * selectedFields 为空时，在除 id/key 外的全部字段上搜索。
 * valueLabels：字段值→展示文案映射，便于用「未结账」匹配 unsettled。
 */
export function filterBasicRows<T extends object>(
  rows: T[],
  keyword: string,
  selectedFields: string[] = [],
  valueLabels?: Record<string, Record<string, string>>,
): T[] {
  const needle = keyword.trim();
  if (!needle) return rows;
  return rows.filter((row) => {
    const record = row as Record<string, unknown>;
    const keys =
      selectedFields.length > 0
        ? selectedFields
        : Object.keys(record).filter((key) => key !== 'id' && key !== 'key');
    return keys.some((key) => fieldValueMatches(record[key], needle, valueLabels?.[key]));
  });
}

/** 从 FILTER_FIELDS 的 options 生成 value→label，供筛选精确匹配 */
export function valueLabelsFromFields(
  fields: FuzzyField[],
): Record<string, Record<string, string>> {
  const out: Record<string, Record<string, string>> = {};
  fields.forEach((f) => {
    if (!f.options?.length) return;
    out[f.key] = Object.fromEntries(f.options.map((o) => [o.value, o.label]));
  });
  return out;
}

/**
 * 分字段搜索：各字段条件同时满足（AND），空条件忽略。
 * 可选 fieldOps：表头条件筛选运算符；未传时等价于「包含」。
 */
export function filterBasicRowsByFieldValues<T extends object>(
  rows: T[],
  fieldValues: Record<string, string>,
  selectedFields: string[] = [],
  valueLabels?: Record<string, Record<string, string>>,
  fieldOps?: Record<string, FieldFilterOp>,
): T[] {
  if (fieldOps && Object.keys(fieldOps).length > 0) {
    return filterRowsByFieldConditions(
      rows,
      fieldValues,
      fieldOps,
      selectedFields,
      valueLabels,
    );
  }
  const keys = selectedFields.length > 0 ? selectedFields : Object.keys(fieldValues);
  const active = keys
    .map((key) => [key, (fieldValues[key] || '').trim()] as const)
    .filter(([, val]) => val.length > 0);
  if (!active.length) return rows;
  return rows.filter((row) => {
    const record = row as Record<string, unknown>;
    return active.every(([key, val]) =>
      fieldValueMatches(record[key], val, valueLabels?.[key]),
    );
  });
}

function extractDateKey(value: unknown): string | null {
  const s = String(value ?? '').trim();
  if (!s) return null;
  const m = s.match(/(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  if (/^\d{8}$/.test(s)) return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
  return null;
}

function fieldValueMatches(
  raw: unknown,
  keyword: string,
  labelMap?: Record<string, string>,
) {
  const rawStr = String(raw ?? '');
  const needle = normalize(keyword);
  if (!needle) return true;

  const rawDate = extractDateKey(raw);
  const needleDate = extractDateKey(keyword);
  if (rawDate && needleDate && rawDate === needleDate) return true;

  /**
   * 有 value↔label 映射时（如 settled/未结账）：
   * - 完整选中 value 或 label → 精确匹配（避免 unsettled 包含 settled 误伤）
   * - 部分输入 → 对展示文案 / 原始值做模糊包含
   */
  if (labelMap) {
    const byLabel = Object.entries(labelMap).find(
      ([, label]) => normalize(label) === needle,
    )?.[0];
    if (byLabel != null) {
      return (
        normalize(rawStr) === normalize(byLabel) ||
        normalize(rawStr) === needle
      );
    }
    const byValue = Object.keys(labelMap).find((k) => normalize(k) === needle);
    if (byValue != null) {
      return (
        normalize(rawStr) === normalize(byValue) ||
        normalize(labelMap[byValue] || '') === normalize(rawStr)
      );
    }
    const rowLabel = labelMap[rawStr];
    if (rowLabel && normalize(rowLabel).includes(needle)) return true;
    return normalize(rawStr).includes(needle);
  }

  return normalize(rawStr).includes(needle);
}

/** 从行数据提取某字段去重选项（可选 value→label） */
export function buildUniqueFieldOptions(
  rows: object[] | undefined,
  key: string,
  labelMap?: Record<string, string>,
  maxUnique = AUTO_SELECT_MAX_UNIQUE,
): FuzzySelectOption[] | null {
  if (!rows?.length) return null;
  const seen = new Set<string>();
  for (const row of rows) {
    const v = (row as Record<string, unknown>)[key];
    if (v == null || v === '') continue;
    seen.add(String(v));
    if (seen.size > maxUnique) return null;
  }
  if (seen.size === 0) return null;
  return [...seen]
    .sort((a, b) => a.localeCompare(b, 'zh-CN'))
    .map((value) => ({
      value,
      label: labelMap?.[value] ?? value,
    }));
}

interface BasicFuzzyFilterProps {
  fields: FuzzyField[];
  keyword: string;
  onKeywordChange: (value: string) => void;
  /** 勾选的列表字段 key；空数组表示未启用分字段搜索区 */
  selectedFields: string[];
  onSelectedFieldsChange: (fields: string[]) => void;
  /**
   * 分字段搜索值。与 onFieldValuesChange 同时传入时：
   * 确认筛选后，选中字段以独立输入框/下拉显示在搜索区。
   */
  fieldValues?: Record<string, string>;
  onFieldValuesChange?: (
    values:
      | Record<string, string>
      | ((prev: Record<string, string>) => Record<string, string>),
  ) => void;
  /**
   * 列表当前数据：用于无静态 options 的字段自动生成可搜索下拉（低基数）。
   */
  optionSource?: object[];
  /**
   * 字段值展示映射，如 { settlementStatus: { settled: '已结账', unsettled: '未结账' } }
   */
  valueLabels?: Record<string, Record<string, string>>;
  inputWidth?: number | string;
  fieldInputWidth?: number | string;
  /** 为 false 时不自动追加提交人/提交时间/更新时间 */
  includeMetaFields?: boolean;
  /** 传入后在筛选旁显示「刷新」按钮，用于重新查询列表 */
  onRefresh?: () => void;
  refreshLoading?: boolean;
}

/** 列表右上角：筛选勾选字段 → 搜索区展示对应输入框/可搜索下拉（或单关键字兜底） */
export default function BasicFuzzyFilter({
  fields,
  keyword,
  onKeywordChange,
  selectedFields,
  onSelectedFieldsChange,
  fieldValues,
  onFieldValuesChange,
  optionSource,
  valueLabels,
  inputWidth = 200,
  fieldInputWidth = 140,
  includeMetaFields = true,
  onRefresh,
  refreshLoading,
}: BasicFuzzyFilterProps) {
  const [open, setOpen] = useState(false);
  const [draftKeys, setDraftKeys] = useState<string[]>([]);
  const allFields = useMemo(
    () => (includeMetaFields ? [...fields, ...META_FIELDS] : fields),
    [fields, includeMetaFields],
  );
  const fieldMap = useMemo(
    () => Object.fromEntries(allFields.map((f) => [f.key, f])),
    [allFields],
  );
  const labelMap = useMemo(
    () => Object.fromEntries(allFields.map((f) => [f.key, f.label])),
    [allFields],
  );

  const autoOptionsByKey = useMemo(() => {
    const map: Record<string, FuzzySelectOption[]> = {};
    if (!optionSource?.length) return map;
    selectedFields.forEach((key) => {
      const field = fieldMap[key];
      if (field?.options?.length) return;
      const built = buildUniqueFieldOptions(
        optionSource,
        key,
        valueLabels?.[key],
      );
      if (built?.length) map[key] = built;
    });
    return map;
  }, [optionSource, selectedFields, fieldMap, valueLabels]);

  const perFieldMode =
    Boolean(onFieldValuesChange) && selectedFields.length > 0;

  const applySelected = (keys: string[]) => {
    onSelectedFieldsChange(keys);
    onFieldValuesChange?.((prev) => {
      const next: Record<string, string> = {};
      keys.forEach((key) => {
        next[key] = prev[key] || '';
      });
      return next;
    });
  };

  const renderFieldControl = (key: string) => {
    const field = fieldMap[key];
    const staticOptions = field?.options;
    const autoOptions = autoOptionsByKey[key];
    const placeholder = labelMap[key] || key;
    const value = (fieldValues || {})[key] || undefined;
    const width = fieldInputWidth;
    const setFieldValue = (next: string) => {
      // 函数式更新，多列输入框同时改值时不丢其它列条件
      onFieldValuesChange?.((prev) => ({
        ...prev,
        [key]: next,
      }));
    };

    if (field?.inputType === 'date') {
      const range = value ? parseDateRangeValue(value) : null;
      const rangeValue: [Dayjs, Dayjs] | null = range
        ? [dayjs(range.start), dayjs(range.end)]
        : value && dayjs(value).isValid()
          ? [dayjs(value), dayjs(value)]
          : null;
      return (
        <DatePicker.RangePicker
          key={key}
          placeholder={[`${placeholder}起`, `${placeholder}止`]}
          value={rangeValue}
          allowClear
          style={{ width: Math.max(Number(width) || 0, 240) || 240 }}
          format="YYYY-MM-DD"
          onChange={(dates) => {
            if (!dates?.[0] || !dates?.[1]) {
              setFieldValue('');
              return;
            }
            setFieldValue(
              formatDateRangeValue(
                dates[0].format('YYYY-MM-DD'),
                dates[1].format('YYYY-MM-DD'),
              ),
            );
          }}
        />
      );
    }

    // 显式枚举：可搜索 Select（必须选中选项；匹配走 valueLabels 精确逻辑）
    if (staticOptions?.length) {
      return (
        <Select
          key={key}
          placeholder={placeholder}
          value={value || undefined}
          allowClear
          showSearch
          optionFilterProp="label"
          filterOption={fuzzySelectFilterOption}
          options={staticOptions}
          style={{ width }}
          onChange={(next) => setFieldValue(next == null ? '' : String(next))}
        />
      );
    }

    // 从当前页数据自动生成：AutoComplete（可输入模糊筛数据，也可点选建议）
    // 不用 Select，避免「只能点选、且选项仅限当前页」导致筛空
    if (autoOptions?.length) {
      return (
        <AutoComplete
          key={key}
          placeholder={placeholder}
          value={value || ''}
          allowClear
          options={autoOptions}
          filterOption={fuzzySelectFilterOption}
          style={{ width }}
          onChange={(next) => setFieldValue(next == null ? '' : String(next))}
        />
      );
    }

    return (
      <Input
        key={key}
        placeholder={placeholder}
        value={(fieldValues || {})[key] || ''}
        allowClear
        style={{ width }}
        onChange={(e) => setFieldValue(e.target.value)}
      />
    );
  };

  return (
    <Space wrap style={{ width: inputWidth === '100%' ? '100%' : undefined }}>
      {perFieldMode
        ? selectedFields.map((key) => renderFieldControl(key))
        : (
            <Input
              placeholder="模糊搜索"
              value={keyword}
              allowClear
              style={{ width: inputWidth }}
              onChange={(e) => onKeywordChange(e.target.value)}
            />
          )}
      <Popover
        trigger="click"
        open={open}
        placement="bottomRight"
        onOpenChange={(next) => {
          setOpen(next);
          if (next) {
            setDraftKeys(
              selectedFields.length > 0
                ? [...selectedFields]
                : allFields.map((f) => f.key),
            );
          }
        }}
        content={(
          <div style={{ width: 260, maxHeight: 360, overflow: 'auto' }}>
            <div style={{ marginBottom: 8, color: '#666', fontSize: 13 }}>
              勾选字段后点确定，将在搜索区显示对应搜索框
            </div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                marginBottom: 8,
                paddingBottom: 8,
                borderBottom: '1px solid #f0f0f0',
              }}
            >
              <Checkbox
                indeterminate={draftKeys.length > 0 && draftKeys.length < allFields.length}
                checked={allFields.length > 0 && draftKeys.length === allFields.length}
                onChange={(e) => {
                  setDraftKeys(e.target.checked ? allFields.map((f) => f.key) : []);
                }}
              >
                全选
              </Checkbox>
              <span style={{ marginLeft: 'auto', color: '#8c8c8c', fontSize: 12 }}>
                {draftKeys.length}/{allFields.length}
              </span>
            </div>
            <Checkbox.Group
              style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
              value={draftKeys}
              options={allFields.map((f) => ({ label: f.label, value: f.key }))}
              onChange={(vals) => setDraftKeys(vals as string[])}
            />
            <Space style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 12 }}>
              <Button
                onClick={() => {
                  setDraftKeys([]);
                  applySelected([]);
                  onKeywordChange('');
                  setOpen(false);
                }}
              >
                清空
              </Button>
              <Button
                type="primary"
                onClick={() => {
                  if (onFieldValuesChange) {
                    // 分字段模式：勾选什么就在搜索区显示什么
                    applySelected(draftKeys);
                    if (draftKeys.length > 0) onKeywordChange('');
                  } else {
                    // 兼容旧用法：全选/不选 = 单关键字搜全部
                    const allSelected =
                      draftKeys.length === 0 || draftKeys.length === allFields.length;
                    onSelectedFieldsChange(allSelected ? [] : draftKeys);
                  }
                  setOpen(false);
                }}
              >
                确定
              </Button>
            </Space>
          </div>
        )}
      >
        <Button
          icon={<FilterOutlined />}
          style={{ background: '#52c41a', borderColor: '#52c41a', color: '#fff' }}
        >
          筛选
          {selectedFields.length > 0 ? `(${selectedFields.length})` : ''}
        </Button>
      </Popover>
      {onRefresh ? (
        <Button icon={<ReloadOutlined />} onClick={onRefresh} loading={refreshLoading}>
          刷新
        </Button>
      ) : null}
    </Space>
  );
}
