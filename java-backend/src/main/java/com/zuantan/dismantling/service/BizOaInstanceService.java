package com.zuantan.dismantling.service;

import com.alibaba.fastjson.JSON;
import com.alibaba.fastjson.JSONArray;
import com.alibaba.fastjson.JSONObject;
import com.zuantan.dismantling.entity.SysUser;
import com.zuantan.dismantling.mapper.SysUserMapper;
import com.zuantan.dismantling.util.DingtalkFormType;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 本系统单据与钉钉 OA 实例绑定；Stream/定时写回审批快照。
 */
@Service
public class BizOaInstanceService {

    private static final Logger log = LoggerFactory.getLogger(BizOaInstanceService.class);

    private final JdbcTemplate jdbcTemplate;
    private final DingtalkApiService dingtalkApiService;
    private final SysUserMapper sysUserMapper;
    private final BizOaCallbackService bizOaCallbackService;

    /** 「资金使用申请（工商银行）」部门为 DDSelectField，选项须与模板一致 */
    private static final String[] ICBC_DEPT_OPTIONS = {
            "业务科", "生产部", "行政科", "财务部", "销售科"
    };
    /** 同上：付款类型下拉选项 */
    private static final String[] ICBC_PAY_TYPE_OPTIONS = {
            "其他付款", "采购材料", "采购固定资产", "制造工费付款",
            "修理费备品备件", "缴纳税费", "个人借款", "倒户"
    };

    public BizOaInstanceService(JdbcTemplate jdbcTemplate,
                                DingtalkApiService dingtalkApiService,
                                SysUserMapper sysUserMapper,
                                @Lazy BizOaCallbackService bizOaCallbackService) {
        this.jdbcTemplate = jdbcTemplate;
        this.dingtalkApiService = dingtalkApiService;
        this.sysUserMapper = sysUserMapper;
        this.bizOaCallbackService = bizOaCallbackService;
    }

    public String startOa(String bizKey, String recordKey, String phase,
                          String processCode, String formTitle,
                          Long operatorUserId, List<JSONObject> formValues) {
        SysUser originator = operatorUserId == null ? null : sysUserMapper.selectById(operatorUserId);
        if (originator == null || !StringUtils.hasText(originator.getDingtalkUserid())) {
            throw new RuntimeException("发起钉钉「" + formTitle + "」需使用已同步钉钉的账号登录");
        }
        Long deptId = firstDingtalkDeptId(originator.getDeptIds());
        String processInstanceId;
        try {
            processInstanceId = dingtalkApiService.createProcessInstance(
                    processCode, originator.getDingtalkUserid().trim(), deptId, formValues);
        } catch (Exception e) {
            throw new RuntimeException("发起钉钉「" + formTitle + "」失败: " + e.getMessage(), e);
        }
        bind(bizKey, recordKey, processInstanceId, processCode, phase, formTitle);
        return processInstanceId;
    }

    public void bind(String bizKey, String recordKey, String processInstanceId,
                     String processCode, String phase, String formTitle) {
        Integer exists = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM biz_oa_instance WHERE process_instance_id = ?",
                Integer.class, processInstanceId);
        if (exists != null && exists > 0) {
            jdbcTemplate.update(
                    "UPDATE biz_oa_instance SET biz_key=?, record_key=?, process_code=?, phase=?, "
                            + "form_title=?, updated_at=NOW() WHERE process_instance_id=?",
                    bizKey, recordKey, processCode, phase, formTitle, processInstanceId);
            return;
        }
        jdbcTemplate.update(
                "INSERT INTO biz_oa_instance (biz_key, record_key, process_instance_id, process_code, phase, "
                        + "form_title, approval_result) VALUES (?,?,?,?,?,?,?)",
                bizKey, recordKey, processInstanceId, processCode, phase, formTitle, "RUNNING");
    }

    public Map<String, Object> findByProcessInstanceId(String processInstanceId) {
        if (!StringUtils.hasText(processInstanceId)) {
            return null;
        }
        List<Map<String, Object>> rows = jdbcTemplate.query(
                "SELECT id, biz_key, record_key, process_instance_id, process_code, phase, form_title, "
                        + "approval_result, approval_url, approval_snapshot, updated_at "
                        + "FROM biz_oa_instance WHERE process_instance_id = ? LIMIT 1",
                (rs, i) -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("id", rs.getLong("id"));
                    m.put("bizKey", rs.getString("biz_key"));
                    m.put("recordKey", rs.getString("record_key"));
                    m.put("processInstanceId", rs.getString("process_instance_id"));
                    m.put("processCode", rs.getString("process_code"));
                    m.put("phase", rs.getString("phase"));
                    m.put("formTitle", rs.getString("form_title"));
                    m.put("approvalResult", rs.getString("approval_result"));
                    m.put("approvalUrl", rs.getString("approval_url"));
                    m.put("approvalSnapshot", rs.getString("approval_snapshot"));
                    return m;
                },
                processInstanceId);
        return rows.isEmpty() ? null : rows.get(0);
    }

    public Map<String, Object> getDetailForRecord(String bizKey, String recordKey) {
        List<Map<String, Object>> rows = jdbcTemplate.query(
                "SELECT process_instance_id, process_code, phase, form_title, approval_result, "
                        + "approval_url, approval_snapshot, updated_at "
                        + "FROM biz_oa_instance WHERE biz_key = ? AND record_key = ? "
                        + "ORDER BY id DESC",
                (rs, i) -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("processInstanceId", rs.getString("process_instance_id"));
                    m.put("processCode", rs.getString("process_code"));
                    m.put("phase", rs.getString("phase"));
                    m.put("formTitle", rs.getString("form_title"));
                    m.put("approvalResult", rs.getString("approval_result"));
                    m.put("approvalUrl", rs.getString("approval_url"));
                    String snap = rs.getString("approval_snapshot");
                    if (StringUtils.hasText(snap)) {
                        try {
                            m.put("snapshot", JSON.parse(snap));
                        } catch (Exception e) {
                            m.put("snapshotRaw", snap);
                        }
                    }
                    return m;
                },
                bizKey, recordKey);
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("bizKey", bizKey);
        result.put("recordKey", recordKey);
        result.put("instances", rows);
        return result;
    }

    /**
     * Stream/定时：用钉钉详情更新快照，并返回规范化结果供业务回写状态。
     */
    public Map<String, Object> syncDetailAndResolve(String processInstanceId, JSONObject detail) {
        Map<String, Object> link = findByProcessInstanceId(processInstanceId);
        if (link == null) {
            return null;
        }
        JSONObject snapshot = buildSnapshot(detail);
        String result = firstNonBlank(
                detail == null ? null : detail.getString("status"),
                detail == null ? null : detail.getString("result"),
                "RUNNING");
        String normalized = normalizeResult(result);
        String url = detail == null ? null : firstNonBlank(
                detail.getString("approvalUrl"),
                detail.getString("url"));
        jdbcTemplate.update(
                "UPDATE biz_oa_instance SET approval_result=?, approval_url=?, approval_snapshot=?, "
                        + "updated_at=NOW() WHERE process_instance_id=?",
                normalized, url, snapshot.toJSONString(), processInstanceId);

        Map<String, Object> out = new LinkedHashMap<>(link);
        out.put("approvalResult", normalized);
        out.put("approvalUrl", url);
        out.put("snapshot", snapshot);
        return out;
    }

    public void refreshFromDingTalk(String processInstanceId) {
        try {
            JSONObject detail = dingtalkApiService.getProcessInstanceDetail(processInstanceId);
            syncDetailAndResolve(processInstanceId, detail);
            // 回写业务单据状态（与 Stream 入库后回调一致）
            bizOaCallbackService.onApprovalDetail(processInstanceId, detail);
        } catch (Exception e) {
            log.warn("补拉钉钉审批详情失败: {}: {}", processInstanceId, e.getMessage());
        }
    }

    /** 进行中的本系统 OA 实例，供定时补拉详情。 */
    public List<String> listRunningProcessInstanceIds(int limit) {
        int lim = Math.max(1, Math.min(limit, 200));
        return jdbcTemplate.query(
                "SELECT process_instance_id FROM biz_oa_instance "
                        + "WHERE approval_result IS NULL OR approval_result IN ('RUNNING','running') "
                        + "ORDER BY id DESC LIMIT " + lim,
                (rs, i) -> rs.getString("process_instance_id"));
    }

    public int refreshRunningInstances(int limit) {
        List<String> ids = listRunningProcessInstanceIds(limit);
        int n = 0;
        for (String id : ids) {
            if (!StringUtils.hasText(id)) {
                continue;
            }
            try {
                refreshFromDingTalk(id.trim());
                n++;
            } catch (Exception ignored) {
                // already logged
            }
        }
        return n;
    }

    /**
     * 对齐钉钉模板「资金使用申请（工商银行）」：
     * 部门/付款类型=下拉选项文案；收款信息在「表格」明细；总金额为计算控件不传。
     */
    public static List<JSONObject> buildIcbcFundUsageValues(Map<String, Object> payload) {
        List<JSONObject> values = new ArrayList<>();
        String reason = firstNonBlank(str(payload.get("paymentReason")),
                "大板车业务 " + firstNonBlank(str(payload.get("date")), ""));
        String amount = firstNonBlank(str(payload.get("totalAmount")),
                str(payload.get("prepayAmount")), str(payload.get("amount")));
        String payType = mapIcbcPayType(firstNonBlank(
                str(payload.get("paymentType")), str(payload.get("paymentMethod"))));
        String payMethod = mapIcbcPayMethod(str(payload.get("paymentMethod")),
                str(payload.get("paymentType")));

        add(values, "部门", mapIcbcDepartment(str(payload.get("department"))));
        add(values, "付款类型", payType);
        add(values, "付款事由", reason);

        JSONArray row = new JSONArray();
        row.add(cell("付款类型", payType));
        row.add(cell("付款事由", reason));
        row.add(cell("付款方式", payMethod));
        row.add(cell("金额（元）", amount));
        row.add(cell("收款单位", str(payload.get("payeeName1"))));
        row.add(cell("收款账号", firstNonBlank(
                str(payload.get("bankAccount1")), str(payload.get("payeeAccount1")))));
        row.add(cell("开户行", str(payload.get("bankName1"))));
        JSONArray table = new JSONArray();
        table.add(row);
        add(values, "表格", table.toJSONString());

        // 模板中「总金额」为必填 CalculateField（id=CalculateField_KO22DLH1B7K0），需显式传值
        addMoney(values, "总金额", amount);
        return values;
    }

    /** 本地部门名 → 模板下拉选项 */
    static String mapIcbcDepartment(String raw) {
        if (!StringUtils.hasText(raw)) {
            return "业务科";
        }
        String s = raw.trim();
        for (String opt : ICBC_DEPT_OPTIONS) {
            if (opt.equals(s)) {
                return opt;
            }
        }
        if (s.contains("业务")) {
            return "业务科";
        }
        if (s.contains("财务") || s.contains("财经")) {
            return "财务部";
        }
        if (s.contains("销售")) {
            return "销售科";
        }
        if (s.contains("行政") || s.contains("法务") || s.contains("IT") || s.contains("AI") || s.contains("外协")) {
            return "行政科";
        }
        if (s.contains("生产") || s.contains("拆解") || s.contains("查验") || s.contains("维修")
                || s.contains("安环") || s.contains("塑料") || s.contains("车队")) {
            return "生产部";
        }
        return "业务科";
    }

    static String mapIcbcPayType(String raw) {
        if (!StringUtils.hasText(raw)) {
            return "其他付款";
        }
        String s = raw.trim();
        for (String opt : ICBC_PAY_TYPE_OPTIONS) {
            if (opt.equals(s)) {
                return opt;
            }
        }
        // 前端曾用「转账/现金」，模板无此选项
        return "其他付款";
    }

    static String mapIcbcPayMethod(String paymentMethod, String paymentType) {
        String s = firstNonBlank(paymentMethod, paymentType);
        if (!StringUtils.hasText(s)) {
            return "电汇";
        }
        if (s.contains("现金") || "cash".equalsIgnoreCase(s)) {
            return "现金";
        }
        return "电汇";
    }

    private static JSONObject cell(String name, String value) {
        JSONObject o = new JSONObject();
        o.put("name", name);
        o.put("value", value == null ? "" : value.trim());
        return o;
    }

    public static String icbcProcessCode() {
        return DingtalkFormType.FUND_USAGE_PROCESS_CODE;
    }

    public static String retailProcessCode() {
        return DingtalkFormType.RETAIL_VEHICLE_PAYMENT_PROCESS_CODE;
    }

    private static JSONObject buildSnapshot(JSONObject detail) {
        JSONObject snap = new JSONObject(true);
        if (detail == null) {
            return snap;
        }
        snap.put("status", detail.getString("status"));
        snap.put("result", detail.getString("result"));
        snap.put("title", detail.getString("title"));
        snap.put("originatorUserId", detail.getString("originatorUserId"));
        snap.put("createTime", detail.get("createTime"));
        snap.put("finishTime", detail.get("finishTime"));
        // 任务/操作记录
        Object tasks = detail.get("tasks");
        if (tasks == null) {
            tasks = detail.get("operationRecords");
        }
        snap.put("tasks", tasks);
        snap.put("operationRecords", detail.get("operationRecords"));
        snap.put("ccUserList", detail.get("ccUserList"));
        // 评论
        Object comments = detail.get("comments");
        if (comments == null) {
            comments = detail.get("commentInfos");
        }
        snap.put("comments", comments);
        // 附件：从表单组件中摘附件类
        JSONArray attachments = new JSONArray();
        Object components = detail.get("formComponentValues");
        if (components instanceof JSONArray) {
            JSONArray arr = (JSONArray) components;
            for (int i = 0; i < arr.size(); i++) {
                JSONObject c = arr.getJSONObject(i);
                if (c == null) {
                    continue;
                }
                String type = c.getString("componentType");
                if (type != null && type.toLowerCase().contains("attach")) {
                    attachments.add(c);
                }
            }
        }
        snap.put("attachments", attachments);
        snap.put("formComponentValues", components);
        return snap;
    }

    private static String normalizeResult(String raw) {
        if (!StringUtils.hasText(raw)) {
            return "RUNNING";
        }
        String s = raw.trim().toUpperCase();
        if (s.contains("AGREE") || s.contains("PASS") || "COMPLETED".equals(s) || "APPROVED".equals(s)
                || s.contains("同意")) {
            return "agree";
        }
        if (s.contains("REFUSE") || s.contains("REJECT") || s.contains("驳回")) {
            return "refuse";
        }
        if (s.contains("REVOKE") || s.contains("CANCEL") || s.contains("撤销") || s.contains("TERMINATE")) {
            return "revoke";
        }
        if (s.contains("RUNNING") || s.contains("NEW") || s.contains("PENDING")) {
            return "RUNNING";
        }
        return raw;
    }

    private static void add(List<JSONObject> values, String name, String value) {
        if (!StringUtils.hasText(name) || !StringUtils.hasText(value)) {
            return;
        }
        JSONObject item = new JSONObject();
        item.put("name", name);
        item.put("value", value.trim());
        values.add(item);
    }

    private static void addMoney(List<JSONObject> values, String name, String amount) {
        if (!StringUtils.hasText(name) || !StringUtils.hasText(amount)) {
            return;
        }
        JSONObject item = new JSONObject();
        item.put("name", name);
        item.put("value", amount.trim());
        JSONObject ext = new JSONObject(true);
        ext.put("upper", toChineseCurrency(amount.trim()));
        ext.put("componentName", "MoneyField");
        item.put("extValue", ext.toJSONString());
        values.add(item);
    }

    /** 金额转中文大写（元），供钉钉金额/计算控件 extValue.upper */
    static String toChineseCurrency(String amount) {
        if (!StringUtils.hasText(amount)) {
            return "";
        }
        try {
            java.math.BigDecimal n = new java.math.BigDecimal(amount.trim())
                    .setScale(2, java.math.RoundingMode.HALF_UP);
            boolean neg = n.signum() < 0;
            n = n.abs();
            long fen = n.movePointRight(2).longValueExact();
            long yuan = fen / 100;
            int jiao = (int) ((fen / 10) % 10);
            int cent = (int) (fen % 10);
            String[] cn = {"零", "壹", "贰", "叁", "肆", "伍", "陆", "柒", "捌", "玖"};
            StringBuilder sb = new StringBuilder();
            if (neg) {
                sb.append("负");
            }
            sb.append(sectionToChinese(yuan, cn));
            sb.append("元");
            if (jiao == 0 && cent == 0) {
                sb.append("整");
            } else {
                if (jiao > 0) {
                    sb.append(cn[jiao]).append("角");
                } else {
                    sb.append("零");
                }
                if (cent > 0) {
                    sb.append(cn[cent]).append("分");
                }
            }
            return sb.toString();
        } catch (Exception e) {
            return amount.trim() + "元";
        }
    }

    private static String sectionToChinese(long yuan, String[] cn) {
        if (yuan == 0) {
            return "零";
        }
        String[] unit = {"", "拾", "佰", "仟"};
        String[] sectionUnit = {"", "万", "亿"};
        String y = String.valueOf(yuan);
        int len = y.length();
        StringBuilder sb = new StringBuilder();
        boolean needZero = false;
        for (int i = 0; i < len; i++) {
            int digit = y.charAt(i) - '0';
            int pos = len - i - 1;
            int secIdx = pos / 4;
            int unitIdx = pos % 4;
            if (digit == 0) {
                needZero = true;
            } else {
                if (needZero) {
                    sb.append("零");
                    needZero = false;
                }
                sb.append(cn[digit]).append(unit[unitIdx]);
            }
            if (unitIdx == 0) {
                int start = Math.max(0, len - (secIdx + 1) * 4);
                int end = len - secIdx * 4;
                boolean has = false;
                for (int k = start; k < end; k++) {
                    if (y.charAt(k) != '0') {
                        has = true;
                        break;
                    }
                }
                if (has) {
                    sb.append(sectionUnit[secIdx]);
                }
                needZero = false;
            }
        }
        return sb.toString();
    }

    private static Long firstDingtalkDeptId(String deptIdsJson) {
        if (!StringUtils.hasText(deptIdsJson)) {
            return null;
        }
        try {
            Object parsed = JSON.parse(deptIdsJson.trim());
            if (parsed instanceof List) {
                List<?> list = (List<?>) parsed;
                if (!list.isEmpty() && list.get(0) != null) {
                    return Long.parseLong(String.valueOf(list.get(0)).trim());
                }
            }
            return Long.parseLong(deptIdsJson.trim());
        } catch (Exception e) {
            return null;
        }
    }

    private static String str(Object v) {
        return v == null ? null : String.valueOf(v);
    }

    private static String firstNonBlank(String a, String b) {
        if (StringUtils.hasText(a)) {
            return a.trim();
        }
        return b;
    }

    private static String firstNonBlank(String a, String b, String c) {
        if (StringUtils.hasText(a)) {
            return a.trim();
        }
        if (StringUtils.hasText(b)) {
            return b.trim();
        }
        return c;
    }
}
