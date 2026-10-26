import { useCallback } from 'react';
import { getPartSalesStatistics } from '@/api/jdy';
import SalesStatisticsH5 from './_SalesStatisticsH5';

export default function H5PartStatisticsPage() {
  const fetchFn = useCallback(() => getPartSalesStatistics(), []);
  return (
    <SalesStatisticsH5
      title="配件"
      tip="配件销售统计（本日/本月/本年）。手机只读汇总；改数请用电脑端。"
      fetchFn={fetchFn}
    />
  );
}
