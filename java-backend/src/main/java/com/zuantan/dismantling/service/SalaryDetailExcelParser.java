package com.zuantan.dismantling.service;

import com.zuantan.dismantling.entity.SalaryDetail;
import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.CellType;
import org.apache.poi.ss.usermodel.DataFormatter;
import org.apache.poi.ss.usermodel.FormulaEvaluator;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.ss.usermodel.Workbook;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;

import java.io.InputStream;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 解析「山西华成攒碳×月工资明细表」固定表头结构。
 * 表头约 4 行，数据列：部门/岗位/月份/姓名/固定工资…/实发工资。
 * 应发/实发多为公式列，需 FormulaEvaluator；求值失败时按表内公式回算。
 */
@Component
public class SalaryDetailExcelParser {

    private static final DataFormatter FORMATTER = new DataFormatter(Locale.CHINA);
    private static final Pattern YEAR_MONTH_CN = Pattern.compile("(20\\d{2})\\s*年\\s*(\\d{1,2})\\s*月");
    private static final Pattern YEAR_MONTH_FILE = Pattern.compile("(20\\d{2}).{0,4}(\\d{1,2})\\s*月");
    private static final Pattern MONTH_ONLY = Pattern.compile("(\\d{1,2})\\s*月");

    /** 与表内公式一致：固定工资/应出勤*实际出勤 + 各项补贴奖励 */
    public static void fillMissingTotals(SalaryDetail item) {
        if (item == null) {
            return;
        }
        if (item.getGrossSalary() == null) {
            BigDecimal gross = computeGross(item);
            if (gross != null) {
                item.setGrossSalary(gross);
            }
        }
        if (item.getCompanyInsuranceSubtotal() == null) {
            BigDecimal sub = sum(
                    item.getCompanyInjury(), item.getCompanyPension(), item.getCompanyMedical(),
                    item.getCompanyHousingFund(), item.getCompanyUnemployment());
            if (sub != null) {
                item.setCompanyInsuranceSubtotal(sub);
            }
        }
        if (item.getPersonalInsuranceSubtotal() == null) {
            BigDecimal sub = sum(
                    item.getPersonalPension(), item.getPersonalMedical(),
                    item.getPersonalHousingFund(), item.getPersonalUnemployment());
            if (sub != null) {
                item.setPersonalInsuranceSubtotal(sub);
            }
        }
        if (item.getInsuranceTotal() == null
                && (item.getCompanyInsuranceSubtotal() != null || item.getPersonalInsuranceSubtotal() != null)) {
            item.setInsuranceTotal(nz(item.getCompanyInsuranceSubtotal()).add(nz(item.getPersonalInsuranceSubtotal()))
                    .setScale(2, RoundingMode.HALF_UP));
        }
        if (item.getNetSalary() == null && item.getGrossSalary() != null) {
            // 实发 = 应发 - 个人五险一金小计 - 迟到早退 - 考核 - 借款 - 个税/社保补缴
            BigDecimal net = item.getGrossSalary()
                    .subtract(nz(item.getPersonalInsuranceSubtotal()))
                    .subtract(nz(item.getLateEarlyDeduction()))
                    .subtract(nz(item.getAssessmentDeduction()))
                    .subtract(nz(item.getLoan()))
                    .subtract(nz(item.getTaxSocialMakeup()))
                    .setScale(2, RoundingMode.HALF_UP);
            item.setNetSalary(net);
        }
    }

    private static BigDecimal computeGross(SalaryDetail item) {
        BigDecimal base = item.getBaseSalary();
        BigDecimal should = item.getShouldAttend();
        BigDecimal actual = item.getActualAttend();
        BigDecimal prorated = null;
        if (base != null && should != null && should.compareTo(BigDecimal.ZERO) != 0 && actual != null) {
            prorated = base.multiply(actual).divide(should, 2, RoundingMode.HALF_UP);
        } else if (base != null) {
            prorated = base;
        }
        BigDecimal extras = sum(
                item.getFullAttendanceBonus(), item.getOvertimePerformance(), item.getDismantlingPiecework(),
                item.getAdjustment(), item.getSeniority(), item.getOilMealSubsidy(),
                item.getReward(), item.getPerformanceSalary());
        if (prorated == null && extras == null) {
            return null;
        }
        return nz(prorated).add(nz(extras)).setScale(2, RoundingMode.HALF_UP);
    }

    private static BigDecimal sum(BigDecimal... values) {
        BigDecimal total = null;
        for (BigDecimal v : values) {
            if (v == null) {
                continue;
            }
            total = total == null ? v : total.add(v);
        }
        return total == null ? null : total.setScale(2, RoundingMode.HALF_UP);
    }

    private static BigDecimal nz(BigDecimal v) {
        return v == null ? BigDecimal.ZERO : v;
    }

    public static class ParseResult {
        private String periodYearMonth;
        private String periodLabel;
        private String titleHint;
        private final List<SalaryDetail> rows = new ArrayList<>();
        private int skippedInvalid;

        public String getPeriodYearMonth() {
            return periodYearMonth;
        }

        public void setPeriodYearMonth(String periodYearMonth) {
            this.periodYearMonth = periodYearMonth;
        }

        public String getPeriodLabel() {
            return periodLabel;
        }

        public void setPeriodLabel(String periodLabel) {
            this.periodLabel = periodLabel;
        }

        public String getTitleHint() {
            return titleHint;
        }

        public void setTitleHint(String titleHint) {
            this.titleHint = titleHint;
        }

        public List<SalaryDetail> getRows() {
            return rows;
        }

        public int getSkippedInvalid() {
            return skippedInvalid;
        }

        public void incrementSkippedInvalid() {
            skippedInvalid++;
        }
    }

    public ParseResult parse(InputStream inputStream, String preferredPeriod, String fileName) throws Exception {
        try (Workbook workbook = new XSSFWorkbook(inputStream)) {
            FormulaEvaluator evaluator = workbook.getCreationHelper().createFormulaEvaluator();
            // 先整体求值，确保应发/实发等公式列有缓存结果可读
            try {
                evaluator.evaluateAll();
            } catch (Exception ignored) {
                // 个别外链/坏公式不阻断；按单元格再试 + 回算兜底
            }
            Sheet sheet = findSalarySheet(workbook);
            if (sheet == null) {
                throw new RuntimeException("未找到工资明细工作表，请使用「×月份工资表」格式");
            }
            int nameCol = -1;
            int headerRowIdx = -1;
            for (int r = 0; r <= Math.min(sheet.getLastRowNum(), 8); r++) {
                Row row = sheet.getRow(r);
                if (row == null) {
                    continue;
                }
                for (int c = 0; c < Math.max(row.getLastCellNum(), 0); c++) {
                    String v = cellText(row, c, evaluator);
                    if ("姓名".equals(v.trim())) {
                        nameCol = c;
                        headerRowIdx = r;
                        break;
                    }
                }
                if (nameCol >= 0) {
                    break;
                }
            }
            if (nameCol < 0) {
                throw new RuntimeException("未识别到「姓名」表头，请确认是固定格式工资明细表");
            }

            ParseResult result = new ParseResult();
            String title = cellText(sheet.getRow(0), 0, evaluator);
            result.setTitleHint(title);
            String period = resolvePeriod(preferredPeriod, title, fileName, sheet, nameCol, evaluator);
            if (!StringUtils.hasText(period)) {
                throw new RuntimeException("无法识别工资所属年月，请在导入时指定期间（如 2026-09）");
            }
            result.setPeriodYearMonth(period);
            result.setPeriodLabel(toPeriodLabel(period));

            // 姓名行之后可能还有「工伤/养老」子表头行
            int dataStart = headerRowIdx + 1;
            Row maybeSub = sheet.getRow(dataStart);
            if (maybeSub != null) {
                String sub0 = cellText(maybeSub, nameCol + 1, evaluator);
                String subName = cellText(maybeSub, nameCol, evaluator);
                if ("工伤".equals(sub0.trim()) || (!StringUtils.hasText(subName) && cellText(maybeSub, 17, evaluator).contains("养老"))) {
                    dataStart++;
                } else if (!StringUtils.hasText(subName) && looksLikeSubHeader(maybeSub, evaluator)) {
                    dataStart++;
                }
            }

            String lastDept = "";
            String lastPosition = "";
            for (int r = dataStart; r <= sheet.getLastRowNum(); r++) {
                Row row = sheet.getRow(r);
                if (row == null || isEmptyRow(row, evaluator)) {
                    continue;
                }
                String name = cellText(row, nameCol, evaluator).trim();
                if (!StringUtils.hasText(name) || name.contains("小计") || name.contains("合计") || "姓名".equals(name)) {
                    if (name.contains("小计") || name.contains("合计")) {
                        continue;
                    }
                    result.incrementSkippedInvalid();
                    continue;
                }
                String dept = cellText(row, 0, evaluator).trim();
                String position = cellText(row, 1, evaluator).trim();
                if (StringUtils.hasText(dept) && !dept.contains("小计")) {
                    lastDept = dept;
                } else {
                    dept = lastDept;
                }
                if (StringUtils.hasText(position) && !position.matches("^\\d+(\\.\\d+)?$") && !position.contains("小计")) {
                    lastPosition = position;
                } else if (!StringUtils.hasText(position) || position.matches("^\\d+(\\.\\d+)?$")) {
                    position = lastPosition;
                }

                SalaryDetail item = new SalaryDetail();
                item.setPeriodYearMonth(period);
                item.setPeriodLabel(result.getPeriodLabel());
                item.setMonthLabel(cellText(row, 2, evaluator).trim());
                item.setDepartment(dept);
                item.setPosition(position);
                item.setEmployeeName(name);
                item.setBaseSalary(decimal(row, 4, evaluator));
                item.setShouldAttend(decimal(row, 5, evaluator));
                item.setPublicHolidayDays(decimal(row, 6, evaluator));
                item.setActualAttend(decimal(row, 7, evaluator));
                item.setFullAttendanceBonus(decimal(row, 8, evaluator));
                item.setOvertimePerformance(decimal(row, 9, evaluator));
                item.setDismantlingPiecework(decimal(row, 10, evaluator));
                item.setAdjustment(decimal(row, 11, evaluator));
                item.setSeniority(decimal(row, 12, evaluator));
                item.setOilMealSubsidy(decimal(row, 13, evaluator));
                item.setReward(decimal(row, 14, evaluator));
                item.setPerformanceSalary(decimal(row, 15, evaluator));
                item.setGrossSalary(decimal(row, 16, evaluator));
                item.setCompanyInjury(decimal(row, 17, evaluator));
                item.setCompanyPension(decimal(row, 18, evaluator));
                item.setCompanyMedical(decimal(row, 19, evaluator));
                item.setCompanyHousingFund(decimal(row, 20, evaluator));
                item.setCompanyUnemployment(decimal(row, 21, evaluator));
                item.setCompanyInsuranceSubtotal(decimal(row, 22, evaluator));
                item.setPersonalPension(decimal(row, 23, evaluator));
                item.setPersonalMedical(decimal(row, 24, evaluator));
                item.setPersonalHousingFund(decimal(row, 25, evaluator));
                item.setPersonalUnemployment(decimal(row, 26, evaluator));
                item.setPersonalInsuranceSubtotal(decimal(row, 27, evaluator));
                item.setInsuranceTotal(decimal(row, 28, evaluator));
                item.setLateEarlyDeduction(decimal(row, 29, evaluator));
                item.setAssessmentDeduction(decimal(row, 30, evaluator));
                item.setLoan(decimal(row, 31, evaluator));
                item.setTaxSocialMakeup(decimal(row, 32, evaluator));
                item.setNetSalary(decimal(row, 33, evaluator));
                fillMissingTotals(item);
                item.setFingerprint(period + "|" + name);
                item.setNotifyStatus(SalaryDetail.NOTIFY_NONE);
                result.getRows().add(item);
            }
            if (result.getRows().isEmpty()) {
                throw new RuntimeException("未解析到有效工资行（需含姓名）");
            }
            return result;
        }
    }

    private boolean looksLikeSubHeader(Row row, FormulaEvaluator evaluator) {
        for (int c = 0; c < Math.max(row.getLastCellNum(), 0); c++) {
            String v = cellText(row, c, evaluator);
            if ("工伤".equals(v) || "养老".equals(v) || "医疗".equals(v)) {
                return true;
            }
        }
        return false;
    }

    private Sheet findSalarySheet(Workbook workbook) {
        Sheet preferred = null;
        for (int i = 0; i < workbook.getNumberOfSheets(); i++) {
            Sheet sheet = workbook.getSheetAt(i);
            String name = sheet.getSheetName() == null ? "" : sheet.getSheetName();
            if (name.contains("工资表") || (name.contains("工资") && name.contains("月"))) {
                return sheet;
            }
            if (name.contains("工资") && preferred == null) {
                preferred = sheet;
            }
        }
        if (preferred != null) {
            return preferred;
        }
        return workbook.getNumberOfSheets() > 0 ? workbook.getSheetAt(0) : null;
    }

    private String resolvePeriod(String preferred, String title, String fileName, Sheet sheet, int nameCol,
                                 FormulaEvaluator evaluator) {
        if (StringUtils.hasText(preferred) && preferred.matches("20\\d{2}-\\d{2}")) {
            return preferred.trim();
        }
        String fromTitle = extractYearMonth(title);
        if (fromTitle != null) {
            return fromTitle;
        }
        String fromFile = extractYearMonth(fileName);
        if (fromFile != null) {
            return fromFile;
        }
        // 从数据行月份列推断年（缺省当年）+ 月
        for (int r = 0; r <= Math.min(sheet.getLastRowNum(), 12); r++) {
            Row row = sheet.getRow(r);
            if (row == null) {
                continue;
            }
            String monthCell = cellText(row, 2, evaluator);
            Matcher m = MONTH_ONLY.matcher(monthCell);
            if (m.find()) {
                int month = Integer.parseInt(m.group(1));
                if (month >= 1 && month <= 12) {
                    int year = java.time.LocalDate.now().getYear();
                    Matcher ym = YEAR_MONTH_CN.matcher(title == null ? "" : title);
                    if (ym.find()) {
                        year = Integer.parseInt(ym.group(1));
                    } else {
                        Matcher yf = YEAR_MONTH_FILE.matcher(fileName == null ? "" : fileName);
                        if (yf.find()) {
                            year = Integer.parseInt(yf.group(1));
                        }
                    }
                    return String.format(Locale.ROOT, "%04d-%02d", year, month);
                }
            }
        }
        return null;
    }

    private String extractYearMonth(String text) {
        if (!StringUtils.hasText(text)) {
            return null;
        }
        Matcher m = YEAR_MONTH_CN.matcher(text);
        if (m.find()) {
            return String.format(Locale.ROOT, "%04d-%02d",
                    Integer.parseInt(m.group(1)), Integer.parseInt(m.group(2)));
        }
        Matcher m2 = YEAR_MONTH_FILE.matcher(text);
        if (m2.find()) {
            return String.format(Locale.ROOT, "%04d-%02d",
                    Integer.parseInt(m2.group(1)), Integer.parseInt(m2.group(2)));
        }
        return null;
    }

    public static String toPeriodLabel(String periodYearMonth) {
        if (!StringUtils.hasText(periodYearMonth) || periodYearMonth.length() < 7) {
            return periodYearMonth;
        }
        String[] parts = periodYearMonth.split("-");
        if (parts.length < 2) {
            return periodYearMonth;
        }
        return parts[0] + "年" + parts[1] + "月";
    }

    private boolean isEmptyRow(Row row, FormulaEvaluator evaluator) {
        int last = row.getLastCellNum();
        if (last <= 0) {
            return true;
        }
        for (int c = 0; c < last; c++) {
            if (StringUtils.hasText(cellText(row, c, evaluator))) {
                return false;
            }
        }
        return true;
    }

    private String cellText(Row row, int col, FormulaEvaluator evaluator) {
        if (row == null) {
            return "";
        }
        Cell cell = row.getCell(col);
        if (cell == null) {
            return "";
        }
        try {
            if (evaluator != null) {
                return FORMATTER.formatCellValue(cell, evaluator).trim();
            }
            return FORMATTER.formatCellValue(cell).trim();
        } catch (Exception e) {
            return FORMATTER.formatCellValue(cell).trim();
        }
    }

    private BigDecimal decimal(Row row, int col, FormulaEvaluator evaluator) {
        if (row == null) {
            return null;
        }
        Cell cell = row.getCell(col);
        if (cell == null) {
            return null;
        }
        // 优先读数值（含已求值公式），避免公式文本进 BigDecimal 失败
        try {
            CellType type = cell.getCellType();
            if (type == CellType.FORMULA && evaluator != null) {
                try {
                    type = evaluator.evaluateFormulaCell(cell);
                } catch (Exception ignored) {
                    type = cell.getCachedFormulaResultType();
                }
            }
            if (type == CellType.NUMERIC) {
                return BigDecimal.valueOf(cell.getNumericCellValue()).setScale(2, RoundingMode.HALF_UP);
            }
            if (type == CellType.FORMULA) {
                if (cell.getCachedFormulaResultType() == CellType.NUMERIC) {
                    return BigDecimal.valueOf(cell.getNumericCellValue()).setScale(2, RoundingMode.HALF_UP);
                }
            }
        } catch (Exception ignored) {
            // fall through to text parse
        }
        String text = cellText(row, col, evaluator);
        if (!StringUtils.hasText(text) || "-".equals(text) || text.startsWith("=")) {
            return null;
        }
        text = text.replace(",", "").replace("￥", "").replace("¥", "").trim();
        try {
            return new BigDecimal(text).setScale(2, RoundingMode.HALF_UP);
        } catch (Exception e) {
            return null;
        }
    }
}
