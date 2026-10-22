package com.zuantan.dismantling.service;

import com.zuantan.dismantling.util.JdyBusinessForms;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 销售类单据自动编号。
 * <ul>
 *   <li>成品销售审批单：{@code YYYYMMDD} + 5 位日流水，如 {@code 2026102000058}</li>
 *   <li>成品销售台账 / 配件销售审批单 / 配件销售台账：{@code XS} + {@code YYYYMMDD} + 3 位日流水，如 {@code XS20260803001}</li>
 * </ul>
 * 序号取自本地 {@code jdy_form_data} 中同表单当日已有最大号 + 1。
 */
@Service
public class SalesCodeService {

    private static final ZoneId ZONE = ZoneId.of("Asia/Shanghai");
    private static final DateTimeFormatter DAY = DateTimeFormatter.ofPattern("yyyyMMdd");
    private static final Set<String> XS_BIZ = new HashSet<>(Arrays.asList(
            "finished-product-ledger", "part-approval", "part-ledger"));
    private static final Set<String> PLAIN_BIZ = new HashSet<>(Arrays.asList(
            "finished-product-approval"));

    private final JdbcTemplate jdbcTemplate;

    public SalesCodeService(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
    }

    /**
     * @param bizKey 销售业务键
     * @param date   出货日（yyyy-MM-dd / yyyyMMdd / 含时间），空则用当天
     */
    public Map<String, Object> nextCode(String bizKey, String date) {
        if (!XS_BIZ.contains(bizKey) && !PLAIN_BIZ.contains(bizKey)) {
            throw new IllegalArgumentException("不支持的销售表单编号: " + bizKey);
        }
        String entryId = JdyBusinessForms.entryIdOf(bizKey);
        if (!StringUtils.hasText(entryId)) {
            throw new IllegalArgumentException("未知业务表单: " + bizKey);
        }
        LocalDate day = parseDay(date);
        String ymd = day.format(DAY);
        boolean xs = XS_BIZ.contains(bizKey);
        String prefix = xs ? ("XS" + ymd) : ymd;
        int width = xs ? 3 : 5;
        int nextSeq = maxSeq(entryId, prefix) + 1;
        String code = prefix + String.format(Locale.ROOT, "%0" + width + "d", nextSeq);
        Map<String, Object> out = new java.util.LinkedHashMap<>();
        out.put("bizKey", bizKey);
        out.put("code", code);
        out.put("prefix", prefix);
        out.put("seq", nextSeq);
        out.put("date", ymd);
        return out;
    }

    private int maxSeq(String entryId, String prefix) {
        // number / 编号 都可能出现在 raw_data
        String like = "%" + prefix + "%";
        List<String> raws = jdbcTemplate.query(
                "SELECT raw_data FROM jdy_form_data WHERE entry_id = ? AND raw_data LIKE ? LIMIT 500",
                (rs, i) -> rs.getString(1),
                entryId, like);
        Pattern p = Pattern.compile(
                "(?:\"number\"\\s*:\\s*\"|\"编号\"\\s*:\\s*\")"
                        + Pattern.quote(prefix)
                        + "(\\d+)\"");
        int max = 0;
        for (String raw : raws) {
            if (!StringUtils.hasText(raw)) {
                continue;
            }
            Matcher m = p.matcher(raw);
            while (m.find()) {
                try {
                    max = Math.max(max, Integer.parseInt(m.group(1)));
                } catch (NumberFormatException ignored) {
                    // skip
                }
            }
            // 兼容已映射落库或前端演示写入的 code 字段
            Matcher m2 = Pattern.compile(
                    "\"code\"\\s*:\\s*\"" + Pattern.quote(prefix) + "(\\d+)\"").matcher(raw);
            while (m2.find()) {
                try {
                    max = Math.max(max, Integer.parseInt(m2.group(1)));
                } catch (NumberFormatException ignored) {
                    // skip
                }
            }
        }
        return max;
    }

    private static LocalDate parseDay(String date) {
        if (!StringUtils.hasText(date)) {
            return LocalDate.now(ZONE);
        }
        String text = date.trim();
        if (text.length() >= 10 && text.charAt(4) == '-') {
            return LocalDate.parse(text.substring(0, 10));
        }
        String digits = text.replaceAll("\\D", "");
        if (digits.length() >= 8) {
            return LocalDate.parse(digits.substring(0, 8), DAY);
        }
        return LocalDate.now(ZONE);
    }
}
