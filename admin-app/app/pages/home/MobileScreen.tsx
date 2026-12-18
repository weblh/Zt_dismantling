import { useCallback, useEffect, useMemo, useState } from 'react';
import { DatePicker, message } from 'antd';
import { ReloadOutlined, SyncOutlined } from '@ant-design/icons';
import type { Dayjs } from 'dayjs';
import { useLocation } from 'react-router-dom';
import {
  getDigitalDashboard,
  syncPricingMirror,
  type DashboardKpiCard,
  type PartStats,
  type ProductionSummary,
  type SalesSummary,
  type SourcePeriodStats,
  type StaffRankingItem,
} from '@/api/dashboard';
import MobileSearchSelect from '@/components/MobileSearchSelect';
import SourceBreakdownModal from '@/components/SourceBreakdownModal';
import { isBargainApp } from '@/config/apps';
import {
  DASHBOARD_DATE_PRESET_OPTIONS,
  periodCompareLabels,
  resolveDateRange,
  type DateRangePreset,
} from '@/utils/dateRangePresets';
import './mobile-screen.css';

const emptyKpi: DashboardKpiCard[] = [
  { title: '收货车辆', value: 0, unit: '辆', sub: '', color: '#ffffff' },
  { title: '入库车辆', value: 0, unit: '辆', sub: '', color: '#7ec8ff' },
  { title: '拆解车辆', value: 0, unit: '辆', sub: '', color: '#c5e3f6' },
  { title: '销售金额', value: 0, unit: '万元', sub: '', color: '#ffd666' },
  { title: '放油', value: 0, unit: '辆', sub: '', color: '#ffffff' },
  { title: '拆解', value: 0, unit: '辆', sub: '', color: '#7ec8ff' },
  { title: '综合拆解', value: 0, unit: '辆', sub: '', color: '#c5e3f6' },
];

const KPI_ORDER = ['收货车辆', '入库车辆', '拆解车辆', '销售金额', '放油', '拆解', '综合拆解'];
const KPI_ALIASES: Record<string, string[]> = {
  放油: ['放油', '月度放油', '累计放油'],
  拆解: ['拆解', '月度拆解', '累计拆解'],
  综合拆解: ['综合拆解', '月度综合拆解', '累计综合拆解'],
};
const KPI_COLORS = ['#ffffff', '#7ec8ff', '#c5e3f6', '#ffd666', '#ffffff', '#7ec8ff', '#c5e3f6'];

function mergeKpi(data: DashboardKpiCard[] | undefined) {
  const filtered = (data || []).filter((item) => item?.title && !String(item.title).includes('库存总价'));
  return KPI_ORDER.map((title, i) => {
    const aliases = KPI_ALIASES[title] || [title];
    const found = filtered.find((item) => aliases.includes(item.title));
    if (!found) return { ...emptyKpi[i], title, color: KPI_COLORS[i] };
    return { ...found, title, color: KPI_COLORS[i] };
  });
}

function fmtNum(v: number) {
  if (!Number.isFinite(v)) return '0';
  if (Math.abs(v) >= 10000) return `${(v / 10000).toFixed(1)}万`;
  return v % 1 === 0 ? v.toLocaleString() : v.toFixed(1);
}

function fmtKpi(v: number) {
  if (!Number.isFinite(v)) return '0';
  return v % 1 === 0 ? v.toLocaleString() : v.toFixed(1);
}

/** 手机端经营大屏（独立布局，不复用 PC 大屏 DOM） */
export default function MobileScreen() {
  const location = useLocation();
  const dashboardSource = useMemo<'all' | 'receipt' | 'pricing'>(() => {
    if (isBargainApp()) return 'pricing';
    const path = location.pathname.replace(/\/+$/, '');
    if (path.endsWith('/home/receipt') || path.endsWith('/H5/home/receipt')) return 'receipt';
    return 'all';
  }, [location.pathname]);
  const isReceiptOnly = dashboardSource === 'receipt';
  /** 仅合屏展示「同步议价」按钮（与 PC 大屏一致） */
  const showPricingSync = !isBargainApp() && !isReceiptOnly;
  const [datePreset, setDatePreset] = useState<DateRangePreset>('thisYear');
  const [customRange, setCustomRange] = useState<[Dayjs, Dayjs] | null>(null);
  const [rangeLabel, setRangeLabel] = useState('今年');
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [kpiCards, setKpiCards] = useState<DashboardKpiCard[]>(emptyKpi);
  const [productionSummary, setProductionSummary] = useState<ProductionSummary>({
    totalReceipt: 0,
    totalDisassembly: 0,
    totalWeight: 0,
    avgPrice: 0,
  });
  const [salesSummary, setSalesSummary] = useState<SalesSummary>({
    monthAmount: 0,
    yearAmount: 0,
    monthWan: 0,
    yearWan: 0,
    monthCount: 0,
    yearCount: 0,
  });
  const [partStats, setPartStats] = useState<PartStats>({
    yearAmount: 0,
    monthAmount: 0,
    yearWan: 0,
    monthWan: 0,
    yearWeight: 0,
    monthWeight: 0,
    yearCount: 0,
    monthCount: 0,
    categoryYear: [],
    categoryMonth: [],
  });
  const [sourcePeriodStats, setSourcePeriodStats] = useState<SourcePeriodStats | null>(null);
  const [staffRanking, setStaffRanking] = useState<StaffRankingItem[]>([]);
  const [salespersonRanking, setSalespersonRanking] = useState<StaffRankingItem[]>([]);
  const [breakdown, setBreakdown] = useState<{
    title: string;
    total: number;
    unit: string;
    bySource: NonNullable<DashboardKpiCard['bySource']>;
  } | null>(null);

  const periodLabels = periodCompareLabels(datePreset);

  const load = useCallback(async () => {
    const range = resolveDateRange(datePreset, customRange);
    setRangeLabel(range.label);
    setLoading(true);
    try {
      const res = await getDigitalDashboard({
        startDate: range.start,
        endDate: range.end,
        source: dashboardSource,
      });
      const data = res.data;
      setKpiCards(mergeKpi(data.kpiCards));
      setProductionSummary(data.productionSummary ?? {
        totalReceipt: 0, totalDisassembly: 0, totalWeight: 0, avgPrice: 0,
      });
      setSalesSummary({
        monthAmount: data.salesSummary?.monthAmount ?? 0,
        yearAmount: data.salesSummary?.yearAmount ?? 0,
        monthWan: data.salesSummary?.monthWan ?? 0,
        yearWan: data.salesSummary?.yearWan ?? 0,
        monthCount: data.salesSummary?.monthCount ?? 0,
        yearCount: data.salesSummary?.yearCount ?? 0,
      });
      setPartStats({
        yearAmount: data.partStats?.yearAmount ?? 0,
        monthAmount: data.partStats?.monthAmount ?? 0,
        yearWan: data.partStats?.yearWan ?? 0,
        monthWan: data.partStats?.monthWan ?? 0,
        yearWeight: data.partStats?.yearWeight ?? 0,
        monthWeight: data.partStats?.monthWeight ?? 0,
        yearCount: data.partStats?.yearCount ?? 0,
        monthCount: data.partStats?.monthCount ?? 0,
        categoryYear: data.partStats?.categoryYear || [],
        categoryMonth: data.partStats?.categoryMonth || [],
      });
      setSourcePeriodStats(data.sourcePeriodStats ?? null);
      const ranking =
        data.staffRankingMonth?.length
          ? data.staffRankingMonth
          : data.staffRankingYear?.length
            ? data.staffRankingYear
            : data.staffRanking || [];
      setStaffRanking(ranking.slice(0, 5));
      const salesRanking =
        data.salespersonRankingMonth?.length
          ? data.salespersonRankingMonth
          : data.salespersonRankingYear?.length
            ? data.salespersonRankingYear
            : data.salespersonRanking || [];
      setSalespersonRanking(salesRanking.slice(0, 5));
      setLastUpdated(new Date());
    } catch {
      setKpiCards(emptyKpi);
      setStaffRanking([]);
      setSalespersonRanking([]);
      setLastUpdated(new Date());
    } finally {
      setLoading(false);
    }
  }, [datePreset, customRange, dashboardSource]);

  useEffect(() => {
    load();
    // 「全部」全表较重：5 分钟；默认今年等 1 分钟
    const intervalMs = datePreset === 'all' ? 300_000 : 60_000;
    const timer = setInterval(load, intervalMs);
    return () => clearInterval(timer);
  }, [load, datePreset]);

  const handleSyncPricingMirror = async () => {
    if (syncing) return;
    setSyncing(true);
    const hide = message.loading('正在从议价库同步到合屏…', 0);
    try {
      const res = await syncPricingMirror();
      const data = res.data;
      hide();
      if (data?.ok === false) {
        message.error(data.message || '同步失败');
        return;
      }
      message.success(
        data?.message
          || `同步完成：更新 ${data?.upserted ?? 0} 条，清理 ${data?.deletedOrphans ?? 0} 条`,
      );
      await load();
    } catch {
      hide();
      // 失败提示由 request 拦截器统一弹出
    } finally {
      setSyncing(false);
    }
  };

  const salesHero = useMemo(() => {
    const found = kpiCards.find((k) => k.title === '销售金额');
    if (found) return found;
    const wan = periodLabels.showSecondary
      ? salesSummary.monthWan
      : (salesSummary.yearWan || salesSummary.monthWan);
    return {
      title: '销售金额',
      value: wan,
      unit: '万元',
      sub: periodLabels.showSecondary
        ? `${periodLabels.primary} ${salesSummary.monthWan} 万 · ${periodLabels.secondary} ${salesSummary.yearWan} 万`
        : `${periodLabels.primary} ${salesSummary.yearWan || salesSummary.monthWan} 万`,
      color: '#4caf82',
    } as DashboardKpiCard;
  }, [kpiCards, salesSummary, periodLabels]);

  const otherKpis = kpiCards.filter((k) => k.title !== '销售金额');

  return (
    <div className={`m-screen${loading ? ' is-loading' : ''}`}>
      <header className="m-screen__hero">
        <div className="m-screen__glow" aria-hidden />
        <div className="m-screen__brand">
          <img className="m-screen__mark" src="/brand-logo.png" alt="" width={34} height={34} />
          <div>
            <strong>
              {isBargainApp() ? '议价数据大屏' : isReceiptOnly ? '收车数据大屏' : '华成攒碳'}
            </strong>
            <em>
              {isBargainApp() || isReceiptOnly ? '本端经营数据' : '经营可视大屏'}
            </em>
          </div>
        </div>
        <div className="m-screen__toolbar">
          <MobileSearchSelect
            value={datePreset}
            onChange={(v) => setDatePreset((v as DateRangePreset) || 'thisYear')}
            options={DASHBOARD_DATE_PRESET_OPTIONS}
            allowClear={false}
            className="m-screen__select"
            title="选择时间范围"
          />
          {datePreset === 'custom' && (
            <DatePicker.RangePicker
              value={customRange}
              onChange={(dates) => setCustomRange(dates as [Dayjs, Dayjs] | null)}
              allowClear={false}
              size="small"
              className="m-screen__range"
            />
          )}
          {showPricingSync && (
            <button
              type="button"
              className="m-screen__sync"
              onClick={handleSyncPricingMirror}
              disabled={syncing || loading}
              title="从议价库同步到合屏"
            >
              <SyncOutlined spin={syncing} />
              <span>{syncing ? '同步中' : '同步议价'}</span>
            </button>
          )}
          <button type="button" className="m-screen__refresh" onClick={() => load()} aria-label="刷新">
            <ReloadOutlined spin={loading} />
          </button>
        </div>
        <div className="m-screen__meta">
          <span className="m-screen__chip">{rangeLabel}</span>
          <span className="m-screen__time">
            {lastUpdated
              ? lastUpdated.toLocaleString('zh-CN', { hour12: false, month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })
              : '--'}
          </span>
        </div>
      </header>

      <section
        className="m-screen__sales"
        onClick={
          salesHero.bySource?.length
            ? () =>
                setBreakdown({
                  title: salesHero.title,
                  total: Number(salesHero.value) || 0,
                  unit: salesHero.unit,
                  bySource: salesHero.bySource || [],
                })
            : undefined
        }
      >
        <div className="m-screen__sales-label">销售金额</div>
        <div className="m-screen__sales-value">
          <b>{fmtKpi(Number(salesHero.value) || 0)}</b>
          <span>万元</span>
        </div>
        <div className="m-screen__sales-sub">{salesHero.sub || rangeLabel}</div>
      </section>

      <section className="m-screen__kpi">
        {otherKpis.map((k) => {
          const clickable = !!k.bySource?.length;
          return (
            <article
              key={k.title}
              className={`m-screen__kpi-card${clickable ? ' is-click' : ''}`}
              onClick={
                clickable
                  ? () =>
                      setBreakdown({
                        title: k.title,
                        total: Number(k.value) || 0,
                        unit: k.unit,
                        bySource: k.bySource || [],
                      })
                  : undefined
              }
            >
              <div className="m-screen__kpi-title">{k.title}</div>
              <div className="m-screen__kpi-num" style={{ color: k.color }}>
                {fmtKpi(Number(k.value) || 0)}
                <small>{k.unit}</small>
              </div>
              {k.sub ? <div className="m-screen__kpi-sub">{k.sub}</div> : null}
            </article>
          );
        })}
      </section>

      <section className="m-screen__sources">
        {(isBargainApp()
          ? ([{ key: 'pricing' as const, title: '议价系统' }] as const)
          : isReceiptOnly
            ? ([{ key: 'receipt' as const, title: '收车系统' }] as const)
            : ([
                { key: 'receipt' as const, title: '收车系统' },
                { key: 'pricing' as const, title: '议价系统' },
              ] as const)
        ).map((src) => {
          const receipt = sourcePeriodStats?.receipt?.[src.key];
          const inbound = sourcePeriodStats?.inbound?.[src.key];
          const receiptPrimary = periodLabels.showSecondary
            ? (receipt?.month ?? 0)
            : (receipt?.year ?? receipt?.month ?? 0);
          const inboundPrimary = periodLabels.showSecondary
            ? (inbound?.month ?? 0)
            : (inbound?.year ?? inbound?.month ?? 0);
          return (
            <div key={src.key} className="m-screen__source">
              <div className="m-screen__source-head">
                <strong>{src.title}</strong>
                <span>{periodLabels.head}</span>
              </div>
              <div className="m-screen__source-row">
                <div>
                  <div className="lbl">收货</div>
                  <div className="num">{fmtNum(receiptPrimary)}</div>
                </div>
                <div>
                  <div className="lbl">入库</div>
                  <div className="num">{fmtNum(inboundPrimary)}</div>
                </div>
              </div>
            </div>
          );
        })}
      </section>

      <section className="m-screen__panel">
        <div className="m-screen__panel-title">
          <span>生产概览</span>
          <em>收货 · 拆解 · 吨重</em>
        </div>
        <div className="m-screen__quad">
          {[
            { label: '总收货', value: productionSummary.totalReceipt, unit: '辆' },
            { label: '总拆解', value: productionSummary.totalDisassembly, unit: '辆' },
            { label: '总吨位', value: productionSummary.totalWeight, unit: '吨' },
            { label: '均价', value: productionSummary.avgPrice, unit: '元/吨' },
          ].map((s) => (
            <div key={s.label} className="m-screen__quad-item">
              <div className="lbl">{s.label}</div>
              <div className="val">
                {fmtNum(s.value)}
                <small>{s.unit}</small>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="m-screen__panel">
        <div className="m-screen__panel-title">
          <span>配件销售</span>
          <em>台账汇总</em>
        </div>
        <div className="m-screen__pair">
          <div className="m-screen__pair-item">
            <div className="lbl">{periodLabels.primary}</div>
            <div className="val">
              {periodLabels.showSecondary ? partStats.monthWan : (partStats.yearWan || partStats.monthWan)}
              <small>万元</small>
            </div>
            <div className="meta">
              {periodLabels.showSecondary ? partStats.monthCount : (partStats.yearCount || partStats.monthCount)} 笔
              {' · '}
              {periodLabels.showSecondary ? partStats.monthWeight : (partStats.yearWeight || partStats.monthWeight)} 吨
            </div>
          </div>
          {periodLabels.showSecondary ? (
            <div className="m-screen__pair-item">
              <div className="lbl">{periodLabels.secondary}</div>
              <div className="val">
                {partStats.yearWan}
                <small>万元</small>
              </div>
              <div className="meta">
                {partStats.yearCount} 笔 · {partStats.yearWeight} 吨
              </div>
            </div>
          ) : null}
        </div>
      </section>

      <section className="m-screen__panel">
        <div className="m-screen__panel-title">
          <span>业务员收车排行</span>
          <em>TOP {salespersonRanking.length || 5}</em>
        </div>
        {salespersonRanking.length === 0 ? (
          <div className="m-screen__empty">暂无排行数据</div>
        ) : (
          <ol className="m-screen__rank">
            {salespersonRanking.map((item, idx) => {
              const max = Math.max(...salespersonRanking.map((r) => Number(r.monthly) || 0), 1);
              const count = Number(item.monthly) || 0;
              const pct = Math.round((count / max) * 100);
              return (
                <li key={`sp-${item.name}-${idx}`}>
                  <div className="m-screen__rank-row">
                    <span className={`m-screen__badge${idx < 3 ? ' is-top' : ''}`}>{idx + 1}</span>
                    <span className="name">{item.name || '-'}</span>
                    <span className="amt">{count.toLocaleString()} 辆</span>
                  </div>
                  <div className="m-screen__bar">
                    <i style={{ width: `${pct}%` }} />
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </section>

      <section className="m-screen__panel">
        <div className="m-screen__panel-title">
          <span>拆解人员排行</span>
          <em>TOP {staffRanking.length || 5}</em>
        </div>
        {staffRanking.length === 0 ? (
          <div className="m-screen__empty">暂无排行数据</div>
        ) : (
          <ol className="m-screen__rank">
            {staffRanking.map((item, idx) => {
              const max = Math.max(...staffRanking.map((r) => Number(r.monthly) || 0), 1);
              const count = Number(item.monthly) || 0;
              const pct = Math.round((count / max) * 100);
              return (
                <li key={`st-${item.name}-${idx}`}>
                  <div className="m-screen__rank-row">
                    <span className={`m-screen__badge${idx < 3 ? ' is-top' : ''}`}>{idx + 1}</span>
                    <span className="name">{item.name || '-'}</span>
                    <span className="amt">{count.toLocaleString()} 辆</span>
                  </div>
                  <div className="m-screen__bar">
                    <i style={{ width: `${pct}%` }} />
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </section>

      <SourceBreakdownModal
        open={!!breakdown}
        title={breakdown?.title || ''}
        total={breakdown?.total || 0}
        unit={breakdown?.unit || '辆'}
        bySource={breakdown?.bySource}
        onClose={() => setBreakdown(null)}
      />
    </div>
  );
}
