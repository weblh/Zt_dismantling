import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Button,
  Card,
  DatePicker,
  Drawer,
  Space,
  Table,
  Tag,
  Tooltip,
  message,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { ReloadOutlined, SearchOutlined } from '@ant-design/icons';
import dayjs, { type Dayjs } from 'dayjs';
import { getJdyBusinessData } from '@/api/jdy';
import { useIsMobile } from '@/hooks/useIsMobile';
import { LIST_TABLE_STICKY, useListTableConfig } from '@/hooks/useListTableConfig';
import { withMobilePagination } from '@/utils/mobileUi';
import { calcSettlementTotalPrice } from '@/utils/settlementTotalPrice';
import { formatDateRangeValue } from '@/utils/fieldFilterOps';

const RANGE_PRESETS: { label: string; value: () => [Dayjs, Dayjs] }[] = [
  { label: '今日', value: () => [dayjs().startOf('day'), dayjs().endOf('day')] },
  {
    label: '昨天',
    value: () => [dayjs().subtract(1, 'day').startOf('day'), dayjs().subtract(1, 'day').endOf('day')],
  },
  { label: '近7天', value: () => [dayjs().subtract(6, 'day').startOf('day'), dayjs().endOf('day')] },
  { label: '近30天', value: () => [dayjs().subtract(29, 'day').startOf('day'), dayjs().endOf('day')] },
  { label: '本周', value: () => [dayjs().startOf('week'), dayjs().endOf('week')] },
  { label: '本月', value: () => [dayjs().startOf('month'), dayjs().endOf('month')] },
  {
    label: '上月',
    value: () => [
      dayjs().subtract(1, 'month').startOf('month'),
      dayjs().subtract(1, 'month').endOf('month'),
    ],
  },
  { label: '今年', value: () => [dayjs().startOf('year'), dayjs().endOf('year')] },
];

const PAGE_LIST_KEY = 'business.vehicle-receipt-summary';

type SettlementRow = {
  id?: number | string;
  dataId?: string;
  code?: string;
  weighDate?: string;
  returnDate?: string;
  plateNumber?: string;
  vehicleType?: string;
  vehicleModel?: string;
  supplier?: string;
  salesperson?: string;
  tonnage?: number | string | null;
  unitPrice?: number | string | null;
  totalPrice?: number | string | null;
  settlementStatus?: string;
  remark?: string;
};

type DailySummary = {
  key: string;
  weighDate: string;
  vehicleCount: number;
  tonnage: number;
  totalPrice: number;
  details: SettlementRow[];
};

function dateOnly(raw: unknown): string {
  const s = String(raw ?? '').trim();
  const m = s.match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : '';
}

function num(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function isSettled(val: unknown) {
  const s = String(val ?? '').trim();
  return s === 'settled' || s === '已结账';
}

function resolveTotalPrice(row: SettlementRow): number {
  if (row.unitPrice == null || row.unitPrice === '') {
    return num(row.totalPrice);
  }
  return calcSettlementTotalPrice(row);
}

/** 后端单页上限 100；用 total 判断是否翻完，避免 pageSize>上限时误判提前结束 */
async function fetchSettlementRows(filters?: string): Promise<SettlementRow[]> {
  const pageSize = 100;
  let pageNo = 1;
  const all: SettlementRow[] = [];
  for (;;) {
    const res = await getJdyBusinessData('settlement', {
      pageNo,
      pageSize,
      filters,
      sortField: 'weighDate',
      sortOrder: 'descend',
    });
    const batch = (res.data?.records || []) as SettlementRow[];
    all.push(...batch);
    const total = Number(res.data?.total || 0);
    if (batch.length === 0 || all.length >= total || batch.length < pageSize) break;
    pageNo += 1;
    if (pageNo > 500) break;
  }
  return all;
}

const EMPTY_WEIGH_DATE_KEY = '未填过磅日期';

function aggregateByWeighDate(rows: SettlementRow[]): DailySummary[] {
  const map = new Map<string, DailySummary>();
  for (const row of rows) {
    const weighDate = dateOnly(row.weighDate) || EMPTY_WEIGH_DATE_KEY;
    const hit = map.get(weighDate);
    const tonnage = num(row.tonnage);
    const totalPrice = resolveTotalPrice(row);
    if (hit) {
      hit.vehicleCount += 1;
      hit.tonnage += tonnage;
      hit.totalPrice += totalPrice;
      hit.details.push(row);
    } else {
      map.set(weighDate, {
        key: weighDate,
        weighDate,
        vehicleCount: 1,
        tonnage,
        totalPrice,
        details: [row],
      });
    }
  }
  return Array.from(map.values()).sort((a, b) => {
    if (a.weighDate === EMPTY_WEIGH_DATE_KEY) return 1;
    if (b.weighDate === EMPTY_WEIGH_DATE_KEY) return -1;
    return b.weighDate.localeCompare(a.weighDate);
  });
}

const nowrap = (text: string) => <span style={{ whiteSpace: 'nowrap' }}>{text}</span>;

export default function VehicleReceiptSummaryPage() {
  const isMobile = useIsMobile();
  const [range, setRange] = useState<[Dayjs, Dayjs] | null>(() => [
    dayjs().startOf('month'),
    dayjs().endOf('month'),
  ]);
  const [loading, setLoading] = useState(false);
  const [summaries, setSummaries] = useState<DailySummary[]>([]);
  const [detailOpen, setDetailOpen] = useState(false);
  const [activeDay, setActiveDay] = useState<DailySummary | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const filters =
        range?.[0] && range?.[1]
          ? JSON.stringify([
              {
                field: 'weighDate',
                op: 'between',
                value: formatDateRangeValue(
                  range[0].format('YYYY-MM-DD'),
                  range[1].format('YYYY-MM-DD'),
                ),
              },
            ])
          : undefined;
      const rows = await fetchSettlementRows(filters);
      setSummaries(aggregateByWeighDate(rows));
    } catch {
      message.error('收车汇总加载失败，请稍后重试');
      setSummaries([]);
    } finally {
      setLoading(false);
    }
  }, [range]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const openDetail = useCallback((row: DailySummary) => {
    setActiveDay(row);
    setDetailOpen(true);
  }, []);

  const summaryColumns: ColumnsType<DailySummary> = useMemo(
    () => [
      {
        title: nowrap('过磅日期'),
        dataIndex: 'weighDate',
        width: 120,
        fixed: 'left',
        render: (val: string, record) => (
          <a
            onClick={(e) => {
              e.preventDefault();
              openDetail(record);
            }}
          >
            {val}
          </a>
        ),
      },
      {
        title: nowrap('台数'),
        dataIndex: 'vehicleCount',
        width: 90,
        align: 'right',
        render: (v: number) => v.toLocaleString('zh-CN'),
      },
      {
        title: nowrap('吨位'),
        dataIndex: 'tonnage',
        width: 120,
        align: 'right',
        render: (v: number) => v.toFixed(3),
      },
      {
        title: nowrap('总价'),
        dataIndex: 'totalPrice',
        width: 140,
        align: 'right',
        render: (v: number) => Math.trunc(v).toLocaleString('zh-CN'),
      },
      {
        title: '操作',
        key: 'action',
        width: 100,
        fixed: 'right',
        render: (_, record) => (
          <Button type="link" size="small" onClick={() => openDetail(record)}>
            明细
          </Button>
        ),
      },
    ],
    [openDetail],
  );

  const {
    columns,
    components: tableComponents,
    scrollX,
    sticky,
    columnVisibilityButton,
  } = useListTableConfig<DailySummary>({
    pageKey: PAGE_LIST_KEY,
    defaultColumns: summaryColumns,
    minScrollX: 600,
  });

  const totals = useMemo(() => {
    let vehicleCount = 0;
    let tonnage = 0;
    let totalPrice = 0;
    summaries.forEach((r) => {
      vehicleCount += r.vehicleCount;
      tonnage += r.tonnage;
      totalPrice += r.totalPrice;
    });
    return { vehicleCount, tonnage, totalPrice };
  }, [summaries]);

  const detailColumns: ColumnsType<SettlementRow> = useMemo(
    () => [
      {
        title: '结账情况',
        dataIndex: 'settlementStatus',
        width: 90,
        render: (val) => (
          <Tag color={isSettled(val) ? 'green' : 'red'}>{isSettled(val) ? '已结账' : '未结账'}</Tag>
        ),
      },
      { title: '编号', dataIndex: 'code', width: 100 },
      { title: '过磅日期', dataIndex: 'weighDate', width: 110, render: (v) => dateOnly(v) },
      { title: '车牌号', dataIndex: 'plateNumber', width: 110 },
      { title: '车辆类型', dataIndex: 'vehicleType', width: 90 },
      { title: '车辆型号', dataIndex: 'vehicleModel', width: 90 },
      { title: '供应商', dataIndex: 'supplier', width: 120, ellipsis: true },
      { title: '业务员', dataIndex: 'salesperson', width: 90 },
      {
        title: '吨位',
        dataIndex: 'tonnage',
        width: 90,
        align: 'right',
        render: (v) => num(v).toFixed(3),
      },
      {
        title: '单价',
        dataIndex: 'unitPrice',
        width: 80,
        align: 'right',
        render: (v) => (v == null || v === '' ? '' : String(v)),
      },
      {
        title: '总价',
        key: 'totalPrice',
        width: 100,
        align: 'right',
        render: (_, row) => Math.trunc(resolveTotalPrice(row)).toLocaleString('zh-CN'),
      },
      { title: '备注', dataIndex: 'remark', width: 140, ellipsis: true },
    ],
    [],
  );

  return (
    <div style={{ padding: isMobile ? 12 : 16 }}>
      <Card
        title="业务收车汇总统计表"
        extra={
          <Space wrap>
            {columnVisibilityButton}
            <Tooltip title="刷新">
              <Button icon={<ReloadOutlined />} onClick={() => void loadData()} />
            </Tooltip>
          </Space>
        }
      >
        <div style={{ marginBottom: 12, color: '#666', fontSize: 13 }}>
          按过磅日期汇总业务结账：每日台数、吨位、总价；点击日期或「明细」查看当天详细数据。
        </div>
        <Space wrap style={{ marginBottom: 16 }}>
          <DatePicker.RangePicker
            value={range}
            onChange={(vals) => {
              if (vals?.[0] && vals?.[1]) {
                setRange([vals[0].startOf('day'), vals[1].endOf('day')]);
              } else {
                setRange(null);
              }
            }}
            presets={RANGE_PRESETS}
            allowClear
            style={{ minWidth: isMobile ? '100%' : 280 }}
          />
          <Button type="primary" icon={<SearchOutlined />} onClick={() => void loadData()}>
            查询
          </Button>
        </Space>

        <Table<DailySummary>
          rowKey="key"
          loading={loading}
          columns={columns}
          components={tableComponents}
          dataSource={summaries}
          size="small"
          bordered
          scroll={{ x: scrollX }}
          sticky={sticky ?? LIST_TABLE_STICKY}
          pagination={withMobilePagination(isMobile, {
            showSizeChanger: true,
            showTotal: (t: number) => `共 ${t} 天`,
            defaultPageSize: 31,
          })}
        />
        {summaries.length ? (
          <div
            style={{
              marginTop: 12,
              padding: '8px 12px',
              background: '#fafafa',
              borderRadius: 6,
              display: 'flex',
              flexWrap: 'wrap',
              gap: 16,
              fontWeight: 600,
            }}
          >
            <span>合计台数 {totals.vehicleCount.toLocaleString('zh-CN')}</span>
            <span>合计吨位 {totals.tonnage.toFixed(3)}</span>
            <span>合计总价 {Math.trunc(totals.totalPrice).toLocaleString('zh-CN')}</span>
          </div>
        ) : null}
      </Card>

      <Drawer
        title={activeDay ? `${activeDay.weighDate} 收车明细` : '收车明细'}
        open={detailOpen}
        onClose={() => setDetailOpen(false)}
        width={isMobile ? '100%' : 960}
        destroyOnHidden
      >
        {activeDay ? (
          <>
            <Space wrap style={{ marginBottom: 12 }}>
              <Tag color="blue">台数 {activeDay.vehicleCount}</Tag>
              <Tag color="cyan">吨位 {activeDay.tonnage.toFixed(3)}</Tag>
              <Tag color="gold">总价 {Math.trunc(activeDay.totalPrice).toLocaleString('zh-CN')}</Tag>
            </Space>
            <Table<SettlementRow>
              rowKey={(r) => String(r.dataId || r.id || `${r.code}-${r.plateNumber}`)}
              columns={detailColumns}
              dataSource={activeDay.details}
              size="small"
              bordered
              scroll={{ x: 1200 }}
              pagination={withMobilePagination(isMobile, { pageSize: 20 })}
            />
          </>
        ) : null}
      </Drawer>
    </div>
  );
}
