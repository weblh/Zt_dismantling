import { useCallback } from 'react';
import { getFinishedSalesStatistics } from '@/api/jdy';
import SalesStatisticsH5 from './_SalesStatisticsH5';

export default function H5FinishedProductStatisticsPage() {
  const fetchFn = useCallback(() => getFinishedSalesStatistics(), []);
  return (
    <SalesStatisticsH5
      title="成品"
      tip="成品销售统计（本日/本月/本年）。手机只读汇总；改数请用电脑端。"
      fetchFn={fetchFn}
    />
  );
}
