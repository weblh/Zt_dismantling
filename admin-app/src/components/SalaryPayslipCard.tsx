import type { ReactNode } from 'react';
import type { SalaryDetailItem } from '@/api/salary-details';
import './salary-payslip.css';

function money(v?: number | null) {
  if (v == null || Number.isNaN(Number(v))) return '—';
  return Number(v).toLocaleString('zh-CN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function n(v?: number | null) {
  return v == null || Number.isNaN(Number(v)) ? 0 : Number(v);
}

/** 与 Excel 公式一致：应发 = 固定工资/应出勤*实际出勤 + 补贴奖励；实发 = 应发 - 个人五险一金 - 扣款 */
export function resolveSalaryTotals(record: SalaryDetailItem) {
  let gross = record.grossSalary;
  if (gross == null) {
    const base = record.baseSalary;
    const should = record.shouldAttend;
    const actual = record.actualAttend;
    let prorated = 0;
    if (base != null && should != null && Number(should) !== 0 && actual != null) {
      prorated = (Number(base) * Number(actual)) / Number(should);
    } else if (base != null) {
      prorated = Number(base);
    }
    const extras =
      n(record.fullAttendanceBonus) +
      n(record.overtimePerformance) +
      n(record.dismantlingPiecework) +
      n(record.adjustment) +
      n(record.seniority) +
      n(record.oilMealSubsidy) +
      n(record.reward) +
      n(record.performanceSalary);
    if (base != null || extras !== 0) {
      gross = Math.round((prorated + extras) * 100) / 100;
    }
  }
  let net = record.netSalary;
  if (net == null && gross != null) {
    const personalSub =
      record.personalInsuranceSubtotal != null
        ? Number(record.personalInsuranceSubtotal)
        : n(record.personalPension) +
          n(record.personalMedical) +
          n(record.personalHousingFund) +
          n(record.personalUnemployment);
    net =
      Math.round(
        (Number(gross) -
          personalSub -
          n(record.lateEarlyDeduction) -
          n(record.assessmentDeduction) -
          n(record.loan) -
          n(record.taxSocialMakeup)) *
          100,
      ) / 100;
  }
  return { grossSalary: gross, netSalary: net };
}

function Row({ label, value, emphasize }: { label: string; value?: number | null; emphasize?: boolean }) {
  if (value == null || value === 0) return null;
  return (
    <div className={`salary-payslip__row${emphasize ? ' salary-payslip__row--em' : ''}`}>
      <span>{label}</span>
      <span>{money(value)}</span>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="salary-payslip__section">
      <div className="salary-payslip__section-title">{title}</div>
      {children}
    </div>
  );
}

type Props = {
  record: SalaryDetailItem;
  /** 紧凑模式（抽屉内） */
  compact?: boolean;
};

/** 钉钉风格智能工资条详情卡 */
export default function SalaryPayslipCard({ record, compact }: Props) {
  const title = record.periodLabel
    ? `${record.periodLabel}工资条`
    : `${record.periodYearMonth || ''}工资条`;
  const { grossSalary, netSalary } = resolveSalaryTotals(record);

  return (
    <div className={`salary-payslip${compact ? ' salary-payslip--compact' : ''}`}>
      <div className="salary-payslip__banner">
        <div className="salary-payslip__banner-brand">
          <span className="salary-payslip__icon" aria-hidden>
            ¥
          </span>
          <span>智能工资条</span>
        </div>
        <div className="salary-payslip__banner-art" aria-hidden />
      </div>

      <div className="salary-payslip__body">
        <h2 className="salary-payslip__title">{title}</h2>
        <p className="salary-payslip__hint">感谢您的辛勤劳动，请及时查看工资条</p>

        <div className="salary-payslip__meta">
          <div>
            <span className="salary-payslip__meta-label">姓名</span>
            <strong>{record.employeeName || '—'}</strong>
          </div>
          <div>
            <span className="salary-payslip__meta-label">部门</span>
            <span>{record.department || '—'}</span>
          </div>
          <div>
            <span className="salary-payslip__meta-label">岗位</span>
            <span>{record.position || '—'}</span>
          </div>
        </div>

        <div className="salary-payslip__net">
          <div className="salary-payslip__net-label">实发工资</div>
          <div className="salary-payslip__net-value">¥ {money(netSalary)}</div>
        </div>

        <Section title="应发项目">
          <Row label="固定工资" value={record.baseSalary} />
          <Row label="全勤奖" value={record.fullAttendanceBonus} />
          <Row label="延时工作绩效" value={record.overtimePerformance} />
          <Row label="拆车计件" value={record.dismantlingPiecework} />
          <Row label="补差调整" value={record.adjustment} />
          <Row label="工龄" value={record.seniority} />
          <Row label="油补/饭补" value={record.oilMealSubsidy} />
          <Row label="奖励" value={record.reward} />
          <Row label="绩效工资" value={record.performanceSalary} />
          <Row label="应发工资" value={grossSalary} emphasize />
        </Section>

        <Section title="出勤">
          <Row label="应出勤" value={record.shouldAttend} />
          <Row label="公休天数" value={record.publicHolidayDays} />
          <Row label="实际出勤" value={record.actualAttend} />
        </Section>

        <Section title="公司承担 · 五险一金">
          <Row label="工伤" value={record.companyInjury} />
          <Row label="养老" value={record.companyPension} />
          <Row label="医疗" value={record.companyMedical} />
          <Row label="公积金" value={record.companyHousingFund} />
          <Row label="失业" value={record.companyUnemployment} />
          <Row label="小计" value={record.companyInsuranceSubtotal} emphasize />
        </Section>

        <Section title="个人承担 · 五险一金">
          <Row label="养老" value={record.personalPension} />
          <Row label="医疗" value={record.personalMedical} />
          <Row label="公积金" value={record.personalHousingFund} />
          <Row label="失业" value={record.personalUnemployment} />
          <Row label="小计" value={record.personalInsuranceSubtotal} emphasize />
        </Section>

        <Section title="扣款及其他">
          <Row label="五险一金合计" value={record.insuranceTotal} />
          <Row label="迟到/早退" value={record.lateEarlyDeduction} />
          <Row label="考核" value={record.assessmentDeduction} />
          <Row label="借款" value={record.loan} />
          <Row label="个税/社保补缴" value={record.taxSocialMakeup} />
        </Section>

        <div className="salary-payslip__footer">山西华成攒碳循环科技有限公司</div>
      </div>
    </div>
  );
}
