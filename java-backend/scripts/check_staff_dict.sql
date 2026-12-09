SELECT code, name FROM sys_dict_type WHERE code = 'staff';
SELECT COUNT(*) AS staff_cnt FROM sys_dict_item WHERE type_code = 'staff' AND status = 1;
SELECT item_label FROM sys_dict_item WHERE type_code = 'staff' AND status = 1 ORDER BY sort_order;