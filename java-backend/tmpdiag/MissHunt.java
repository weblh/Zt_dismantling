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
import java.sql.ResultSet;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.TimeUnit;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 对照未命中台账 vs 金蝶转字采购贷方，分类：可救 / 真漏录 / 日期偏差。
 */
public class MissHunt {
    static final MediaType MT = MediaType.parse("application/json; charset=utf-8");
    static final Pattern DAY_CN = Pattern.compile("(\\d{1,2})\\s*月\\s*(\\d{1,2})\\s*日");
    static final Pattern DAY_DOT = Pattern.compile("(\\d{1,2})[./\\-](\\d{1,2})\\s*日?\\s*采购");
    static final Pattern VEH = Pattern.compile("(\\d+)\\s*辆");
    static final String FIELDS = "FDate,FYear,FPeriod,FVOUCHERGROUPID.FName,FVOUCHERGROUPNO,FExplanation,"
            + "FAccountID.FNumber,FAccountID.FName,FCurrencyID.FName,FAmountFor,FDebit,FCredit,"
            + "FCreatorId.FName,FCheckerId.FName,FAccountBookID.FNumber";

    static class Credit {
        String word;
        String no;
        String date;
        String period;
        String explanation;
        String account;
        BigDecimal amount;
        String bizDay; // M.D
        int vehicles;
        boolean used;

        String label() {
            return word + no + " " + amount.toPlainString() + "/" + (bizDay != null ? bizDay : "?")
                    + " 「" + truncate(explanation, 40) + "」";
        }
    }

    static class Group {
        String name;
        String day; // yyyy-MM-dd
        int rows;
        int dateRows;
        int yijiaRows;
        BigDecimal amt;
        BigDecimal dateAmt;
        String sheetHint;
    }

    public static void main(String[] args) throws Exception {
        String outPath = "d:\\porject\\Zt_dismantling\\match-miss-hunt.txt";
        PrintWriter out = new PrintWriter(new OutputStreamWriter(
                Files.newOutputStream(Paths.get(outPath)), StandardCharsets.UTF_8), true);
        try {
            run(out);
        } catch (Exception e) {
            out.println("FATAL: " + e.getMessage());
            e.printStackTrace(out);
            throw e;
        } finally {
            out.close();
        }
        System.out.println("wrote " + outPath);
    }

    static void run(PrintWriter out) throws Exception {
        Class.forName("com.mysql.cj.jdbc.Driver");
        String url;
        String dbId;
        String user;
        String pass;
        String org;
        try (Connection c = DriverManager.getConnection(
                "jdbc:mysql://localhost:3306/dismantling_platform?useSSL=false&serverTimezone=Asia/Shanghai&allowPublicKeyRetrieval=true",
                "root", "123456");
             Statement st = c.createStatement();
             ResultSet rs = st.executeQuery(
                     "SELECT kingdee_url, db_id, username, password, org_company_code "
                             + "FROM kingdee_account_config WHERE id=1")) {
            if (!rs.next()) {
                throw new IllegalStateException("no kingdee account");
            }
            url = rs.getString(1);
            dbId = rs.getString(2);
            user = rs.getString(3);
            pass = rs.getString(4);
            org = rs.getString(5);
        }
        if (!url.endsWith("/")) {
            url = url + "/";
        }
        out.println("org=" + org + " user=" + user + " url=" + url);

        List<Group> groups = loadMissGroups();
        out.println("unmatched groups=" + groups.size());

        OkHttpClient client = new OkHttpClient.Builder()
                .connectTimeout(30, TimeUnit.SECONDS)
                .readTimeout(120, TimeUnit.SECONDS)
                .build();
        String sid = login(client, url, dbId, user, pass);
        out.println("login ok");

        List<Credit> pool = new ArrayList<>();
        for (String period : new String[]{"202608", "202609", "202610", "202611"}) {
            List<Credit> rows = queryCredits(client, url, sid, org, period);
            out.println("period " + period + " purchase-credits=" + rows.size());
            pool.addAll(rows);
        }
        out.println("pool total=" + pool.size());

        // mark credits already matched by date-sheet hits in DB
        markUsedByDbHits(pool, out);

        Map<String, Integer> cat = new LinkedHashMap<>();
        cat.put("A_exact_unused", 0);
        cat.put("B_fuzzy_unused", 0);
        cat.put("C_exact_but_used", 0);
        cat.put("D_fuzzy_but_used", 0);
        cat.put("E_name_other_amt", 0);
        cat.put("F_name_absent", 0);
        cat.put("G_oct20_date_sheet", 0);

        int shown = 0;
        BigDecimal recoverableAmt = BigDecimal.ZERO;
        int recoverableRows = 0;
        BigDecimal absentAmt = BigDecimal.ZERO;
        int absentRows = 0;

        out.println();
        out.println("==== group detail (top) ====");
        List<Group> sorted = new ArrayList<>(groups);
        sorted.sort((a, b) -> b.amt.compareTo(a.amt));

        for (Group g : sorted) {
            boolean oct20 = g.day != null && g.day.endsWith("-10-20") && g.dateRows > 0;
            Credit exactUnused = null;
            Credit exactUsed = null;
            Credit fuzzyUnused = null;
            Credit fuzzyUsed = null;
            List<Credit> sameName = new ArrayList<>();

            for (Credit e : pool) {
                if (!hasName(e.explanation, g.name)) {
                    continue;
                }
                sameName.add(e);
                boolean exact = e.amount.compareTo(g.amt) == 0
                        || (g.dateAmt != null && g.dateAmt.compareTo(BigDecimal.ZERO) > 0
                        && e.amount.compareTo(g.dateAmt) == 0);
                if (exact) {
                    if (!e.used && exactUnused == null) {
                        exactUnused = e;
                    }
                    if (e.used && exactUsed == null) {
                        exactUsed = e;
                    }
                }
                if (fuzzyOk(g, e)) {
                    if (!e.used && fuzzyUnused == null) {
                        fuzzyUnused = e;
                    }
                    if (e.used && fuzzyUsed == null) {
                        fuzzyUsed = e;
                    }
                }
            }

            String key;
            Credit pick = null;
            if (exactUnused != null) {
                key = "A_exact_unused";
                pick = exactUnused;
                recoverableAmt = recoverableAmt.add(g.amt);
                recoverableRows += g.rows;
            } else if (fuzzyUnused != null) {
                key = "B_fuzzy_unused";
                pick = fuzzyUnused;
                recoverableAmt = recoverableAmt.add(g.amt);
                recoverableRows += g.rows;
            } else if (exactUsed != null) {
                key = "C_exact_but_used";
                pick = exactUsed;
            } else if (fuzzyUsed != null) {
                key = "D_fuzzy_but_used";
                pick = fuzzyUsed;
            } else if (!sameName.isEmpty()) {
                key = "E_name_other_amt";
            } else {
                key = "F_name_absent";
                absentAmt = absentAmt.add(g.amt);
                absentRows += g.rows;
            }
            if (oct20) {
                cat.put("G_oct20_date_sheet", cat.get("G_oct20_date_sheet") + 1);
            }
            cat.put(key, cat.get(key) + 1);

            if (shown < 40 || key.startsWith("A") || key.startsWith("B") || oct20) {
                out.println(String.format(
                        "[%s] %s %s rows=%d(date%d/yijia%d) amt=%s dateAmt=%s | %s",
                        key, g.name, g.day, g.rows, g.dateRows, g.yijiaRows,
                        g.amt.toPlainString(),
                        g.dateAmt == null ? "-" : g.dateAmt.toPlainString(),
                        pick != null ? pick.label() : nearestLabel(sameName, g.amt)));
                shown++;
            }
            if (exactUnused != null) {
                exactUnused.used = true;
            } else if (fuzzyUnused != null) {
                fuzzyUnused.used = true;
            }
        }

        out.println();
        out.println("==== category counts (by supplier-day group) ====");
        for (Map.Entry<String, Integer> e : cat.entrySet()) {
            out.println(e.getKey() + "=" + e.getValue());
        }
        out.println("recoverable rows~=" + recoverableRows + " amt~=" + recoverableAmt.toPlainString());
        out.println("name-absent rows~=" + absentRows + " amt~=" + absentAmt.toPlainString());

        // name presence for top miss suppliers
        out.println();
        out.println("==== top miss suppliers vs kingdee name hits ====");
        Map<String, BigDecimal> missByName = new HashMap<>();
        Map<String, Integer> missRowsByName = new HashMap<>();
        for (Group g : groups) {
            missByName.merge(g.name, g.amt, BigDecimal::add);
            missRowsByName.merge(g.name, g.rows, Integer::sum);
        }
        List<Map.Entry<String, BigDecimal>> top = new ArrayList<>(missByName.entrySet());
        top.sort((a, b) -> b.getValue().compareTo(a.getValue()));
        for (int i = 0; i < Math.min(20, top.size()); i++) {
            String name = top.get(i).getKey();
            List<String> hits = new ArrayList<>();
            for (Credit e : pool) {
                if (hasName(e.explanation, name) && hits.size() < 5) {
                    hits.add(e.amount.toPlainString() + "/" + e.bizDay);
                }
            }
            out.println(name + " missRows=" + missRowsByName.get(name)
                    + " missAmt=" + top.get(i).getValue().toPlainString()
                    + " kd=" + (hits.isEmpty() ? "无" : String.join(" | ", hits)));
        }

        // Oct20 dedicated
        out.println();
        out.println("==== Oct20 date-sheet hunt ====");
        for (Group g : groups) {
            if (g.day == null || !g.day.endsWith("-10-20") || g.dateRows <= 0) {
                continue;
            }
            out.println("-- " + g.name + " dateAmt=" + g.dateAmt + " cars=" + g.dateRows);
            int n = 0;
            for (Credit e : pool) {
                if (!hasName(e.explanation, g.name)) {
                    continue;
                }
                BigDecimal base = g.dateAmt.max(e.amount);
                BigDecimal rel = g.dateAmt.subtract(e.amount).abs()
                        .divide(base, 4, RoundingMode.HALF_UP);
                out.println("   " + e.label() + " rel=" + rel + " used=" + e.used);
                if (++n >= 8) {
                    break;
                }
            }
            if (n == 0) {
                // amount hunt any name
                for (Credit e : pool) {
                    if (e.amount.compareTo(g.dateAmt) == 0) {
                        out.println("   AMT-HIT any-name " + e.label());
                    }
                }
            }
        }
    }

    static List<Group> loadMissGroups() throws Exception {
        String sql = ""
                + "SELECT counterparty_name, DATE(trade_time) d, "
                + " COUNT(*) rows_n, "
                + " SUM(remark LIKE '%[议价]%') yijia_n, "
                + " SUM(remark NOT LIKE '%[议价]%') date_n, "
                + " ROUND(SUM(amount),2) amt, "
                + " ROUND(SUM(CASE WHEN remark NOT LIKE '%[议价]%' THEN amount ELSE 0 END),2) date_amt "
                + "FROM retail_transfer_voucher "
                + "WHERE retail_flag=1 AND kingdee_exist_status=2 "
                + "GROUP BY counterparty_name, DATE(trade_time) "
                + "ORDER BY amt DESC";
        List<Group> list = new ArrayList<>();
        try (Connection c = DriverManager.getConnection(
                "jdbc:mysql://localhost:3306/dismantling_platform?useSSL=false&serverTimezone=Asia/Shanghai&allowPublicKeyRetrieval=true",
                "root", "123456");
             Statement st = c.createStatement();
             ResultSet rs = st.executeQuery(sql)) {
            while (rs.next()) {
                Group g = new Group();
                g.name = rs.getString(1);
                g.day = rs.getString(2);
                g.rows = rs.getInt(3);
                g.yijiaRows = rs.getInt(4);
                g.dateRows = rs.getInt(5);
                g.amt = rs.getBigDecimal(6).setScale(2, RoundingMode.HALF_UP);
                g.dateAmt = rs.getBigDecimal(7).setScale(2, RoundingMode.HALF_UP);
                list.add(g);
            }
        }
        return list;
    }

    static void markUsedByDbHits(List<Credit> pool, PrintWriter out) throws Exception {
        // 已命中的 EXIST 凭证号
        Set<String> usedNos = new HashSet<>();
        try (Connection c = DriverManager.getConnection(
                "jdbc:mysql://localhost:3306/dismantling_platform?useSSL=false&serverTimezone=Asia/Shanghai&allowPublicKeyRetrieval=true",
                "root", "123456");
             Statement st = c.createStatement();
             ResultSet rs = st.executeQuery(
                     "SELECT DISTINCT kingdee_exist_voucher_word, kingdee_exist_voucher_no "
                             + "FROM retail_transfer_voucher "
                             + "WHERE retail_flag=1 AND kingdee_exist_status=1 "
                             + "AND kingdee_exist_voucher_no IS NOT NULL")) {
            while (rs.next()) {
                usedNos.add(nullToEmpty(rs.getString(1)) + "|" + nullToEmpty(rs.getString(2)));
            }
        }
        int marked = 0;
        for (Credit e : pool) {
            if (usedNos.contains(nullToEmpty(e.word) + "|" + nullToEmpty(e.no))) {
                e.used = true;
                marked++;
            }
        }
        out.println("marked used by DB hits voucherNos~=" + usedNos.size() + " creditsMarked=" + marked);
    }

    static boolean fuzzyOk(Group g, Credit e) {
        BigDecimal target = (g.dateAmt != null && g.dateAmt.compareTo(BigDecimal.ZERO) > 0)
                ? g.dateAmt : g.amt;
        int cars = g.dateRows > 0 ? g.dateRows : g.rows;
        if (e.vehicles > 0 && Math.abs(e.vehicles - cars) > 1) {
            return false;
        }
        BigDecimal base = target.max(e.amount);
        if (base.compareTo(BigDecimal.ZERO) <= 0) {
            return false;
        }
        BigDecimal rel = target.subtract(e.amount).abs().divide(base, 4, RoundingMode.HALF_UP);
        if (rel.compareTo(new BigDecimal("0.05")) > 0) {
            return false;
        }
        // same month preferred; allow adjacent month within 5% for hunt only
        if (g.day == null || g.day.length() < 7 || e.bizDay == null) {
            return true;
        }
        try {
            int gm = Integer.parseInt(g.day.substring(5, 7));
            String[] p = e.bizDay.split("\\.");
            int em = Integer.parseInt(p[0]);
            return Math.abs(gm - em) <= 1;
        } catch (Exception ex) {
            return true;
        }
    }

    static String nearestLabel(List<Credit> sameName, BigDecimal amt) {
        if (sameName == null || sameName.isEmpty()) {
            return "无同名贷方";
        }
        sameName.sort(Comparator.comparing(c -> c.amount.subtract(amt).abs()));
        return "nearest " + sameName.get(0).label();
    }

    static String login(OkHttpClient client, String base, String dbId, String user, String pass) throws Exception {
        JSONObject body = new JSONObject();
        body.put("acctId", dbId);
        body.put("userName", user);
        body.put("password", pass);
        body.put("lcid", "2052");
        Request req = new Request.Builder()
                .url(base + "Kingdee.BOS.WebApi.ServicesStub.AuthService.ValidateUser.common.kdsvc")
                .post(RequestBody.create(body.toJSONString(), MT))
                .build();
        try (Response resp = client.newCall(req).execute()) {
            String text = resp.body().string();
            JSONObject j = JSON.parseObject(text);
            if (j.getIntValue("LoginResultType") != 1) {
                throw new IllegalStateException("login fail: " + j.getString("Message"));
            }
            return j.getString("KDSVCSessionId");
        }
    }

    static List<Credit> queryCredits(OkHttpClient client, String base, String sid, String org, String yyyymm)
            throws Exception {
        String year = yyyymm.substring(0, 4);
        String period = String.valueOf(Integer.parseInt(yyyymm.substring(4)));
        String filter = "FYear=" + year + " and FPeriod=" + period
                + " and FAccountBookID.FNumber='" + org + "'";
        JSONObject data = new JSONObject();
        data.put("FormId", "GL_VOUCHER");
        data.put("FieldKeys", FIELDS);
        data.put("FilterString", filter);
        data.put("StartRow", 0);
        data.put("Limit", 20000);
        JSONObject root = new JSONObject();
        root.put("data", data);
        Request req = new Request.Builder()
                .url(base + "Kingdee.BOS.WebApi.ServicesStub.DynamicFormService.ExecuteBillQuery.common.kdsvc")
                .addHeader("kdservice-sessionid", sid)
                .post(RequestBody.create(root.toJSONString(), MT))
                .build();
        List<Credit> out = new ArrayList<>();
        try (Response resp = client.newCall(req).execute()) {
            String text = resp.body().string();
            JSONArray arr = JSON.parseArray(text);
            if (arr == null) {
                return out;
            }
            for (int i = 0; i < arr.size(); i++) {
                Object rowObj = arr.get(i);
                if (!(rowObj instanceof JSONArray)) {
                    continue;
                }
                JSONArray row = (JSONArray) rowObj;
                if (row.size() < 12) {
                    continue;
                }
                String word = str(row.get(3));
                if (!"转".equals(word) && !"转账".equals(word)) {
                    continue;
                }
                String explanation = str(row.get(5));
                String account = str(row.get(6));
                BigDecimal credit = dec(row.get(11));
                if (credit == null || credit.compareTo(BigDecimal.ZERO) == 0) {
                    continue;
                }
                boolean payable = account.startsWith("2202") || account.startsWith("2241");
                boolean purchase = explanation.contains("采购") && explanation.contains("辆");
                if (!payable && !purchase) {
                    continue;
                }
                if (!purchase) {
                    continue; // 只要采购贷方
                }
                Credit c = new Credit();
                c.word = word;
                c.no = str(row.get(4));
                c.date = str(row.get(0));
                c.period = yyyymm;
                c.explanation = explanation;
                c.account = account;
                c.amount = credit.abs().setScale(2, RoundingMode.HALF_UP);
                c.bizDay = extractBizDay(explanation);
                c.vehicles = extractVeh(explanation);
                out.add(c);
            }
        }
        return out;
    }

    static String extractBizDay(String exp) {
        if (exp == null) {
            return null;
        }
        Matcher cn = DAY_CN.matcher(exp);
        if (cn.find()) {
            return Integer.parseInt(cn.group(1)) + "." + Integer.parseInt(cn.group(2));
        }
        Matcher dot = DAY_DOT.matcher(exp);
        if (dot.find()) {
            return Integer.parseInt(dot.group(1)) + "." + Integer.parseInt(dot.group(2));
        }
        return null;
    }

    static int extractVeh(String exp) {
        if (exp == null) {
            return 0;
        }
        Matcher m = VEH.matcher(exp);
        if (!m.find()) {
            return 0;
        }
        try {
            return Integer.parseInt(m.group(1));
        } catch (Exception e) {
            return 0;
        }
    }

    static boolean hasName(String explanation, String name) {
        if (explanation == null || name == null) {
            return false;
        }
        String exp = explanation.replace(" ", "").replace("　", "");
        String n = name.trim().replace(" ", "").replace("　", "");
        if (exp.contains(n)) {
            return true;
        }
        Matcher alias = Pattern.compile("（([^）]+)）|\\(([^)]+)\\)").matcher(exp);
        while (alias.find()) {
            String a = alias.group(1) != null ? alias.group(1) : alias.group(2);
            if (a != null && a.replace(" ", "").replace("　", "").contains(n)) {
                return true;
            }
        }
        return false;
    }

    static BigDecimal dec(Object o) {
        if (o == null) {
            return null;
        }
        try {
            return new BigDecimal(String.valueOf(o)).setScale(2, RoundingMode.HALF_UP);
        } catch (Exception e) {
            return null;
        }
    }

    static String str(Object o) {
        return o == null ? "" : String.valueOf(o).trim();
    }

    static String nullToEmpty(String s) {
        return s == null ? "" : s.trim();
    }

    static String truncate(String s, int n) {
        if (s == null) {
            return "";
        }
        return s.length() <= n ? s : s.substring(0, n) + "…";
    }
}
