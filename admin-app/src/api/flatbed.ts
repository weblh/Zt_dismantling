import request from '@/utils/request';

export function listFlatbedSettlements() {
  return request<Record<string, unknown>[]>({
    url: '/business/flatbed-settlement/list',
    method: 'get',
  });
}

export function submitFlatbedSettlement(data: Record<string, unknown>) {
  return request<Record<string, unknown>>({
    url: '/business/flatbed-settlement/submit',
    method: 'post',
    data,
    timeout: 60000,
  });
}

export function markFlatbedSettlementPaid(dataId: string) {
  return request<Record<string, unknown>>({
    url: `/business/flatbed-settlement/${encodeURIComponent(dataId)}/mark-paid`,
    method: 'post',
    data: {},
  });
}

export function listFlatbedPaidOptions() {
  return request<Record<string, unknown>[]>({
    url: '/business/flatbed-settlement/paid-options',
    method: 'get',
  });
}

export function getFlatbedSettlementOaDetail(dataId: string) {
  return request<Record<string, unknown>>({
    url: `/business/flatbed-settlement/${encodeURIComponent(dataId)}/oa-detail`,
    method: 'get',
  });
}

export function listFlatbedPayments() {
  return request<Record<string, unknown>[]>({
    url: '/business/flatbed-payment-application/list',
    method: 'get',
  });
}

export function submitFlatbedPrepay(data: Record<string, unknown>) {
  return request<Record<string, unknown>>({
    url: '/business/flatbed-payment-application/submit-prepay',
    method: 'post',
    data,
    timeout: 60000,
  });
}

export function submitFlatbedTail(dataId: string, data: Record<string, unknown>) {
  return request<Record<string, unknown>>({
    url: `/business/flatbed-payment-application/${encodeURIComponent(dataId)}/submit-tail`,
    method: 'post',
    data,
    timeout: 60000,
  });
}

export function getFlatbedPaymentOaDetail(dataId: string) {
  return request<Record<string, unknown>>({
    url: `/business/flatbed-payment-application/${encodeURIComponent(dataId)}/oa-detail`,
    method: 'get',
  });
}
