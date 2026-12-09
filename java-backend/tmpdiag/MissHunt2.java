import com.alibaba.fastjson.*;
import okhttp3.*;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.sql.*;
import java.util.*;
import java.util.concurrent.TimeUnit;
import java.util.regex.*;
import java.io.*;

public class MissHunt2 {
  static final MediaType MT = MediaType.parse("application/json; charset=utf-8");
  static final Pattern DAY_CN = Pattern.compile("(\\d{1,2})\\s*月\\s*(\\d{1,2})\\s*日");
  static final Pattern VEH = Pattern.compile("(\\d+)\\s*辆");
  static final String FIELDS = "FDate,FYear,FPeriod,FVOUCHERGROUPID.FName,FVOUCHERGROUPNO,FExplanation,"
      + "FAccountID.FNumber,FAccountID.FName,FCurrencyID.FName,FAmountFor,FDebit,FCredit,"
      + "FCreatorId.FName,FCheckerId.FName,FAccountBookID.FNumber";

  static class C { String word,no,exp,biz; BigDecimal amt; int veh; String key(){return word+"|"+no+"|"+amt.toPlainString()+"|"+biz+"|"+exp;} }
  public static void main(String[] a) throws Exception {
    PrintWriter out = new PrintWriter(new OutputStreamWriter(Files.newOutputStream(Paths.get("d:\\porject\\Zt_dismantling\\match-miss-hunt2.txt")), StandardCharsets.UTF_8), true);
    Class.forName("com.mysql.cj.jdbc.Driver");
    String url,dbId,user,pass,org;
    try (java.sql.Connection c = DriverManager.getConnection("jdbc:mysql://localhost:3306/dismantling_platform?useSSL=false&serverTimezone=Asia/Shanghai&allowPublicKeyRetrieval=true","root","123456");
         Statement st=c.createStatement(); ResultSet rs=st.executeQuery("SELECT kingdee_url,db_id,username,password,org_company_code FROM kingdee_account_config WHERE id=1")) {
      rs.next(); url=rs.getString(1); dbId=rs.getString(2); user=rs.getString(3); pass=rs.getString(4); org=rs.getString(5);
    }
    if (!url.endsWith("/")) url+="/";
    OkHttpClient client=new OkHttpClient.Builder().readTimeout(120,TimeUnit.SECONDS).build();
    String sid=login(client,url,dbId,user,pass);
    List<C> pool=new ArrayList<>();
    for (String p: new String[]{"202608","202609","202610","202611"}) pool.addAll(query(client,url,sid,org,p));
    out.println("pool="+pool.size());

    // Build set of credits consumed by matched date-sheet groups: same name + amount equals date-sheet day sum
    Map<String,String> consumed = new HashMap<>(); // creditKey -> matched day
    try (java.sql.Connection c = DriverManager.getConnection("jdbc:mysql://localhost:3306/dismantling_platform?useSSL=false&serverTimezone=Asia/Shanghai&allowPublicKeyRetrieval=true","root","123456");
         Statement st=c.createStatement();
         ResultSet rs=st.executeQuery(
           "SELECT counterparty_name, DATE(trade_time) d, ROUND(SUM(CASE WHEN remark NOT LIKE '%[议价]%' THEN amount ELSE 0 END),2) date_amt, "+
           "ROUND(SUM(amount),2) all_amt, SUM(remark NOT LIKE '%[议价]%') date_n "+
           "FROM retail_transfer_voucher WHERE retail_flag=1 AND kingdee_exist_status=1 "+
           "GROUP BY counterparty_name, DATE(trade_time)")) {
      while (rs.next()) {
        String name=rs.getString(1); String day=rs.getString(2);
        BigDecimal dateAmt=rs.getBigDecimal(3); BigDecimal allAmt=rs.getBigDecimal(4); int dateN=rs.getInt(5);
        BigDecimal target = dateN>0 ? dateAmt : allAmt;
        for (C e: pool) {
          if (!hasName(e.exp,name)) continue;
          if (e.amt.compareTo(target)==0) {
            consumed.put(e.key(), name+"@"+day);
          }
        }
      }
    }
    out.println("creditsConsumedByExactDateSheetAmt="+consumed.size());

    // Reclassify miss groups with precise consumption
    int A=0,B=0,D=0,E=0,F=0;
    BigDecimal bAmt=BigDecimal.ZERO; int bRows=0;
    BigDecimal dAmt=BigDecimal.ZERO; int dRows=0;
    try (java.sql.Connection c = DriverManager.getConnection("jdbc:mysql://localhost:3306/dismantling_platform?useSSL=false&serverTimezone=Asia/Shanghai&allowPublicKeyRetrieval=true","root","123456");
         Statement st=c.createStatement();
         ResultSet rs=st.executeQuery(
           "SELECT counterparty_name, DATE(trade_time) d, COUNT(*) n, "+
           "SUM(remark LIKE '%[议价]%') y, SUM(remark NOT LIKE '%[议价]%') dt, "+
           "ROUND(SUM(amount),2) amt, ROUND(SUM(CASE WHEN remark NOT LIKE '%[议价]%' THEN amount ELSE 0 END),2) date_amt "+
           "FROM retail_transfer_voucher WHERE retail_flag=1 AND kingdee_exist_status=2 "+
           "GROUP BY counterparty_name, DATE(trade_time) ORDER BY amt DESC")) {
      Set<String> newlyUsed = new HashSet<>();
      while (rs.next()) {
        String name=rs.getString(1); String day=rs.getString(2); int n=rs.getInt(3);
        int y=rs.getInt(4); int dt=rs.getInt(5);
        BigDecimal amt=rs.getBigDecimal(6); BigDecimal dateAmt=rs.getBigDecimal(7);
        BigDecimal target = dt>0 && dateAmt.compareTo(BigDecimal.ZERO)>0 ? dateAmt : amt;
        int cars = dt>0 ? dt : n;
        C exactFree=null, fuzzyFree=null, fuzzyUsed=null;
        boolean anyName=false;
        for (C e: pool) {
          if (!hasName(e.exp,name)) continue;
          anyName=true;
          boolean taken = consumed.containsKey(e.key()) || newlyUsed.contains(e.key());
          if (e.amt.compareTo(target)==0) {
            if (!taken && exactFree==null) exactFree=e;
          }
          if (fuzzy(target,cars,e)) {
            if (!taken && fuzzyFree==null) fuzzyFree=e;
            if (taken && fuzzyUsed==null) fuzzyUsed=e;
          }
        }
        if (exactFree!=null) { A++; newlyUsed.add(exactFree.key()); bAmt=bAmt.add(amt); bRows+=n; out.println("[A] "+name+" "+day+" "+amt+" -> "+exactFree.amt+"/"+exactFree.biz); }
        else if (fuzzyFree!=null) { B++; newlyUsed.add(fuzzyFree.key()); bAmt=bAmt.add(amt); bRows+=n;
          out.println("[B] "+name+" "+day+" rows="+n+" amt="+amt+" -> "+fuzzyFree.amt+"/"+fuzzyFree.biz+" "+trunc(fuzzyFree.exp,36)); }
        else if (fuzzyUsed!=null) { D++; dAmt=dAmt.add(amt); dRows+=n;
          if (D<=25) out.println("[D] "+name+" "+day+" rows="+n+" amt="+amt+" ~used "+fuzzyUsed.amt+"/"+fuzzyUsed.biz+" by "+consumed.get(fuzzyUsed.key())); }
        else if (anyName) E++;
        else F++;
      }
    }
    out.println("A_exact_free="+A);
    out.println("B_fuzzy_free="+B+" rows="+bRows+" amt="+bAmt);
    out.println("D_fuzzy_used="+D+" rows="+dRows+" amt="+dAmt);
    out.println("E_name_other="+E);
    out.println("F_absent="+F);

    // Kingdee Oct purchase days coverage
    Set<String> days=new TreeSet<>();
    for (C e: pool) if (e.biz!=null && e.biz.startsWith("10.")) days.add(e.biz);
    out.println("kingdee Oct bizDays="+days);

    // Unused purchase credits still free
    int free=0; BigDecimal freeAmt=BigDecimal.ZERO;
    List<String> samples=new ArrayList<>();
    for (C e: pool) {
      if (consumed.containsKey(e.key())) continue;
      free++; freeAmt=freeAmt.add(e.amt);
      if (samples.size()<30) samples.add(e.amt+"/"+e.biz+" "+trunc(e.exp,40));
    }
    out.println("freeCreditsApprox="+free+" freeAmt="+freeAmt);
    for (String s: samples) out.println("  free: "+s);
    out.close();
    System.out.println("ok");
  }
  static boolean fuzzy(BigDecimal target,int cars,C e){
    if (e.veh>0 && Math.abs(e.veh-cars)>1) return false;
    BigDecimal base=target.max(e.amt); if (base.signum()<=0) return false;
    return target.subtract(e.amt).abs().divide(base,4,RoundingMode.HALF_UP).compareTo(new BigDecimal("0.05"))<=0;
  }
  static boolean hasName(String exp,String name){
    if (exp==null||name==null) return false;
    String e=exp.replace(" ","").replace("　",""); String n=name.trim();
    return e.contains(n);
  }
  static String login(OkHttpClient client,String base,String dbId,String user,String pass) throws Exception {
    JSONObject body=new JSONObject(); body.put("acctId",dbId); body.put("userName",user); body.put("password",pass); body.put("lcid","2052");
    Request req=new Request.Builder().url(base+"Kingdee.BOS.WebApi.ServicesStub.AuthService.ValidateUser.common.kdsvc").post(RequestBody.create(body.toJSONString(),MT)).build();
    try(Response resp=client.newCall(req).execute()){ JSONObject j=JSON.parseObject(resp.body().string()); if(j.getIntValue("LoginResultType")!=1) throw new IllegalStateException(j.getString("Message")); return j.getString("KDSVCSessionId"); }
  }
  static List<C> query(OkHttpClient client,String base,String sid,String org,String yyyymm) throws Exception {
    String year=yyyymm.substring(0,4); String period=String.valueOf(Integer.parseInt(yyyymm.substring(4)));
    JSONObject data=new JSONObject(); data.put("FormId","GL_VOUCHER"); data.put("FieldKeys",FIELDS);
    data.put("FilterString","FYear="+year+" and FPeriod="+period+" and FAccountBookID.FNumber='"+org+"'");
    data.put("StartRow",0); data.put("Limit",20000);
    JSONObject root=new JSONObject(); root.put("data",data);
    Request req=new Request.Builder().url(base+"Kingdee.BOS.WebApi.ServicesStub.DynamicFormService.ExecuteBillQuery.common.kdsvc").addHeader("kdservice-sessionid",sid).post(RequestBody.create(root.toJSONString(),MT)).build();
    List<C> out=new ArrayList<>();
    try(Response resp=client.newCall(req).execute()){
      JSONArray arr=JSON.parseArray(resp.body().string()); if(arr==null) return out;
      for(int i=0;i<arr.size();i++){
        if(!(arr.get(i) instanceof JSONArray)) continue; JSONArray row=arr.getJSONArray(i);
        String word=String.valueOf(row.get(3)).trim(); if(!"转".equals(word)) continue;
        String exp=String.valueOf(row.get(5)); String acc=String.valueOf(row.get(6));
        BigDecimal credit=new BigDecimal(String.valueOf(row.get(11))).abs().setScale(2,RoundingMode.HALF_UP);
        if(credit.signum()==0) continue;
        if(!(exp.contains("采购")&&exp.contains("辆"))) continue;
        if(!(acc.startsWith("2202")||acc.startsWith("2241")||true)) {}
        C c=new C(); c.word=word; c.no=String.valueOf(row.get(4)); c.exp=exp; c.amt=credit;
        Matcher m=DAY_CN.matcher(exp); c.biz=m.find()?Integer.parseInt(m.group(1))+"."+Integer.parseInt(m.group(2)):null;
        Matcher v=VEH.matcher(exp); c.veh=v.find()?Integer.parseInt(v.group(1)):0; out.add(c);
      }
    }
    return out;
  }
  static String trunc(String s,int n){ return s==null?"": s.length()<=n?s:s.substring(0,n)+"..."; }
}
