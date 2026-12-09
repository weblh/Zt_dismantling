/** 官网静态素材（来自 admin-app/网站素材内容，已落到 public/site） */
export const SITE_MEDIA = {
  logo: '/brand-logo.png',
  gate: '/site/gate-web.jpg',
  campus: '/site/campus.jpg',
  robot: '/site/ppt-robot.jpg',
  team: '/site/ppt-team.jpg',
  yard: '/site/ppt-yard.jpg',
  line: '/site/ppt-line.jpg',
  profile: '/site/ppt-profile.jpg',
  culture: '/site/culture.jpg',
  cultureValues: '/site/culture-values.jpg',
  license: '/site/license.jpg',
  video: '/site/promo.mp4',
  videoPoster: '/site/ppt-line.jpg',
} as const;

/** 顶部轮播：厂区门口 + ppt 厂内实景 */
export const CAROUSEL_SLIDES = [
  { src: SITE_MEDIA.gate, altZh: '厂区大门口', altEn: 'Plant entrance' },
  { src: SITE_MEDIA.line, altZh: '小车精拆线', altEn: 'Precision dismantling line' },
  { src: SITE_MEDIA.robot, altZh: '智能拆解工位', altEn: 'Automated dismantling station' },
  { src: SITE_MEDIA.yard, altZh: '拆解车间现场', altEn: 'Dismantling workshop' },
  { src: SITE_MEDIA.team, altZh: '厂区团队与作业现场', altEn: 'Plant team and yard' },
] as const;

/** 企业宣传图集（厂内实景） */
export const PROMO_GALLERY = [
  { src: SITE_MEDIA.robot, altZh: '智能拆解工位', altEn: 'Automated station' },
  { src: SITE_MEDIA.line, altZh: '小车精拆线', altEn: 'Precision line' },
  { src: SITE_MEDIA.yard, altZh: '车间作业现场', altEn: 'Workshop floor' },
  { src: SITE_MEDIA.team, altZh: '团队合影', altEn: 'Team assembly' },
] as const;

/** 企业文化展板（关于我们页独立展示） */
export const CULTURE_GALLERY = [
  {
    src: SITE_MEDIA.culture,
    altZh: '企业文化：优质·安全·环保的汽车报废服务',
    altEn: 'Brand wall: quality, safe, green ELV services',
  },
  {
    src: SITE_MEDIA.cultureValues,
    altZh: '企业文化：携手共进 共赢未来',
    altEn: 'Values wall: join hands, win together',
  },
] as const;

/** 高德地图：洪洞县甘亭环保科技产业园（甘亭镇附近坐标） */
export const MAP = {
  /** 洪洞县甘亭镇附近 */
  lng: 111.6005,
  lat: 36.183,
  nameZh: '山西华成攒碳循环科技有限公司',
  nameEn: 'Shanxi Huacheng Zantan Circulation Technology',
  addressZh: '山西省临汾市洪洞县临汾经济开发区甘亭工业园第九大道智能产业园1号',
  addressEn: 'No.1 Intelligent Industrial Park, 9th Avenue, Ganting Industrial Park, Hongdong, Linfen, Shanxi',
  get markerUrl() {
    const name = encodeURIComponent(this.nameZh);
    return `https://uri.amap.com/marker?position=${this.lng},${this.lat}&name=${name}&src=zantan&coordinate=gaode&callnative=1&address=${encodeURIComponent(this.addressZh)}`;
  },
  get searchUrl() {
    return `https://uri.amap.com/search?keyword=${encodeURIComponent(this.addressZh)}&city=${encodeURIComponent('临汾')}&view=map&src=zantan`;
  },
};
