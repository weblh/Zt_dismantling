/** 工信部 ICP 备案（网站服务备案号，对应域名 hxgc.cc） */
export const ICP = {
  /** 网站备案号（页脚展示） */
  number: '晋ICP备2026012984号-2',
  /** 主体备案号 */
  entityNumber: '晋ICP备2026012984号',
  /** 备案域名 */
  domain: 'hxgc.cc',
  /** 备案查询 */
  queryUrl: 'https://beian.miit.gov.cn/',
  sponsor: '山西华成攒碳循环科技有限公司',
} as const;

/** 公安部联网备案（对应域名 hxgc.cc） */
export const MPS = {
  /** 网站联网备案号（页脚展示） */
  number: '晋公网安备14102402000501号',
  /** 备案编号（查询参数） */
  code: '14102402000501',
  /** 备案查询 */
  queryUrl: 'https://beian.mps.gov.cn/#/query/webSearch?code=14102402000501',
  /** 备案编号图标（公安要求置于编号左侧） */
  iconUrl: '/beian.png',
} as const;
