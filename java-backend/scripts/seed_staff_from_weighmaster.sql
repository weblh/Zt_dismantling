-- 报废车入库等业务表的「司磅员」是简道云 user 字段，没有独立「生产人员」基础表。
-- 从已同步镜像回填 staff 字典，供前端 DictSelect(dict=staff) 使用。

INSERT INTO sys_dict_type (code, name, source, remark, sort_order, status)
SELECT 'staff', '生产人员', 'jdy', '自报废车入库等业务表司磅员字段回填', 6, 1
FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM sys_dict_type WHERE code = 'staff');

INSERT INTO sys_dict_item (type_code, item_value, item_label, sort_order, status, source_app, extra_json)
SELECT 'staff', t.n, t.n, t.ord, 1, 'receipt', '{"roleType":"司磅员","_from":"business-mirror"}'
FROM (
  SELECT
    n,
    ROW_NUMBER() OVER (ORDER BY n) AS ord
  FROM (
    SELECT DISTINCT
      JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$._widget_1714281773371.name')) AS n
    FROM jdy_form_data
    WHERE entry_id IN (
        '662dc901bcd3aaaab61ba2c5',
        '662df865bf6b4a2bd11c9d6e',
        '662df8672ff334b695e36ea7'
      )
      AND JSON_EXTRACT(raw_data, '$._widget_1714281773371.name') IS NOT NULL
      AND JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$._widget_1714281773371.name')) <> ''
      AND JSON_UNQUOTE(JSON_EXTRACT(raw_data, '$._widget_1714281773371.name')) <> 'null'
  ) names
) t
WHERE NOT EXISTS (
  SELECT 1 FROM sys_dict_item i
  WHERE i.type_code = 'staff' AND i.item_value = t.n AND IFNULL(i.source_app, 'receipt') = 'receipt'
);

SELECT COUNT(*) AS staff_cnt FROM sys_dict_item WHERE type_code = 'staff' AND status = 1;
SELECT item_label FROM sys_dict_item WHERE type_code = 'staff' AND status = 1 ORDER BY sort_order;
