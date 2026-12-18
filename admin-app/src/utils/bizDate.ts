import dayjs, { type Dayjs } from 'dayjs';

/**
 * 业务日期解析（过磅/回车/收货等）：
 * - 纯 `YYYY-MM-DD` / `YYYY.M.D`：按日历日，不做时区换算
 * - ISO/带 Z（如 `2026-12-06T16:00:00.000Z` = 东八区 12-07 0 点）：取本地日历日
 * - 切勿对 ISO 直接 slice(0,10)，否则会把上海当天收成 UTC 昨天
 */
export function parseBizDate(val: unknown): Dayjs | undefined {
  if (val == null || val === '') return undefined;
  if (dayjs.isDayjs(val)) {
    return val.isValid() ? val : undefined;
  }
  if (val instanceof Date) {
    return Number.isNaN(val.getTime()) ? undefined : dayjs(val);
  }
  const s = String(val).trim();
  if (!s) return undefined;

  // 纯日期（无时间）：按字面日历日
  const plain = s.match(/^(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})(?:日)?$/);
  if (plain) {
    const ymd = `${plain[1]}-${plain[2].padStart(2, '0')}-${plain[3].padStart(2, '0')}`;
    const d = dayjs(ymd);
    return d.isValid() ? d : undefined;
  }

  const d = dayjs(s);
  if (!d.isValid()) return undefined;
  // 归一成本地日历日的 dayjs，避免 DatePicker 再带时分秒
  return dayjs(d.format('YYYY-MM-DD'));
}

/** 业务日期 → `YYYY-MM-DD`；无法解析则返回空串 */
export function toBizDateString(val: unknown): string {
  const d = parseBizDate(val);
  return d ? d.format('YYYY-MM-DD') : '';
}
