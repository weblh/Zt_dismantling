import { useEffect, useMemo, useState } from 'react';
import { Image, Spin, Tag } from 'antd';
import { getLocalBusinessData } from '@/api/jdy';
import { cosUrl } from '@/config/api';
import { normalizeBizImages } from '@/utils/productionChainData';

/** 入场编号关联的生产模块（只读本库，不打简道云） */
const RELATED_MODULES: { bizKey: string; label: string }[] = [
  { bizKey: 'weighing-inspection', label: '过磅查验' },
  { bizKey: 'inspection-photo', label: '查验照片' },
  { bizKey: 'pick-top-photo', label: '挑顶照片' },
  { bizKey: 'scrapped-vehicle', label: '报废入库' },
  { bizKey: 'disassembly', label: '拆解' },
  { bizKey: 'comprehensive-disassembly', label: '综合拆解' },
];

/** 过磅带入字段：下游模块若已在过磅/更早模块出现过则不再重复展示 */
const CARRIED_FIELD_KEYS = new Set([
  'entryCode',
  'code',
  'plateNumber',
  'weighDate',
  'netWeight',
  'tonnage',
  'weighmaster',
  'vehicleType',
  'vehicleModel',
  'supplier',
  'salesperson',
  'returnLocation',
  'returnDate',
  'negotiation',
  'flatten',
  'operation',
  'bLevel',
  'iron',
  'aluminum',
  'ternary',
  'battery',
  'tire',
  'remark',
]);

/** 同义字段：展示其一后，另一侧也视为已展示（过磅吨位 ↔ 下游净重） */
const FIELD_ALIASES: Record<string, string[]> = {
  tonnage: ['netWeight'],
  netWeight: ['tonnage'],
};

type FieldDef = { key: string; label: string };

/** 各模块候选字段（不含入场编号 / 提交人时间 / 图片；图片单独处理） */
const MODULE_TEXT_FIELDS: Record<string, FieldDef[]> = {
  'weighing-inspection': [
    { key: 'negotiation', label: '销户/议价' },
    { key: 'weighDate', label: '过磅日期' },
    { key: 'plateNumber', label: '车牌号' },
    { key: 'returnDate', label: '回车日期' },
    { key: 'vehicleType', label: '车辆类型' },
    { key: 'vehicleModel', label: '车辆型号' },
    { key: 'supplier', label: '供应商' },
    { key: 'salesperson', label: '业务员' },
    { key: 'returnLocation', label: '回车地' },
    { key: 'tonnage', label: '吨位' },
    { key: 'weighmaster', label: '司磅员' },
    { key: 'flatten', label: '压扁' },
    { key: 'operation', label: '营运' },
    { key: 'bLevel', label: 'B级' },
    { key: 'iron', label: '铁' },
    { key: 'aluminum', label: '铝' },
    { key: 'ternary', label: '三元' },
    { key: 'battery', label: '电瓶' },
    { key: 'tire', label: '轮胎' },
    { key: 'remark', label: '备注' },
  ],
  'inspection-photo': [{ key: 'plateNumber', label: '车牌号' }],
  'pick-top-photo': [],
  'scrapped-vehicle': [
    { key: 'negotiation', label: '销户/议价' },
    { key: 'weighDate', label: '过磅日期' },
    { key: 'netWeight', label: '净重' },
    { key: 'supplier', label: '供应商' },
    { key: 'vehicleType', label: '车辆类型' },
    { key: 'vehicleModel', label: '车辆型号' },
    { key: 'weighmaster', label: '司磅员' },
    { key: 'flatten', label: '压扁' },
    { key: 'operation', label: '营运' },
    { key: 'bLevel', label: 'B级' },
    { key: 'iron', label: '铁' },
    { key: 'aluminum', label: '铝' },
    { key: 'ternary', label: '三元' },
    { key: 'battery', label: '电瓶' },
    { key: 'tire', label: '轮胎' },
    { key: 'remark', label: '备注' },
  ],
  disassembly: [
    { key: 'weighDate', label: '过磅日期' },
    { key: 'netWeight', label: '净重' },
    { key: 'weighmaster', label: '司磅员' },
    { key: 'operation', label: '营运' },
    { key: 'bLevel', label: 'B级' },
    { key: 'flatten', label: '压扁' },
    { key: 'iron', label: '铁' },
    { key: 'aluminum', label: '铝' },
    { key: 'ternary', label: '三元' },
    { key: 'battery', label: '电瓶' },
    { key: 'tire', label: '轮胎' },
    { key: 'disassemblyDate', label: '拆解日期' },
    { key: 'vehicleType', label: '车辆类型' },
    { key: 'vehicleModel', label: '车辆型号' },
    { key: 'disassembler', label: '拆解人员' },
  ],
  'comprehensive-disassembly': [
    { key: 'weighDate', label: '过磅日期' },
    { key: 'netWeight', label: '净重' },
    { key: 'weighmaster', label: '司磅员' },
    { key: 'disassemblyDate', label: '综合拆解日期' },
    { key: 'disassembler', label: '综合拆解人员' },
    { key: 'vehicleModel', label: '车辆型号' },
    { key: 'price', label: '价格' },
    { key: 'shreddedMaterial', label: '破碎料' },
    { key: 'scrapSteel', label: '废钢' },
    { key: 'chassisMaterial', label: '底盘料' },
    { key: 'copperWire', label: '铜线' },
    { key: 'aluminumParts', label: '铝件' },
    { key: 'plastic', label: '塑料' },
    { key: 'smallParts', label: '小件' },
    { key: 'rubber', label: '橡胶' },
    { key: 'other', label: '其他' },
  ],
};

type ImageGroup = { label: string; urls: string[] };

export type EntryRelatedHit = {
  bizKey: string;
  label: string;
  found: boolean;
  submitter?: string;
  submitTime?: string;
  fields?: { label: string; value: string }[];
  imageGroups?: ImageGroup[];
};

function rowMatchesEntry(row: Record<string, unknown>, entryCode: string): boolean {
  const code = String(row.code || row.entryCode || '').trim();
  return code === entryCode;
}

function formatFieldValue(key: string, raw: unknown): string {
  if (raw == null || raw === '') return '';
  if (key === 'ternary' || key === 'battery' || key === 'flatten' || key === 'operation' || key === 'bLevel') {
    const s = String(raw);
    if (s === '√' || s === '✓') return '是';
    return s;
  }
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return Number.isInteger(raw) ? String(raw) : raw.toFixed(2);
  }
  const s = String(raw).trim();
  return s;
}

function extractImageGroups(bizKey: string, row: Record<string, unknown>): ImageGroup[] {
  if (bizKey === 'inspection-photo') {
    const urls = normalizeBizImages(row.images ?? row.photos ?? row.inspectionPhotos).map((u) =>
      cosUrl(u),
    );
    return urls.length ? [{ label: '查验照片', urls }] : [];
  }
  if (bizKey === 'pick-top-photo') {
    // 查验照片已在「查验照片」模块展示，此处只展示挑顶图，避免重复
    const urls = normalizeBizImages(row.pickTopPhotos).map((u) => cosUrl(u));
    return urls.length ? [{ label: '挑顶照片', urls }] : [];
  }
  if (bizKey === 'disassembly' || bizKey === 'comprehensive-disassembly') {
    const urls = normalizeBizImages(row.photos ?? row.images).map((u) => cosUrl(u));
    return urls.length
      ? [{ label: bizKey === 'disassembly' ? '拆解照片' : '综合拆解照片', urls }]
      : [];
  }
  return [];
}

function markCarriedShown(shownCarriedKeys: Set<string>, key: string) {
  shownCarriedKeys.add(key);
  for (const alias of FIELD_ALIASES[key] || []) {
    shownCarriedKeys.add(alias);
  }
}

function buildFieldsForRow(
  bizKey: string,
  row: Record<string, unknown>,
  shownCarriedKeys: Set<string>,
): { label: string; value: string }[] {
  const defs = MODULE_TEXT_FIELDS[bizKey] || [];
  const out: { label: string; value: string }[] = [];
  for (const def of defs) {
    const value = formatFieldValue(def.key, row[def.key]);
    if (!value) continue;
    if (CARRIED_FIELD_KEYS.has(def.key)) {
      if (shownCarriedKeys.has(def.key)) continue;
      markCarriedShown(shownCarriedKeys, def.key);
    }
    out.push({ label: def.label, value });
  }
  return out;
}

function PhotoRow({ group }: { group: ImageGroup }) {
  const list = (group.urls || []).filter(Boolean);
  if (!list.length) return null;
  return (
    <div style={{ marginTop: 6 }}>
      <div style={{ color: '#888', fontSize: 12, marginBottom: 4 }}>
        {group.label}（{list.length} 张）
      </div>
      <Image.PreviewGroup items={list}>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {list.map((url, index) => (
            <Image
              key={`${url}-${index}`}
              src={url}
              width={56}
              height={56}
              style={{ objectFit: 'cover', borderRadius: 6, border: '1px solid #eee' }}
            />
          ))}
        </div>
      </Image.PreviewGroup>
    </div>
  );
}

/**
 * 按入场编号查看本库关联生产数据（新系统查看字段）。
 * 仅展示，不可编辑；字段去重（过磅带入不重复），并展示各模块图片。
 */
export default function EntryRelatedProductionView({
  entryCode,
  excludeBizKey,
  compact,
}: {
  entryCode?: string;
  /** 当前页自身 bizKey，仍会展示但可弱化 */
  excludeBizKey?: string;
  compact?: boolean;
}) {
  const code = String(entryCode || '').trim();
  const [loading, setLoading] = useState(false);
  const [hits, setHits] = useState<EntryRelatedHit[]>([]);

  useEffect(() => {
    if (!code) {
      setHits([]);
      return;
    }
    let cancelled = false;
    setLoading(true);
    void (async () => {
      const rawHits: { mod: (typeof RELATED_MODULES)[number]; row?: Record<string, unknown> }[] =
        [];
      for (const mod of RELATED_MODULES) {
        try {
          const res = await getLocalBusinessData(mod.bizKey, {
            pageNo: 1,
            pageSize: 20,
            keyword: code,
          });
          const records = (res.data?.records || []) as Record<string, unknown>[];
          const hit = records.find((r) => rowMatchesEntry(r, code));
          rawHits.push({ mod, row: hit });
        } catch {
          rawHits.push({ mod });
        }
      }

      const shownCarriedKeys = new Set<string>();
      const next: EntryRelatedHit[] = rawHits.map(({ mod, row }) => {
        if (!row) {
          return { bizKey: mod.bizKey, label: mod.label, found: false };
        }
        return {
          bizKey: mod.bizKey,
          label: mod.label,
          found: true,
          submitter: String(row.submitter || ''),
          submitTime: String(row.submitTime || row.updateTime || ''),
          fields: buildFieldsForRow(mod.bizKey, row, shownCarriedKeys),
          imageGroups: extractImageGroups(mod.bizKey, row),
        };
      });

      if (!cancelled) {
        setHits(next);
        setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [code]);

  const hasAnyDetail = useMemo(
    () => hits.some((h) => h.found && ((h.fields && h.fields.length) || (h.imageGroups && h.imageGroups.length))),
    [hits],
  );

  if (!code) {
    return (
      <div style={{ color: '#999', fontSize: 13, padding: '8px 0' }}>
        选择入场编号后可查看关联生产数据
      </div>
    );
  }

  return (
    <div
      style={{
        border: '1px solid #f0f0f0',
        borderRadius: 8,
        padding: compact ? '10px 12px' : '12px 14px',
        background: '#fafafa',
        marginBottom: 12,
      }}
    >
      <div style={{ fontWeight: 600, marginBottom: 8, color: '#333', fontSize: 14 }}>
        关联生产数据
        <span style={{ fontWeight: 400, color: '#888', marginLeft: 8, fontSize: 12 }}>
          入场编号 {code}（只读本库）
        </span>
      </div>
      {loading ? (
        <div style={{ padding: 12, textAlign: 'center' }}>
          <Spin size="small" tip="加载关联数据…" />
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {hits.map((h, idx) => {
            const isSelf = h.bizKey === excludeBizKey;
            const meta = [h.submitter, h.submitTime].filter(Boolean).join(' · ');
            const isLast = idx === hits.length - 1;
            return (
              <div
                key={h.bizKey}
                style={{
                  fontSize: 13,
                  opacity: isSelf ? 0.85 : 1,
                  paddingBottom: isLast ? 0 : 8,
                  borderBottom: isLast ? undefined : '1px dashed #eee',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Tag color={h.found ? 'green' : 'default'} style={{ marginInlineEnd: 0 }}>
                    {h.found ? '已有' : '暂无'}
                  </Tag>
                  <span style={{ fontWeight: 500 }}>
                    {h.label}
                    {isSelf ? <span style={{ color: '#999', fontWeight: 400 }}>（当前）</span> : null}
                  </span>
                </div>
                {h.found ? (
                  <div style={{ marginTop: 6, paddingLeft: 2 }}>
                    {h.fields && h.fields.length > 0 ? (
                      <div
                        style={{
                          display: 'grid',
                          gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))',
                          gap: '4px 12px',
                          color: '#555',
                        }}
                      >
                        {h.fields.map((f) => (
                          <div key={`${h.bizKey}-${f.label}`} style={{ minWidth: 0 }}>
                            <span style={{ color: '#999' }}>{f.label}：</span>
                            <span style={{ wordBreak: 'break-all' }}>{f.value}</span>
                          </div>
                        ))}
                      </div>
                    ) : null}
                    {h.imageGroups?.map((g) => (
                      <PhotoRow key={`${h.bizKey}-${g.label}`} group={g} />
                    ))}
                    {!h.fields?.length && !h.imageGroups?.length ? (
                      <div style={{ color: '#666' }}>
                        {hasAnyDetail ? '仅有提交信息（字段已在上游展示）' : '已有记录'}
                      </div>
                    ) : null}
                    {meta ? (
                      <div style={{ color: '#999', fontSize: 12, marginTop: 4 }}>提交：{meta}</div>
                    ) : null}
                  </div>
                ) : (
                  <div style={{ color: '#bbb', marginTop: 4, paddingLeft: 2 }}>本库暂无该编号记录</div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
