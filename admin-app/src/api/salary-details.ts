import request from '@/utils/request';

export interface PageResult<T> {
  total: number;
  records: T;
}

export interface SalaryDetailItem {
  id: number;
  periodYearMonth?: string;
  periodLabel?: string;
  monthLabel?: string;
  department?: string;
  position?: string;
  employeeName?: string;
  baseSalary?: number;
  shouldAttend?: number;
  publicHolidayDays?: number;
  actualAttend?: number;
  fullAttendanceBonus?: number;
  overtimePerformance?: number;
  dismantlingPiecework?: number;
  adjustment?: number;
  seniority?: number;
  oilMealSubsidy?: number;
  reward?: number;
  performanceSalary?: number;
  grossSalary?: number;
  companyInjury?: number;
  companyPension?: number;
  companyMedical?: number;
  companyHousingFund?: number;
  companyUnemployment?: number;
  companyInsuranceSubtotal?: number;
  personalPension?: number;
  personalMedical?: number;
  personalHousingFund?: number;
  personalUnemployment?: number;
  personalInsuranceSubtotal?: number;
  insuranceTotal?: number;
  lateEarlyDeduction?: number;
  assessmentDeduction?: number;
  loan?: number;
  taxSocialMakeup?: number;
  netSalary?: number;
  matchedUserId?: number;
  dingtalkUserid?: string;
  notifyStatus?: number;
  notifyAt?: string;
  notifyError?: string;
  createdAt?: string;
}

export interface SalaryImportResult {
  periodYearMonth?: string;
  periodLabel?: string;
  totalRows: number;
  imported: number;
  updated: number;
  skippedInvalid: number;
  matchedUsers: number;
}

export interface SalaryNotifyResult {
  sent: number;
  failed: number;
  skipped?: number;
  total?: number;
  message?: string;
}

export function getSalaryDetailItems(params: {
  pageNo?: number;
  pageSize?: number;
  periodYearMonth?: string;
  employeeName?: string;
  department?: string;
  notifyStatus?: number;
}) {
  return request<PageResult<SalaryDetailItem[]>>({
    url: '/finance/salary-details/items',
    method: 'get',
    params,
  });
}

export function getSalaryDetail(id: number) {
  return request<SalaryDetailItem>({
    url: `/finance/salary-details/items/${id}`,
    method: 'get',
  });
}

export function getSalaryPeriods() {
  return request<string[]>({
    url: '/finance/salary-details/periods',
    method: 'get',
  });
}

export function importSalaryDetails(file: File, periodYearMonth?: string) {
  const formData = new FormData();
  formData.append('file', file);
  return request<SalaryImportResult>({
    url: '/finance/salary-details/import',
    method: 'post',
    params: periodYearMonth ? { periodYearMonth } : undefined,
    data: formData,
    headers: { 'Content-Type': 'multipart/form-data' },
  });
}

export function notifySalaryDetails(body: {
  ids?: number[];
  periodYearMonth?: string;
  onlyUnsent?: boolean;
}) {
  return request<SalaryNotifyResult>({
    url: '/finance/salary-details/notify',
    method: 'post',
    data: body,
  });
}
