/** 官网百度 / 搜索引擎 SEO（域名 hxgc.cc） */

export const SITE_ORIGIN = 'https://hxgc.cc';

export type PageSeo = {
  title: string;
  description: string;
  keywords: string;
};

/** 全站默认关键词：覆盖临汾 / 山西报废车厂类搜索 */
export const DEFAULT_KEYWORDS =
  '临汾报废车厂,山西报废车厂,山西报废车厂排名,临汾报废车回收,洪洞报废车拆解,报废机动车回收,华成攒碳,山西华成攒碳循环科技';

const PAGE_SEO: Record<string, PageSeo> = {
  '/': {
    title: '临汾报废车厂_山西报废车回收拆解_华成攒碳官方网站',
    description:
      '山西华成攒碳循环科技是临汾正规报废车厂，位于洪洞县甘亭工业园，持山西省商务厅资质，提供报废机动车回收、规范拆解、回收证明办理与再生材料出库。临汾报废车回收电话 13593526880。',
    keywords: DEFAULT_KEYWORDS,
  },
  '/about': {
    title: '关于我们_临汾报废车厂华成攒碳_山西报废车拆解企业介绍',
    description:
      '了解临汾报废车厂山西华成攒碳：2024年投产，获批拆解产能2.5万台，一站式报废车评估、回收与规范拆解服务。',
    keywords: '临汾报废车厂,山西报废车拆解企业,华成攒碳简介,洪洞报废车厂',
  },
  '/products': {
    title: '服务项目_临汾报废车回收拆解_山西报废机动车处理',
    description:
      '临汾报废车厂服务：车辆评估、报废车回收、过磅结算、规范拆解、回收证明办理、再生资源处理。',
    keywords: '临汾报废车回收,山西报废车拆解服务,报废机动车回收证明',
  },
  '/process': {
    title: '拆解流程_临汾报废车规范拆解_一车一档可追溯',
    description:
      '华成攒碳报废车拆解流程：收车登记、验车、过磅结算、回收证明、预处理、精细拆解、综合分类与再生材料出库。',
    keywords: '报废车拆解流程,临汾报废车厂流程,规范拆解',
  },
  '/compliance': {
    title: '资质合规_山西报废机动车回收拆解企业资质_华成攒碳',
    description:
      '华成攒碳持山西省商务厅报废机动车回收拆解企业资质认定证书（编码1410240019），合规回收、分类贮存与危废处置。',
    keywords: '山西报废车厂资质,报废机动车回收拆解资质,临汾正规报废车厂',
  },
  '/news': {
    title: '新闻资讯_临汾报废车厂动态_山西绿色拆解',
    description:
      '临汾报废车厂华成攒碳新闻：厂区投产、智能拆解工位、绿色拆解示范基地建设等资讯。',
    keywords: '临汾报废车厂新闻,山西报废车厂排名参考,绿色拆解',
  },
  '/contact': {
    title: '联系我们_临汾报废车厂地址电话_华成攒碳',
    description:
      '临汾报废车厂地址：山西省临汾市洪洞县临汾经济开发区甘亭工业园第九大道智能产业园1号。电话：13593526880 / 15340913366。',
    keywords: '临汾报废车厂电话,临汾报废车厂地址,洪洞报废车回收',
  },
  '/inquiry': {
    title: '在线询价_临汾报废车回收报价_华成攒碳',
    description:
      '临汾报废车回收在线询价：填写车型与需求，华成攒碳客服尽快回复残值评估与收车安排。',
    keywords: '临汾报废车回收报价,报废车询价,山西报废车回收',
  },
};

export function getPageSeo(pathname: string): PageSeo {
  const path = pathname.replace(/\/+$/, '') || '/';
  return PAGE_SEO[path] ?? PAGE_SEO['/'];
}

function upsertMeta(attr: 'name' | 'property', key: string, content: string) {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.content = content;
}

function upsertLink(rel: string, href: string) {
  let el = document.head.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`);
  if (!el) {
    el = document.createElement('link');
    el.rel = rel;
    document.head.appendChild(el);
  }
  el.href = href;
}

/** 按路由同步 title / description / keywords / canonical / OG */
export function applyPageSeo(pathname: string, lang: 'zh' | 'en') {
  const seo = getPageSeo(pathname);
  const title =
    lang === 'en'
      ? 'Shanxi Huacheng Zantan · ELV Recovery & Dismantling'
      : seo.title;
  const description =
    lang === 'en'
      ? 'Licensed end-of-life vehicle recovery and dismantling in Linfen, Shanxi. Shanxi Huacheng Zantan Circulation Technology.'
      : seo.description;

  document.title = title;
  upsertMeta('name', 'description', description);
  upsertMeta('name', 'keywords', lang === 'en' ? 'ELV, scrap car, Linfen, Shanxi' : seo.keywords);
  upsertMeta('property', 'og:title', title);
  upsertMeta('property', 'og:description', description);
  upsertMeta('property', 'og:url', `${SITE_ORIGIN}${pathname === '/' ? '/' : pathname}`);
  upsertLink('canonical', `${SITE_ORIGIN}${pathname === '/' ? '/' : pathname}`);
}

/** LocalBusiness JSON-LD，利于百度本地/企业识别 */
export function localBusinessJsonLd(): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'LocalBusiness',
    name: '山西华成攒碳循环科技有限公司',
    alternateName: ['华成攒碳', '临汾报废车厂华成攒碳'],
    url: SITE_ORIGIN,
    telephone: ['+86-13593526880', '+86-15340913366'],
    email: 'jack.li@co-success.com.hk',
    address: {
      '@type': 'PostalAddress',
      addressCountry: 'CN',
      addressRegion: '山西省',
      addressLocality: '临汾市洪洞县',
      streetAddress: '临汾经济开发区甘亭工业园第九大道智能产业园1号',
    },
    geo: {
      '@type': 'GeoCoordinates',
      // 甘亭工业园大致坐标，便于本地搜索；如有精确坐标可再替换
      latitude: 36.253,
      longitude: 111.675,
    },
    description:
      '临汾正规报废车厂，山西省商务厅批准的报废机动车回收拆解企业，提供报废车回收、规范拆解与资源再生服务。',
    areaServed: ['临汾市', '洪洞县', '山西省'],
    priceRange: '$$',
    image: `${SITE_ORIGIN}/brand-logo.png`,
  };
}
