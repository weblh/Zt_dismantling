package com.zuantan.dismantling.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.zuantan.dismantling.common.PageResult;
import com.zuantan.dismantling.dto.SalaryNotifyRequest;
import com.zuantan.dismantling.entity.SalaryDetail;
import com.zuantan.dismantling.entity.SysUser;
import com.zuantan.dismantling.mapper.SalaryDetailMapper;
import com.zuantan.dismantling.mapper.SysUserMapper;
import com.zuantan.dismantling.vo.SalaryDetailImportResultVO;
import com.zuantan.dismantling.vo.SalaryDetailVO;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;
import org.springframework.web.multipart.MultipartFile;

import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

@Service
public class SalaryDetailService {

    private static final DateTimeFormatter DT = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");

    private final SalaryDetailMapper salaryDetailMapper;
    private final SalaryDetailExcelParser excelParser;
    private final SysUserMapper sysUserMapper;
    private final DingtalkNotifyService dingtalkNotifyService;

    @Value("${dingtalk.login.frontend-callback:https://hxgc.cc/login}")
    private String frontendCallback;

    @Value("${dingtalk.notify.company-name:山西华成攒碳循环科技有限公司}")
    private String companyName;

    public SalaryDetailService(SalaryDetailMapper salaryDetailMapper,
                               SalaryDetailExcelParser excelParser,
                               SysUserMapper sysUserMapper,
                               DingtalkNotifyService dingtalkNotifyService) {
        this.salaryDetailMapper = salaryDetailMapper;
        this.excelParser = excelParser;
        this.sysUserMapper = sysUserMapper;
        this.dingtalkNotifyService = dingtalkNotifyService;
    }

    @Transactional
    public SalaryDetailImportResultVO importExcel(MultipartFile file, String periodYearMonth) {
        if (file == null || file.isEmpty()) {
            throw new RuntimeException("请上传 Excel 文件");
        }
        SalaryDetailExcelParser.ParseResult parsed;
        try {
            parsed = excelParser.parse(file.getInputStream(), periodYearMonth, file.getOriginalFilename());
        } catch (RuntimeException e) {
            throw e;
        } catch (Exception e) {
            throw new RuntimeException("解析 Excel 失败：" + e.getMessage(), e);
        }

        Map<String, SysUser> userByNickname = loadUsersByNickname();
        SalaryDetailImportResultVO result = new SalaryDetailImportResultVO();
        result.setPeriodYearMonth(parsed.getPeriodYearMonth());
        result.setPeriodLabel(parsed.getPeriodLabel());
        result.setTotalRows(parsed.getRows().size() + parsed.getSkippedInvalid());
        result.setSkippedInvalid(parsed.getSkippedInvalid());

        int imported = 0;
        int updated = 0;
        int matched = 0;
        LocalDateTime now = LocalDateTime.now();
        String sourceFile = file.getOriginalFilename();

        for (SalaryDetail row : parsed.getRows()) {
            row.setSourceFile(sourceFile);
            SysUser matchedUser = userByNickname.get(normalizeName(row.getEmployeeName()));
            if (matchedUser != null) {
                row.setMatchedUserId(matchedUser.getId());
                row.setDingtalkUserid(matchedUser.getDingtalkUserid());
                matched++;
            }
            SalaryDetail existing = salaryDetailMapper.selectOne(
                    new LambdaQueryWrapper<SalaryDetail>()
                            .eq(SalaryDetail::getFingerprint, row.getFingerprint())
                            .last("LIMIT 1"));
            if (existing != null) {
                row.setId(existing.getId());
                row.setNotifyStatus(existing.getNotifyStatus());
                row.setNotifyAt(existing.getNotifyAt());
                row.setNotifyError(existing.getNotifyError());
                row.setCreatedAt(existing.getCreatedAt());
                row.setUpdatedAt(now);
                salaryDetailMapper.updateById(row);
                updated++;
            } else {
                row.setNotifyStatus(SalaryDetail.NOTIFY_NONE);
                row.setCreatedAt(now);
                row.setUpdatedAt(now);
                salaryDetailMapper.insert(row);
                imported++;
            }
        }
        result.setImported(imported);
        result.setUpdated(updated);
        result.setMatchedUsers(matched);
        return result;
    }

    public PageResult<List<SalaryDetailVO>> listItems(int pageNo, int pageSize,
                                                      String periodYearMonth,
                                                      String employeeName,
                                                      String department,
                                                      Integer notifyStatus,
                                                      Long viewerUserId,
                                                      boolean financeViewer) {
        LambdaQueryWrapper<SalaryDetail> qw = new LambdaQueryWrapper<>();
        if (StringUtils.hasText(periodYearMonth)) {
            qw.eq(SalaryDetail::getPeriodYearMonth, periodYearMonth.trim());
        }
        if (StringUtils.hasText(employeeName)) {
            qw.like(SalaryDetail::getEmployeeName, employeeName.trim());
        }
        if (StringUtils.hasText(department)) {
            qw.like(SalaryDetail::getDepartment, department.trim());
        }
        if (notifyStatus != null) {
            qw.eq(SalaryDetail::getNotifyStatus, notifyStatus);
        }
        if (!financeViewer) {
            if (viewerUserId == null) {
                return new PageResult<>(0L, new ArrayList<>());
            }
            SysUser me = sysUserMapper.selectById(viewerUserId);
            qw.and(w -> {
                w.eq(SalaryDetail::getMatchedUserId, viewerUserId);
                if (me != null && StringUtils.hasText(me.getNickname())) {
                    w.or().eq(SalaryDetail::getEmployeeName, me.getNickname().trim());
                }
            });
        }
        qw.orderByDesc(SalaryDetail::getPeriodYearMonth)
                .orderByAsc(SalaryDetail::getDepartment)
                .orderByAsc(SalaryDetail::getEmployeeName);

        Page<SalaryDetail> page = salaryDetailMapper.selectPage(new Page<>(pageNo, pageSize), qw);
        List<SalaryDetailVO> records = page.getRecords().stream().map(this::toVo).collect(Collectors.toList());
        return new PageResult<>(page.getTotal(), records);
    }

    public SalaryDetailVO getDetail(Long id, Long viewerUserId, boolean financeViewer) {
        SalaryDetail row = salaryDetailMapper.selectById(id);
        if (row == null) {
            throw new RuntimeException("工资明细不存在");
        }
        if (!financeViewer && !ownsRecord(row, viewerUserId)) {
            throw new RuntimeException("无权查看该工资条");
        }
        return toVo(row);
    }

    @Transactional
    public Map<String, Object> sendNotify(SalaryNotifyRequest request) {
        if (request == null) {
            throw new RuntimeException("请求参数为空");
        }
        LambdaQueryWrapper<SalaryDetail> qw = new LambdaQueryWrapper<>();
        if (request.getIds() != null && !request.getIds().isEmpty()) {
            qw.in(SalaryDetail::getId, request.getIds());
        } else if (StringUtils.hasText(request.getPeriodYearMonth())) {
            qw.eq(SalaryDetail::getPeriodYearMonth, request.getPeriodYearMonth().trim());
        } else {
            throw new RuntimeException("请指定要发送的记录或工资期间");
        }
        if (Boolean.TRUE.equals(request.getOnlyUnsent())) {
            qw.and(w -> w.isNull(SalaryDetail::getNotifyStatus)
                    .or().eq(SalaryDetail::getNotifyStatus, SalaryDetail.NOTIFY_NONE)
                    .or().eq(SalaryDetail::getNotifyStatus, SalaryDetail.NOTIFY_FAIL));
        }
        List<SalaryDetail> list = salaryDetailMapper.selectList(qw);
        if (list.isEmpty()) {
            Map<String, Object> empty = new LinkedHashMap<>();
            empty.put("sent", 0);
            empty.put("failed", 0);
            empty.put("skipped", 0);
            empty.put("message", "没有可发送的记录");
            return empty;
        }

        int sent = 0;
        int failed = 0;
        int skipped = 0;
        LocalDateTime now = LocalDateTime.now();
        String baseUrl = frontendBaseUrl();

        for (SalaryDetail row : list) {
            // 每次发送前按昵称重选最优账号，避免重名时绑到无效 userid
            rematchUser(row);
            Long userId = row.getMatchedUserId();
            if (userId == null || !StringUtils.hasText(row.getDingtalkUserid())) {
                row.setNotifyStatus(SalaryDetail.NOTIFY_FAIL);
                row.setNotifyError("未匹配到钉钉账号（请确认系统用户昵称与工资表姓名一致）");
                row.setUpdatedAt(now);
                salaryDetailMapper.updateById(row);
                failed++;
                continue;
            }
            SalaryDetailExcelParser.fillMissingTotals(row);
            String title = (row.getPeriodLabel() != null ? row.getPeriodLabel() : row.getPeriodYearMonth()) + "工资条";
            String detailUrl = baseUrl + "/H5/mine/salary-payslip?id=" + row.getId();
            // 按钮走 /api 中转页（nginx 必达后端），避免侧栏直接打开 SPA 深链出现 nginx 404
            String openUrl = baseUrl + "/api/open/salary-payslip?id=" + row.getId();
            // 末尾带发送时间，避免钉钉「相同内容一天只推一次」流控(143106)。
            String md = "### " + title + "\n\n"
                    + "感谢您的辛勤劳动，请及时查看工资条\n\n"
                    + "- 公司：" + companyName + "\n"
                    + "- 姓名：**" + row.getEmployeeName() + "**\n"
                    + "- 实发工资：`" + formatMoney(row.getNetSalary()) + "`\n\n"
                    + "打开地址：" + openUrl + "\n\n"
                    + "<font color=\"#999999\">发送于 "
                    + now.format(DT) + "</font>\n";
            try {
                Map<String, Object> notifyResult = dingtalkNotifyService.notifyUsersWithAction(
                        java.util.Collections.singletonList(userId),
                        "智能工资条·" + title,
                        md,
                        "查看明细",
                        openUrl);
                Object sentCount = notifyResult.get("sent");
                int n = sentCount instanceof Number ? ((Number) sentCount).intValue() : 0;
                // 仅当 getsendresult 确认已投递（已读/未读）才标「已发送」
                if (n > 0) {
                    row.setNotifyStatus(SalaryDetail.NOTIFY_SENT);
                    row.setNotifyAt(now);
                    row.setNotifyError(null);
                    sent++;
                } else {
                    row.setNotifyStatus(SalaryDetail.NOTIFY_FAIL);
                    Object err = notifyResult.get("error");
                    if (err == null || !StringUtils.hasText(String.valueOf(err))) {
                        err = notifyResult.getOrDefault("message", "发送失败");
                    }
                    String errText = String.valueOf(err);
                    if (errText.length() > 512) {
                        errText = errText.substring(0, 512);
                    }
                    row.setNotifyError(errText);
                    failed++;
                }
            } catch (Exception e) {
                row.setNotifyStatus(SalaryDetail.NOTIFY_FAIL);
                String msg = e.getMessage();
                if (msg != null && msg.length() > 512) {
                    msg = msg.substring(0, 512);
                }
                row.setNotifyError(msg);
                failed++;
            }
            row.setUpdatedAt(now);
            salaryDetailMapper.updateById(row);
        }

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("sent", sent);
        result.put("failed", failed);
        result.put("skipped", skipped);
        result.put("total", list.size());
        result.put("message", "发送完成：成功 " + sent + "，失败 " + failed);
        return result;
    }

    public List<String> listPeriods() {
        List<SalaryDetail> rows = salaryDetailMapper.selectList(
                new LambdaQueryWrapper<SalaryDetail>()
                        .select(SalaryDetail::getPeriodYearMonth)
                        .orderByDesc(SalaryDetail::getPeriodYearMonth));
        LinkedHashMap<String, Boolean> seen = new LinkedHashMap<>();
        for (SalaryDetail row : rows) {
            if (row != null && StringUtils.hasText(row.getPeriodYearMonth())) {
                seen.putIfAbsent(row.getPeriodYearMonth(), Boolean.TRUE);
            }
        }
        return new ArrayList<>(seen.keySet());
    }

    public boolean isFinanceViewer(SysUser user) {
        if (user == null) {
            return false;
        }
        String role = user.getRole();
        if ("SUPER_ADMIN".equals(role) || "FINANCE".equals(role) || "CFO".equals(role)) {
            return true;
        }
        String nickname = user.getNickname() == null ? "" : user.getNickname();
        String username = user.getUsername() == null ? "" : user.getUsername();
        return nickname.contains("康小娟") || username.contains("康小娟");
    }

    private void rematchUser(SalaryDetail row) {
        if (!StringUtils.hasText(row.getEmployeeName())) {
            return;
        }
        String target = normalizeName(row.getEmployeeName());
        List<SysUser> candidates = sysUserMapper.selectList(
                new LambdaQueryWrapper<SysUser>().eq(SysUser::getStatus, 1));
        SysUser best = null;
        for (SysUser u : candidates) {
            if (u == null || !StringUtils.hasText(u.getNickname())) {
                continue;
            }
            if (!target.equals(normalizeName(u.getNickname()))) {
                continue;
            }
            if (best == null || matchScore(u) > matchScore(best)) {
                best = u;
            }
        }
        if (best != null) {
            row.setMatchedUserId(best.getId());
            row.setDingtalkUserid(best.getDingtalkUserid());
        }
    }

    private boolean ownsRecord(SalaryDetail row, Long viewerUserId) {
        if (viewerUserId == null || row == null) {
            return false;
        }
        if (row.getMatchedUserId() != null && row.getMatchedUserId().equals(viewerUserId)) {
            return true;
        }
        SysUser me = sysUserMapper.selectById(viewerUserId);
        return me != null && StringUtils.hasText(me.getNickname())
                && me.getNickname().trim().equals(row.getEmployeeName());
    }

    private Map<String, SysUser> loadUsersByNickname() {
        List<SysUser> users = sysUserMapper.selectList(
                new LambdaQueryWrapper<SysUser>().eq(SysUser::getStatus, 1));
        Map<String, SysUser> map = new HashMap<>();
        for (SysUser u : users) {
            if (u == null || !StringUtils.hasText(u.getNickname())) {
                continue;
            }
            String key = normalizeName(u.getNickname());
            SysUser existing = map.get(key);
            if (existing == null || matchScore(u) > matchScore(existing)) {
                map.put(key, u);
            }
        }
        return map;
    }

    /**
     * 同名用户择优：有有效钉钉 userid、有部门、userid 非误存的 unionid 优先。
     */
    private int matchScore(SysUser u) {
        if (u == null) {
            return -1;
        }
        int score = 0;
        String userid = u.getDingtalkUserid();
        String unionid = u.getDingtalkUnionid();
        if (StringUtils.hasText(userid)) {
            score += 10;
            if (userid.matches("\\d+")) {
                score += 5;
            }
            if (StringUtils.hasText(unionid) && userid.equals(unionid)) {
                score -= 30;
            }
        }
        String deptIds = u.getDeptIds();
        if (StringUtils.hasText(deptIds)) {
            String trimmed = deptIds.trim();
            if (!"[]".equals(trimmed) && !"null".equalsIgnoreCase(trimmed)) {
                score += 8;
            }
        }
        return score;
    }

    private String normalizeName(String name) {
        return name == null ? "" : name.trim().replace(" ", "");
    }

    private String frontendBaseUrl() {
        String cb = frontendCallback == null ? "https://hxgc.cc/login" : frontendCallback.trim();
        int idx = cb.indexOf("/login");
        if (idx > 0) {
            return cb.substring(0, idx);
        }
        if (cb.endsWith("/")) {
            return cb.substring(0, cb.length() - 1);
        }
        return cb;
    }

    private String formatMoney(java.math.BigDecimal v) {
        if (v == null) {
            return "-";
        }
        return v.stripTrailingZeros().toPlainString();
    }

    private SalaryDetailVO toVo(SalaryDetail row) {
        // 历史导入可能未读到公式列，展示时按表内公式回算应发/实发
        SalaryDetailExcelParser.fillMissingTotals(row);
        SalaryDetailVO vo = new SalaryDetailVO();
        vo.setId(row.getId());
        vo.setPeriodYearMonth(row.getPeriodYearMonth());
        vo.setPeriodLabel(row.getPeriodLabel());
        vo.setMonthLabel(row.getMonthLabel());
        vo.setDepartment(row.getDepartment());
        vo.setPosition(row.getPosition());
        vo.setEmployeeName(row.getEmployeeName());
        vo.setBaseSalary(row.getBaseSalary());
        vo.setShouldAttend(row.getShouldAttend());
        vo.setPublicHolidayDays(row.getPublicHolidayDays());
        vo.setActualAttend(row.getActualAttend());
        vo.setFullAttendanceBonus(row.getFullAttendanceBonus());
        vo.setOvertimePerformance(row.getOvertimePerformance());
        vo.setDismantlingPiecework(row.getDismantlingPiecework());
        vo.setAdjustment(row.getAdjustment());
        vo.setSeniority(row.getSeniority());
        vo.setOilMealSubsidy(row.getOilMealSubsidy());
        vo.setReward(row.getReward());
        vo.setPerformanceSalary(row.getPerformanceSalary());
        vo.setGrossSalary(row.getGrossSalary());
        vo.setCompanyInjury(row.getCompanyInjury());
        vo.setCompanyPension(row.getCompanyPension());
        vo.setCompanyMedical(row.getCompanyMedical());
        vo.setCompanyHousingFund(row.getCompanyHousingFund());
        vo.setCompanyUnemployment(row.getCompanyUnemployment());
        vo.setCompanyInsuranceSubtotal(row.getCompanyInsuranceSubtotal());
        vo.setPersonalPension(row.getPersonalPension());
        vo.setPersonalMedical(row.getPersonalMedical());
        vo.setPersonalHousingFund(row.getPersonalHousingFund());
        vo.setPersonalUnemployment(row.getPersonalUnemployment());
        vo.setPersonalInsuranceSubtotal(row.getPersonalInsuranceSubtotal());
        vo.setInsuranceTotal(row.getInsuranceTotal());
        vo.setLateEarlyDeduction(row.getLateEarlyDeduction());
        vo.setAssessmentDeduction(row.getAssessmentDeduction());
        vo.setLoan(row.getLoan());
        vo.setTaxSocialMakeup(row.getTaxSocialMakeup());
        vo.setNetSalary(row.getNetSalary());
        vo.setMatchedUserId(row.getMatchedUserId());
        vo.setDingtalkUserid(row.getDingtalkUserid());
        vo.setNotifyStatus(row.getNotifyStatus());
        vo.setNotifyAt(row.getNotifyAt() == null ? null : row.getNotifyAt().format(DT));
        vo.setNotifyError(row.getNotifyError());
        vo.setCreatedAt(row.getCreatedAt() == null ? null : row.getCreatedAt().format(DT));
        return vo;
    }
}
