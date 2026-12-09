import request from '@/utils/request';

export type OpenJsonType = 'type1' | 'type2';

export type OpenJsonInboxItem = {
  id: number;
  type: OpenJsonType;
  contentType?: string;
  body?: string;
  clientIp?: string;
  createdAt?: string;
};

export type OpenJsonInboxPage = {
  total: number;
  records: OpenJsonInboxItem[];
};

export function listOpenJsonInbox(
  type: OpenJsonType,
  params: { pageNo?: number; pageSize?: number; keyword?: string },
) {
  return request<OpenJsonInboxPage>({
    url: `/open/json-receive/${type}/list`,
    method: 'get',
    params,
  });
}
