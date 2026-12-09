import { useMemo, useState, type ReactNode } from 'react';
import {
  AutoComplete,
  Button,
  DatePicker,
  Divider,
  Input,
  InputNumber,
  Popover,
  Select,
  Space,
} from 'antd';
import {
  ArrowDownOutlined,
  ArrowUpOutlined,
  EyeInvisibleOutlined,
  FilterOutlined,
  FolderOutlined,
  LockOutlined,
  UnlockOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import {
  DATE_FIELD_FILTER_OP_OPTIONS,
  DATE_RANGE_SEP,
  DEFAULT_DATE_FIELD_FILTER_OP,
  DEFAULT_ENUM_FIELD_FILTER_OP,
  DEFAULT_FIELD_FILTER_OP,
  ENUM_FIELD_FILTER_OP_OPTIONS,
  FIELD_FILTER_OP_OPTIONS,
  NUMBER_FIELD_FILTER_OP_OPTIONS,
  formatDateRangeValue,
  formatNumberRangeValue,
  isNumberColumnKey,
  parseDateRangeValue,
  parseNumberRangeValue,
  type FieldFilterOp,
} from '@/utils/fieldFilterOps';
import { fuzzySelectFilterOption, type FuzzySelectOption } from '@/components/BasicFuzzyFilter';
import type { Dayjs } from 'dayjs';

function isDateColumnKey(key: string) {
  return /date|time|日期|时间/i.test(key);
}

function parseDraftDateRange(value: string): [Dayjs, Dayjs] | null {
  const range = parseDateRangeValue(value);
  if (range) {
    const start = dayjs(range.start);
    const end = dayjs(range.end);
    if (start.isValid() && end.isValid()) return [start, end];
  }
  const one = value.trim();
  if (one && dayjs(one).isValid()) {
    const d = dayjs(one);
    return [d, d];
  }
  return null;
}

export type HeaderSortOrder = 'ascend' | 'descend' | null;

export interface HeaderColumnMenuProps {
  columnKey: string;
  title: ReactNode;
  /** 当前是否已有筛选条件（高亮漏斗） */
  filtered?: boolean;
  filterValue?: string;
  filterOp?: FieldFilterOp;
  onApplyFilter?: (payload: { op: FieldFilterOp; value: string }) => void;
  onClearFilter?: () => void;
  sortOrder?: HeaderSortOrder;
  /** 多列排序时的优先级（从 1 开始），用于表头角标 */
  sortIndex?: number | null;
  onSort?: (order: HeaderSortOrder) => void;
  frozen?: boolean;
  onToggleFreeze?: () => void;
  onHide?: () => void;
  grouped?: boolean;
  onToggleGroup?: () => void;
  /** 下拉建议（枚举或当前页去重） */
  options?: FuzzySelectOption[];
  /**
   * select：固定枚举（结账情况等）用下拉点选，展示中文 label；
   * autocomplete：可输入模糊（默认，适合业务员等）。
   */
  filterSelectMode?: 'select' | 'autocomplete';
  /** 为 false 时不展示筛选区（如操作列） */
  enableFilter?: boolean;
}

const menuItemStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  padding: '6px 10px',
  cursor: 'pointer',
  borderRadius: 4,
  userSelect: 'none',
  fontSize: 13,
  lineHeight: 1.4,
};

function MenuRow({
  icon,
  label,
  active,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  active?: boolean;
  onClick?: () => void;
}) {
  return (
    <div
      role="button"
      tabIndex={0}
      style={{
        ...menuItemStyle,
        background: active ? 'rgba(0, 180, 190, 0.12)' : undefined,
        color: active ? '#08979c' : 'rgba(0,0,0,0.88)',
      }}
      onClick={onClick}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') onClick?.();
      }}
      onMouseEnter={(e) => {
        if (!active) e.currentTarget.style.background = 'rgba(0,0,0,0.04)';
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.background = active ? 'rgba(0, 180, 190, 0.12)' : '';
      }}
    >
      <span style={{ width: 16, display: 'inline-flex', justifyContent: 'center' }}>{icon}</span>
      <span>{label}</span>
    </div>
  );
}

/**
 * 简道云风格列头菜单：排序 / 冻结 / 隐藏 / 分组 / 条件筛选。
 * 作为列 title 使用，点击标题打开面板。
 */
export default function HeaderColumnMenu({
  columnKey,
  title,
  filtered = false,
  filterValue = '',
  filterOp = DEFAULT_FIELD_FILTER_OP,
  onApplyFilter,
  onClearFilter,
  sortOrder = null,
  sortIndex = null,
  onSort,
  frozen = false,
  onToggleFreeze,
  onHide,
  grouped = false,
  onToggleGroup,
  options,
  filterSelectMode = 'autocomplete',
  enableFilter = true,
}: HeaderColumnMenuProps) {
  const isDateCol = isDateColumnKey(columnKey);
  const isNumberCol = isNumberColumnKey(columnKey);
  const isEnumSelect = filterSelectMode === 'select' && Boolean(options?.length);
  const [open, setOpen] = useState(false);
  const [draftOp, setDraftOp] = useState<FieldFilterOp>(() => {
    if (isDateCol && (!filterOp || filterOp === 'contains')) {
      return DEFAULT_DATE_FIELD_FILTER_OP;
    }
    if (isEnumSelect && (!filterOp || filterOp === 'contains')) {
      return DEFAULT_ENUM_FIELD_FILTER_OP;
    }
    return filterOp;
  });
  const [draftValue, setDraftValue] = useState(filterValue);

  const needsValue = draftOp !== 'empty' && draftOp !== 'notEmpty';
  const useRangePicker = isDateCol && (draftOp === 'between' || draftOp === 'contains');
  const useNumberRange = isNumberCol && draftOp === 'between';
  const numberRange = useNumberRange ? parseNumberRangeValue(draftValue) : null;
  const filterOpOptions = isDateCol
    ? DATE_FIELD_FILTER_OP_OPTIONS
    : isNumberCol
      ? NUMBER_FIELD_FILTER_OP_OPTIONS
      : isEnumSelect
        ? ENUM_FIELD_FILTER_OP_OPTIONS
        : FIELD_FILTER_OP_OPTIONS;

  const content = useMemo(
    () => (
      <div
        style={{ width: useRangePicker || useNumberRange ? 320 : 260 }}
        onMouseDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
      >
        <MenuRow
          icon={<ArrowUpOutlined />}
          label="升序"
          active={sortOrder === 'ascend'}
          onClick={() => {
            onSort?.(sortOrder === 'ascend' ? null : 'ascend');
            setOpen(false);
          }}
        />
        <MenuRow
          icon={<ArrowDownOutlined />}
          label="降序"
          active={sortOrder === 'descend'}
          onClick={() => {
            onSort?.(sortOrder === 'descend' ? null : 'descend');
            setOpen(false);
          }}
        />
        {onToggleFreeze ? (
          <MenuRow
            icon={frozen ? <UnlockOutlined /> : <LockOutlined />}
            label={frozen ? '取消冻结' : '冻结列'}
            active={frozen}
            onClick={() => {
              onToggleFreeze();
              setOpen(false);
            }}
          />
        ) : null}
        {onHide ? (
          <MenuRow
            icon={<EyeInvisibleOutlined />}
            label="隐藏此列"
            onClick={() => {
              onHide();
              setOpen(false);
            }}
          />
        ) : null}
        {onToggleGroup ? (
          <MenuRow
            icon={<FolderOutlined />}
            label={grouped ? '取消分组' : '按此字段分组'}
            active={grouped}
            onClick={() => {
              onToggleGroup();
              setOpen(false);
            }}
          />
        ) : null}

        {enableFilter && onApplyFilter ? (
          <>
            <Divider style={{ margin: '8px 0' }} />
            <div style={{ padding: '0 10px 8px' }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  marginBottom: 8,
                  fontSize: 13,
                }}
              >
                <FilterOutlined style={{ color: filtered ? '#08979c' : undefined }} />
                <span>筛选</span>
                <Select
                  size="small"
                  value={draftOp}
                  options={filterOpOptions}
                  style={{ flex: 1, minWidth: 0 }}
                  popupMatchSelectWidth={false}
                  onChange={(v) => {
                    setDraftOp(v);
                    // 切到「等于」时，区间值收成起始日，避免语义混乱
                    if (v === 'eq') {
                      const range = parseDateRangeValue(draftValue);
                      if (range) setDraftValue(range.start);
                    }
                  }}
                />
              </div>
              {needsValue ? (
                useRangePicker ? (
                  <DatePicker.RangePicker
                    size="small"
                    value={parseDraftDateRange(draftValue)}
                    allowClear
                    style={{ width: '100%', marginBottom: 8 }}
                    format="YYYY-MM-DD"
                    placeholder={['开始日期', '结束日期']}
                    onChange={(dates) => {
                      if (!dates?.[0] || !dates?.[1]) {
                        setDraftValue('');
                        return;
                      }
                      setDraftValue(
                        formatDateRangeValue(
                          dates[0].format('YYYY-MM-DD'),
                          dates[1].format('YYYY-MM-DD'),
                        ),
                      );
                      if (draftOp !== 'between') setDraftOp('between');
                    }}
                  />
                ) : useNumberRange ? (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      marginBottom: 8,
                    }}
                  >
                    <InputNumber
                      size="small"
                      value={numberRange?.gt ?? null}
                      placeholder="大于"
                      addonBefore=">"
                      controls={false}
                      style={{ flex: 1, minWidth: 0 }}
                      onChange={(v) => {
                        const gt = typeof v === 'number' && Number.isFinite(v) ? v : null;
                        const lt = numberRange?.lt ?? null;
                        setDraftValue(formatNumberRangeValue(gt, lt));
                      }}
                    />
                    <InputNumber
                      size="small"
                      value={numberRange?.lt ?? null}
                      placeholder="小于"
                      addonBefore="<"
                      controls={false}
                      style={{ flex: 1, minWidth: 0 }}
                      onChange={(v) => {
                        const lt = typeof v === 'number' && Number.isFinite(v) ? v : null;
                        const gt = numberRange?.gt ?? null;
                        setDraftValue(formatNumberRangeValue(gt, lt));
                      }}
                    />
                  </div>
                ) : isDateCol ? (
                  <DatePicker
                    size="small"
                    value={
                      draftValue
                        ? dayjs(
                            parseDateRangeValue(draftValue)?.start
                              || draftValue.split(DATE_RANGE_SEP)[0],
                          )
                        : null
                    }
                    allowClear
                    style={{ width: '100%', marginBottom: 8 }}
                    format="YYYY-MM-DD"
                    placeholder="选择日期"
                    onChange={(d) => setDraftValue(d ? d.format('YYYY-MM-DD') : '')}
                  />
                ) : isEnumSelect && options?.length ? (
                  <Select
                    size="small"
                    value={draftValue || undefined}
                    options={options}
                    allowClear
                    showSearch
                    optionFilterProp="label"
                    filterOption={fuzzySelectFilterOption}
                    placeholder="请选择"
                    style={{ width: '100%', marginBottom: 8 }}
                    onChange={(v) => {
                      setDraftValue(v == null ? '' : String(v));
                      if (draftOp === 'contains' || draftOp === DEFAULT_FIELD_FILTER_OP) {
                        setDraftOp(DEFAULT_ENUM_FIELD_FILTER_OP);
                      }
                    }}
                  />
                ) : options?.length ? (
                  <AutoComplete
                    size="small"
                    value={draftValue}
                    options={options}
                    allowClear
                    filterOption={fuzzySelectFilterOption}
                    placeholder="输入或选择"
                    style={{ width: '100%', marginBottom: 8 }}
                    onChange={(v) => setDraftValue(v ?? '')}
                  />
                ) : (
                  <Input
                    size="small"
                    value={draftValue}
                    allowClear
                    placeholder={
                      draftOp === 'eqAny' || draftOp === 'neAny'
                        ? '多个值用逗号分隔'
                        : '输入筛选值'
                    }
                    style={{ marginBottom: 8 }}
                    onChange={(e) => setDraftValue(e.target.value)}
                    onPressEnter={() => {
                      onApplyFilter({ op: draftOp, value: draftValue.trim() });
                      setOpen(false);
                    }}
                  />
                )
              ) : null}
              <Space style={{ width: '100%', justifyContent: 'flex-end' }}>
                <Button
                  size="small"
                  onClick={() => {
                    setDraftValue('');
                    setDraftOp(
                      isDateCol
                        ? DEFAULT_DATE_FIELD_FILTER_OP
                        : isEnumSelect
                          ? DEFAULT_ENUM_FIELD_FILTER_OP
                          : DEFAULT_FIELD_FILTER_OP,
                    );
                    onClearFilter?.();
                    setOpen(false);
                  }}
                >
                  清除
                </Button>
                <Button
                  type="primary"
                  size="small"
                  onClick={() => {
                    let op: FieldFilterOp =
                      (useRangePicker && parseDateRangeValue(draftValue)) ||
                      (useNumberRange && parseNumberRangeValue(draftValue))
                        ? 'between'
                        : draftOp;
                    if (
                      isEnumSelect &&
                      draftValue.trim() &&
                      (op === 'contains' || op === DEFAULT_FIELD_FILTER_OP)
                    ) {
                      op = DEFAULT_ENUM_FIELD_FILTER_OP;
                    }
                    onApplyFilter({ op, value: draftValue.trim() });
                    setOpen(false);
                  }}
                >
                  确定
                </Button>
              </Space>
            </div>
          </>
        ) : null}
      </div>
    ),
    [
      columnKey,
      draftOp,
      draftValue,
      enableFilter,
      filterOpOptions,
      filtered,
      frozen,
      grouped,
      isDateCol,
      isEnumSelect,
      needsValue,
      numberRange?.gt,
      numberRange?.lt,
      onApplyFilter,
      onClearFilter,
      onHide,
      onSort,
      onToggleFreeze,
      onToggleGroup,
      options,
      sortOrder,
      useNumberRange,
      useRangePicker,
    ],
  );

  return (
    <Popover
      trigger="click"
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) {
          let nextOp: FieldFilterOp = filterOp || DEFAULT_FIELD_FILTER_OP;
          if (
            isDateCol &&
            (!filterOp || filterOp === 'contains') &&
            (parseDateRangeValue(filterValue || '') || !filterValue)
          ) {
            nextOp = DEFAULT_DATE_FIELD_FILTER_OP;
          } else if (isEnumSelect && (!filterOp || filterOp === 'contains')) {
            nextOp = DEFAULT_ENUM_FIELD_FILTER_OP;
          }
          setDraftOp(nextOp);
          setDraftValue(filterValue || '');
        }
      }}
      placement="bottomLeft"
      arrow={false}
      content={content}
    >
      <span
        data-column-key={columnKey}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 4,
          maxWidth: '100%',
          cursor: 'pointer',
          userSelect: 'none',
        }}
        title="点击打开列菜单"
        onClick={(e) => e.stopPropagation()}
      >
        <span
          style={{
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {title}
        </span>
        {sortOrder === 'ascend' || sortOrder === 'descend' ? (
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 1,
              color: '#08979c',
              fontSize: 11,
              flexShrink: 0,
              lineHeight: 1,
            }}
          >
            {sortOrder === 'ascend' ? <ArrowUpOutlined /> : <ArrowDownOutlined />}
            {sortIndex != null && sortIndex > 0 ? (
              <span style={{ fontSize: 10, fontWeight: 600 }}>{sortIndex}</span>
            ) : null}
          </span>
        ) : null}
        {filtered ? (
          <FilterOutlined style={{ color: '#08979c', fontSize: 12, flexShrink: 0 }} />
        ) : null}
      </span>
    </Popover>
  );
}
