import com.alibaba.fastjson.JSON;
import com.alibaba.fastjson.JSONArray;
import com.alibaba.fastjson.JSONObject;
import okhttp3.MediaType;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.RequestBody;
import okhttp3.Response;

import java.io.OutputStreamWriter;
import java.io.PrintWriter;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.Statement;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.TimeUnit;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 试写金蝶转字：默认 dryRun（不 Save）；传 --write-delete 则真写一张后立刻 Delete。
 * 用法：
 *   java PushDryRun
 *   java PushDryRun --write-delete
 */
public class PushDryRun {
    static final MediaType MT = MediaType.parse("application/json; charset=utf-8");
    static final Pattern TONNAGE = Pattern.compile("吨位\\s*([0-9]+(?:\\.[0-9]+)?)");
    static final String LOGIN =
            "Kingdee.BOS.WebApi.ServicesStub.AuthService.ValidateUser.common.kdsvc";
    static final String SAVE =
            "Kingdee.BOS.WebApi.ServicesStub.DynamicFormService.Save.common.kdsvc";
    static final String DELETE =
            "Kingdee.BOS.WebApi.ServicesStub.DynamicFormService.Delete.common.kdsvc";
    static final String BILL_QUERY =
            "Kingdee.BOS.WebApi.ServicesStub.DynamicFormService.ExecuteBillQuery.common.kdsvc";

    static class Row {
        long id;
        String name;
        LocalDate day;
        BigDecimal amount;
        String remark;
    }

    public static void main(String[] args) throws Exception {
        boolean writeDelete = false;
        for (String a : args) {
            if ("--write-delete".equals(a)) {
                writeDelete = true;
            }
        }
        String outPath = "d:\\porject\\Zt_dismantling\\push-dry-run.txt";
        PrintWriter out = new PrintWriter(new OutputStreamWriter(
                Files.newOutputStream(Paths.get(outPath)), StandardCharsets.UTF_8), true);
        try {
            run(out, writeDelete);
        } catch (Exception e) {
            out.println("FATAL: " + e.getMessage());
            e.printStackTrace(out);
            throw e;
        } finally {
            out.close();
        }
        System.out.println("wrote " + outPath);
    }

    static void run(PrintWriter out, boolean writeDelete) throws Exception {
        Class.forName("com.mysql.cj.jdbc.Driver");
        String kingdeeUrl;
        String dbId;
        String kdUser;
        String kdPass;
        String org;
        String useOrg;
        try (Connection c = DriverManager.getConnection(
                "jdbc:mysql://localhost:3306/dismantling_platform?useSSL=false&serverTimezone=Asia/Shanghai&allowPublicKeyRetrieval=true",
                "root", "123456");
             Statement st = c.createStatement();
             ResultSet rs = st.executeQuery(
                     "SELECT kingdee_url, db_id, username, password, org_company_code, use_org_code "
                             + "FROM kingdee_account_config WHERE id=1")) {
            if (!rs.next()) {
                throw new IllegalStateException("no kingdee account");
            }
            kingdeeUrl = rs.getString(1);
            dbId = rs.getString(2);
            kdUser = rs.getString(3);
            kdPass = rs.getString(4);
            org = rs.getString(5);
            useOrg = rs.getString(6);
        }
        if (!kingdeeUrl.endsWith("/")) {
            kingdeeUrl = kingdeeUrl + "/";
        }
        out.println("mode=" + (writeDelete ? "WRITE_THEN_DELETE" : "DRY_RUN"));
        out.println("org=" + org + " useOrg=" + useOrg + " url=" + kingdeeUrl);

        List<Row> rows = loadOneUnmatchedDay();
        if (rows.isEmpty()) {
            out.println("no unmatched pushable rows");
            return;
        }
        LocalDate day = rows.get(0).day;
        out.println("pick day=" + day + " rows=" + rows.size());
        for (Row r : rows) {
            out.println("  id=" + r.id + " name=" + r.name + " amt=" + r.amount.toPlainString());
        }

        OkHttpClient client = new OkHttpClient.Builder()
                .connectTimeout(30, TimeUnit.SECONDS)
                .readTimeout(120, TimeUnit.SECONDS)
                .build();
        String sid = login(client, kingdeeUrl, dbId, kdUser, kdPass);
        out.println("kingdee login ok");

        String voucherGroupNumber = findVoucherGroupNumber(client, kingdeeUrl, sid);
        out.println("voucherGroupNumber=" + voucherGroupNumber);
        // 与业务配置一致：1403.03.01 历史转字单位编码是 T（勿用 ton/001）
        String unitNumber = "T";
        out.println("unitNumber=" + unitNumber);

        Map<String, List<Row>> bySupplier = new LinkedHashMap<>();
        BigDecimal totalAmt = BigDecimal.ZERO;
        BigDecimal totalTon = BigDecimal.ZERO;
        for (Row r : rows) {
            bySupplier.computeIfAbsent(r.name, k -> new ArrayList<>()).add(r);
            totalAmt = totalAmt.add(r.amount);
            totalTon = totalTon.add(tonnage(r.remark));
        }
        totalAmt = totalAmt.setScale(2, RoundingMode.HALF_UP);
        totalTon = totalTon.setScale(2, RoundingMode.HALF_UP);

        String dayLabel = day.getMonthValue() + "月" + day.getDayOfMonth() + "日";
        LocalDate voucherDate = day.withDayOfMonth(day.lengthOfMonth());
        String debitExplain = dayLabel + "采购报废车" + rows.size() + "辆，"
                + strip(totalTon) + "吨，" + totalAmt.toPlainString() + "元。";

        JSONArray entity = new JSONArray();
        entity.add(buildDebit(debitExplain, totalAmt, "1403.03.01", unitNumber, totalTon));

        for (Map.Entry<String, List<Row>> e : bySupplier.entrySet()) {
            String name = e.getKey();
            List<Row> cars = e.getValue();
            BigDecimal sum = BigDecimal.ZERO;
            BigDecimal ton = BigDecimal.ZERO;
            for (Row c : cars) {
                sum = sum.add(c.amount);
                ton = ton.add(tonnage(c.remark));
            }
            sum = sum.setScale(2, RoundingMode.HALF_UP);
            ton = ton.setScale(2, RoundingMode.HALF_UP);
            String creditExplain = dayLabel + "采购" + name + cars.size() + "辆车，"
                    + strip(ton) + "吨，" + sum.toPlainString() + "元。";
            String supplierNo = findSupplier(client, kingdeeUrl, sid, useOrg, name);
            out.println("supplier " + name + " -> " + supplierNo);
            out.println("  credit: " + creditExplain);
            entity.add(buildCredit(creditExplain, sum, "2202.01", supplierNo));
        }

        JSONObject model = new JSONObject();
        model.put("FVOUCHERID", 0);
        model.put("FAccountBookID", num(org));
        model.put("FDate", voucherDate.toString());
        model.put("FYEAR", String.valueOf(voucherDate.getYear()));
        model.put("FPERIOD", String.valueOf(voucherDate.getMonthValue()));
        model.put("FVOUCHERGROUPID", num(voucherGroupNumber));
        model.put("FEntity", entity);

        out.println("debit: " + debitExplain);
        out.println("voucherDate=" + voucherDate + " entries=" + entity.size());

        if (!writeDelete) {
            out.println("DRY_RUN_OK: payload built, suppliers resolved, NO Save called");
            return;
        }

        out.println("calling Save...");
        KingdeeSaveResult saved = save(client, kingdeeUrl, sid, model, debitExplain);
        out.println("SAVE_OK id=" + saved.id + " no=" + saved.number);
        try {
            out.println("calling Delete id=" + saved.id + " ...");
            delete(client, kingdeeUrl, sid, saved.id);
            out.println("DELETE_OK");
        } catch (Exception delEx) {
            out.println("DELETE_FAIL: " + delEx.getMessage());
            out.println("NEED_MANUAL_DELETE voucherId=" + saved.id + " no=转" + saved.number);
            throw delEx;
        }
        // 本地未走 Spring 反写，无需清 retail_transfer_voucher
        out.println("WRITE_DELETE_OK: 已写入并删除，本地台账未改动");
    }

    static List<Row> loadOneUnmatchedDay() throws Exception {
        List<Row> all = new ArrayList<>();
        try (Connection c = DriverManager.getConnection(
                "jdbc:mysql://localhost:3306/dismantling_platform?useSSL=false&serverTimezone=Asia/Shanghai&allowPublicKeyRetrieval=true",
                "root", "123456");
             Statement st = c.createStatement();
             ResultSet rs = st.executeQuery(
                     "SELECT id, counterparty_name, trade_time, amount, remark "
                             + "FROM retail_transfer_voucher "
                             + "WHERE retail_flag=1 AND amount>0 "
                             + "AND (kingdee_exist_status IS NULL OR kingdee_exist_status<>1) "
                             + "AND (kingdee_exist_voucher_no IS NULL OR kingdee_exist_voucher_no='') "
                             + "AND (kingdee_voucher_no IS NULL OR kingdee_voucher_no='') "
                             + "ORDER BY trade_time, id LIMIT 200")) {
            while (rs.next()) {
                Row r = new Row();
                r.id = rs.getLong(1);
                r.name = rs.getString(2) == null ? "" : rs.getString(2).trim();
                java.sql.Timestamp ts = rs.getTimestamp(3);
                if (ts == null || r.name.isEmpty()) {
                    continue;
                }
                r.day = ts.toLocalDateTime().toLocalDate();
                r.amount = rs.getBigDecimal(4).setScale(2, RoundingMode.HALF_UP);
                r.remark = rs.getString(5);
                all.add(r);
            }
        }
        if (all.isEmpty()) {
            return all;
        }
        // 选车辆数最少的过磅日，降低试写影响面
        Map<LocalDate, List<Row>> byDay = new LinkedHashMap<>();
        for (Row r : all) {
            byDay.computeIfAbsent(r.day, k -> new ArrayList<>()).add(r);
        }
        LocalDate best = null;
        int bestSize = Integer.MAX_VALUE;
        for (Map.Entry<LocalDate, List<Row>> e : byDay.entrySet()) {
            if (e.getValue().size() < bestSize) {
                bestSize = e.getValue().size();
                best = e.getKey();
            }
        }
        return byDay.get(best);
    }

    static String login(OkHttpClient client, String base, String dbId, String user, String pass)
            throws Exception {
        JSONObject body = new JSONObject();
        body.put("acctId", dbId);
        body.put("userName", user);
        body.put("password", pass);
        body.put("lcid", "2052");
        String resp = post(client, base + LOGIN, null, body.toJSONString());
        JSONObject obj = JSON.parseObject(resp);
        if (obj.getIntValue("LoginResultType") != 1) {
            throw new RuntimeException("login fail: " + obj.getString("Message") + " / " + resp);
        }
        return obj.getString("KDSVCSessionId");
    }

    static String findVoucherGroupNumber(OkHttpClient client, String base, String sid) throws Exception {
        JSONObject data = new JSONObject();
        data.put("FormId", "BD_VOUCHERGROUP");
        data.put("FieldKeys", "FNumber,FName");
        data.put("FilterString", "FName='转'");
        data.put("TopRowCount", 1);
        JSONObject req = new JSONObject();
        req.put("data", data);
        String resp = post(client, base + BILL_QUERY, sid, req.toJSONString());
        JSONArray arr = JSON.parseArray(resp);
        if (arr == null || arr.isEmpty()) {
            throw new RuntimeException("未找到凭证字「转」: " + resp);
        }
        Object first = arr.get(0);
        if (first instanceof JSONArray) {
            return ((JSONArray) first).getString(0);
        }
        throw new RuntimeException("凭证字查询格式异常: " + resp);
    }

    static String findUnitNumber(OkHttpClient client, String base, String sid, String name)
            throws Exception {
        JSONObject data = new JSONObject();
        data.put("FormId", "BD_UNIT");
        data.put("FieldKeys", "FNumber,FName");
        data.put("FilterString", "FName='" + name + "'");
        data.put("TopRowCount", 1);
        JSONObject req = new JSONObject();
        req.put("data", data);
        String resp = post(client, base + BILL_QUERY, sid, req.toJSONString());
        JSONArray arr = JSON.parseArray(resp);
        if (arr == null || arr.isEmpty()) {
            throw new RuntimeException("未找到计量单位「" + name + "」: " + resp);
        }
        Object first = arr.get(0);
        if (first instanceof JSONArray) {
            return ((JSONArray) first).getString(0);
        }
        throw new RuntimeException("单位查询格式异常: " + resp);
    }

    static String findSupplier(OkHttpClient client, String base, String sid, String useOrg, String name)
            throws Exception {
        String filter = "FName='" + name.replace("'", "''") + "'";
        if (useOrg != null && !useOrg.trim().isEmpty()) {
            filter = filter + " and FUseOrgId.FNumber='" + useOrg.trim() + "'";
        }
        JSONObject data = new JSONObject();
        data.put("FormId", "BD_Supplier");
        data.put("FieldKeys", "FNumber,FName");
        data.put("FilterString", filter);
        data.put("TopRowCount", 5);
        JSONObject req = new JSONObject();
        req.put("data", data);
        String resp = post(client, base + BILL_QUERY, sid, req.toJSONString());
        JSONArray arr = JSON.parseArray(resp);
        if (arr == null || arr.isEmpty()) {
            // 不带组织再试
            data.put("FilterString", "FName='" + name.replace("'", "''") + "'");
            resp = post(client, base + BILL_QUERY, sid, req.toJSONString());
            arr = JSON.parseArray(resp);
        }
        if (arr == null || arr.isEmpty()) {
            throw new RuntimeException("未在金蝶供应商档案找到「" + name + "」");
        }
        Object first = arr.get(0);
        if (first instanceof JSONArray) {
            return ((JSONArray) first).getString(0);
        }
        throw new RuntimeException("供应商查询格式异常: " + resp);
    }

    static class KingdeeSaveResult {
        String id;
        String number;
    }

    static KingdeeSaveResult save(OkHttpClient client, String base, String sid, JSONObject model,
                                  String explanation) throws Exception {
        JSONObject data = new JSONObject();
        data.put("ValidateFlag", true);
        data.put("NumberSearch", true);
        data.put("IsVerifyBaseDataField", false);
        data.put("IsEntryBatchFill", true);
        data.put("IsDeleteEntry", true);
        data.put("NeedReturnFields", new String[]{"FVOUCHERID", "FVOUCHERGROUPNO"});
        data.put("Model", model);
        JSONObject req = new JSONObject();
        req.put("formid", "GL_VOUCHER");
        req.put("data", data);
        String resp = post(client, base + SAVE, sid, req.toJSONString());
        JSONObject result = extractResult(resp);
        JSONObject status = result.getJSONObject("ResponseStatus");
        if (status != null && !status.getBooleanValue("IsSuccess")) {
            throw new RuntimeException("Save fail: " + status.toJSONString());
        }
        KingdeeSaveResult r = new KingdeeSaveResult();
        r.id = result.getString("Id");
        if (r.id == null || r.id.isEmpty()) {
            JSONArray se = status != null ? status.getJSONArray("SuccessEntitys") : null;
            if (se != null && !se.isEmpty()) {
                r.id = se.getJSONObject(0).getString("Id");
            }
        }
        JSONArray need = result.getJSONArray("NeedReturnData");
        if (need != null && !need.isEmpty()) {
            r.number = need.getJSONObject(0).getString("FVOUCHERGROUPNO");
            if (r.id == null || r.id.isEmpty()) {
                r.id = need.getJSONObject(0).getString("FVOUCHERID");
            }
        }
        if (r.id == null || r.id.isEmpty()) {
            throw new RuntimeException("Save ok but no voucher id: " + resp);
        }
        return r;
    }

    static void delete(OkHttpClient client, String base, String sid, String id) throws Exception {
        JSONObject data = new JSONObject();
        data.put("CreateOrgId", 0);
        data.put("Numbers", new String[]{});
        data.put("Ids", id);
        JSONObject req = new JSONObject();
        req.put("formid", "GL_VOUCHER");
        req.put("data", data);
        String resp = post(client, base + DELETE, sid, req.toJSONString());
        JSONObject result = extractResult(resp);
        JSONObject status = result.getJSONObject("ResponseStatus");
        if (status != null && !status.getBooleanValue("IsSuccess")) {
            throw new RuntimeException("Delete fail: " + status.toJSONString());
        }
    }

    static JSONObject extractResult(String responseBody) {
        String trimmed = responseBody.trim();
        if (trimmed.startsWith("[")) {
            JSONArray outer = JSON.parseArray(trimmed);
            Object first = outer.get(0);
            if (first instanceof JSONObject) {
                JSONObject o = (JSONObject) first;
                return o.getJSONObject("Result") != null ? o.getJSONObject("Result") : o;
            }
        }
        JSONObject o = JSON.parseObject(trimmed);
        return o.getJSONObject("Result") != null ? o.getJSONObject("Result") : o;
    }

    static JSONObject buildDebit(String explain, BigDecimal amount, String account,
                                 String unit, BigDecimal ton) {
        JSONObject e = baseEntry(explain, account);
        e.put("FDEBIT", amount.toPlainString());
        e.put("FCREDIT", 0);
        e.put("FAMOUNTFOR", amount.toPlainString());
        e.put("FUnitId", num(unit));
        if (ton != null && ton.compareTo(BigDecimal.ZERO) > 0) {
            e.put("FQty", strip(ton));
            e.put("FPrice", amount.divide(ton, 6, RoundingMode.HALF_UP).stripTrailingZeros().toPlainString());
        } else {
            e.put("FQty", "1");
            e.put("FPrice", amount.toPlainString());
        }
        return e;
    }

    static JSONObject buildCredit(String explain, BigDecimal amount, String account, String supplierNo) {
        JSONObject e = baseEntry(explain, account);
        e.put("FDEBIT", 0);
        e.put("FCREDIT", amount.toPlainString());
        JSONObject detailId = new JSONObject();
        detailId.put("FDETAILID__FFLEX4", num(supplierNo));
        e.put("FDetailID", detailId);
        return e;
    }

    static JSONObject baseEntry(String explain, String account) {
        JSONObject e = new JSONObject();
        e.put("FEntryID", 0);
        e.put("FEXPLANATION", explain);
        e.put("FACCOUNTID", num(account));
        e.put("FCURRENCYID", num("PRE001"));
        e.put("FEXCHANGERATETYPE", num("HLTX01_SYS"));
        e.put("FEXCHANGERATE", 1);
        return e;
    }

    static JSONObject num(String n) {
        JSONObject o = new JSONObject();
        o.put("FNumber", n);
        return o;
    }

    static BigDecimal tonnage(String remark) {
        if (remark == null) {
            return BigDecimal.ZERO;
        }
        Matcher m = TONNAGE.matcher(remark);
        if (!m.find()) {
            return BigDecimal.ZERO;
        }
        try {
            return new BigDecimal(m.group(1));
        } catch (Exception e) {
            return BigDecimal.ZERO;
        }
    }

    static String strip(BigDecimal v) {
        return v.stripTrailingZeros().toPlainString();
    }

    static String post(OkHttpClient client, String url, String sid, String json) throws Exception {
        Request.Builder b = new Request.Builder().url(url)
                .post(RequestBody.create(json, MT))
                .addHeader("Content-Type", "application/json; charset=utf-8");
        if (sid != null && !sid.isEmpty()) {
            b.addHeader("kdservice-sessionid", sid);
        }
        try (Response resp = client.newCall(b.build()).execute()) {
            String body = resp.body() != null ? resp.body().string() : "";
            if (!resp.isSuccessful()) {
                throw new RuntimeException("HTTP " + resp.code() + " " + body);
            }
            return body;
        }
    }
}
