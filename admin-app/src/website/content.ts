export type Lang = 'zh' | 'en';

/** 对外联系方式 */
export const CONTACT = {
  regionZh: '山西省临汾市洪洞县',
  regionEn: 'Hongdong, Linfen, Shanxi, China',
  phones: ['13593526880', '15340913366'] as const,
  /** 兼容旧字段：主显示号 */
  phone: '13593526880 / 15340913366',
  email: 'jack.li@co-success.com.hk',
  addressZh: '山西省临汾市洪洞县临汾经济开发区甘亭工业园第九大道智能产业园1号',
  addressEn: 'No.1 Intelligent Industrial Park, 9th Avenue, Ganting Industrial Park, Linfen Economic Development Zone, Hongdong, Linfen, Shanxi',
  wechatHintZh: '添加手机号为微信好友，备注「官网询价」',
  wechatHintEn: 'Add either phone number on WeChat and note “Website inquiry”',
};

export type Step = { title: string; body: string };
export type Card = { title: string; body: string };
export type NewsItem = {
  title: string;
  date: string;
  summary: string;
  image?: string;
};

export type SiteCopy = {
  brand: string;
  brandEn: string;
  tagline: string;
  nav: {
    home: string;
    process: string;
    products: string;
    compliance: string;
    news: string;
    about: string;
    inquiry: string;
    contact: string;
  };
  langLabel: string;
  menuOpen: string;
  menuClose: string;
  footer: {
    blurb: string;
    visit: string;
    rights: string;
    icp: string;
    mps: string;
  };
  pending: string;
  cs: {
    title: string;
    open: string;
    close: string;
    wechat: string;
    call: string;
    inquiry: string;
    hint: string;
    greeting: string;
    placeholder: string;
    send: string;
    connecting: string;
    offlineTip: string;
    waitingTip: string;
    endedTip: string;
    chips: string[];
  };
  home: {
    kicker: string;
    title: string;
    lead: string;
    ctaProcess: string;
    ctaInquiry: string;
    ctaContact: string;
    stats: { value: string; label: string }[];
    introKicker: string;
    introTitle: string;
    introMore: string;
    introParagraphs: string[];
    flowTitle: string;
    flowLead: string;
    flowMore: string;
    productTitle: string;
    productLead: string;
    productMore: string;
    videoTitle: string;
    videoLead: string;
    promoTitle: string;
    promoLead: string;
    newsTitle: string;
    newsLead: string;
    newsMore: string;
  };
  process: {
    kicker: string;
    title: string;
    lead: string;
    steps: Step[];
  };
  products: {
    kicker: string;
    title: string;
    lead: string;
    items: Card[];
  };
  compliance: {
    kicker: string;
    title: string;
    lead: string;
    licenseTitle: string;
    licenseLead: string;
    licenseAlt: string;
    items: Card[];
  };
  news: {
    kicker: string;
    title: string;
    lead: string;
    items: NewsItem[];
  };
  about: {
    kicker: string;
    title: string;
    paragraphs: string[];
    points: Card[];
    promoTitle: string;
    promoStats: { value: string; label: string }[];
    highlights: Card[];
    cultureKicker: string;
    cultureTitle: string;
    cultureLead: string;
  };
  contact: {
    kicker: string;
    title: string;
    lead: string;
    region: string;
    phone: string;
    email: string;
    address: string;
    map: string;
    mapOpen: string;
    inquiryCta: string;
  };
  inquiry: {
    kicker: string;
    title: string;
    lead: string;
    name: string;
    phone: string;
    email: string;
    company: string;
    category: string;
    content: string;
    contentHint: string;
    submit: string;
    submitting: string;
    note: string;
    again: string;
    successTitle: string;
    successBody: string;
    error: string;
    categories: { value: string; label: string }[];
  };
};

const stepsZh: Step[] = [
  { title: '收车登记', body: '登记来源车辆、车型与车主信息，建立一车一档，作为后续验车、结算和拆解的起点。' },
  { title: '验车影像', body: '对车辆外观、铭牌和关键总成拍照留档，核对车况，避免后续交接争议。' },
  { title: '过磅结算', body: '整车过磅、残值议价并完成结算，重量与金额对应到同一台车。' },
  { title: '报废与回收证明', body: '完成报废机动车回收证明开具与归档，区分营运与非营运车辆。' },
  { title: '预处理', body: '抽排油液等危废，完成拆顶等预处理，降低拆解现场的安全与环保风险。' },
  { title: '精细拆解', body: '按总成拆下可再利用配件，记录拆解人员与日期，进入配件库。' },
  { title: '综合拆解分类', body: '剩余车体综合拆解，按材质分拣为废钢、有色金属、塑料和橡胶。' },
  { title: '再生材料出库', body: '分类后的再生材料称重、入库并按订单出库，形成闭环。' },
];

const stepsEn: Step[] = [
  { title: 'Vehicle intake', body: 'Register the source vehicle, model, and owner, and open one file per vehicle for inspection, settlement, and dismantling.' },
  { title: 'Inspection images', body: 'Photograph the body, nameplate, and key assemblies so condition is on record before handover.' },
  { title: 'Weighing and settlement', body: 'Weigh the vehicle, agree the residual value, and settle so weight and payment stay on the same record.' },
  { title: 'Recycling certificate', body: 'Issue and file the end-of-life recycling certificate for operating and non-operating vehicles.' },
  { title: 'Pre-treatment', body: 'Drain fluids and other hazardous residues, and complete roof removal before the main dismantling line.' },
  { title: 'Selective dismantling', body: 'Remove reusable assemblies, record who dismantled the vehicle and when, and move parts into storage.' },
  { title: 'Bulk dismantling and sorting', body: 'Dismantle the remaining body and sort scrap steel, non-ferrous metal, plastic, and rubber.' },
  { title: 'Secondary materials outbound', body: 'Weigh sorted secondary materials, store them, and ship against orders to close the loop.' },
];

const newsZh: NewsItem[] = [
  {
    title: '临汾报废车厂怎么选？看资质、流程和回收证明就够了',
    date: '2025-11',
    summary:
      '搜临汾报废车厂时，优先核对商务厅资质、回收证明与一车一档追溯；华成攒碳位于洪洞甘亭工业园，提供规范回收拆解服务。',
    image: '/site/ppt-yard.jpg',
  },
  {
    title: '山西报废车厂怎么比？别只看排名，先比这 5 项',
    date: '2025-11',
    summary:
      '资质、服务半径、证明办理、危废处置与追溯能力，比口头「排名」更可靠；临汾华成攒碳按合规标准运营。',
    image: '/site/ppt-profile.jpg',
  },
  {
    title: '临汾报废车回收流程一览：从评估到回收证明',
    date: '2025-10',
    summary:
      '收车登记、验车、过磅结算、回收证明、预处理与精拆出库——正规临汾报废车厂的常见闭环说明。',
    image: '/site/ppt-line.jpg',
  },
  {
    title: '临汾洪洞报废车厂地址：华成攒碳甘亭工业园',
    date: '2025-10',
    summary:
      '地址：洪洞县临汾经济开发区甘亭工业园第九大道智能产业园1号；电话 13593526880 / 15340913366。',
    image: '/site/ppt-team.jpg',
  },
  {
    title: '厂区建成投产',
    date: '2024-04',
    summary: '项目于 2024 年 4 月建成投产，小车精拆线与智能工位投入使用，实现规范化、可视化拆解作业。',
    image: '/site/ppt-line.jpg',
  },
  {
    title: '智能拆解工位投入生产',
    date: '2024-03',
    summary: '双机械臂智能工位上线，提升拆解效率与现场安全，展示现代化拆解能力。',
    image: '/site/ppt-robot.jpg',
  },
];

const newsEn: NewsItem[] = [
  {
    title: 'Plant enters production',
    date: '2024-04',
    summary: 'The project entered production in April 2024, with a precision line and automated stations for standardized, visible dismantling.',
    image: '/site/ppt-line.jpg',
  },
  {
    title: 'Automated dismantling stations online',
    date: '2024-03',
    summary: 'Twin robotic stations raise throughput and workplace safety across the modern dismantling line.',
    image: '/site/ppt-robot.jpg',
  },
  {
    title: 'Plant team briefing and safety day',
    date: '2024-04',
    summary: 'A yard assembly reinforces safe operations and green dismantling as daily practice.',
    image: '/site/ppt-team.jpg',
  },
  {
    title: 'Building a green dismantling base in Linfen',
    date: '2024-06',
    summary: 'We keep closing the loop from intake through dismantling to secondary materials under compliant operations.',
    image: '/site/ppt-yard.jpg',
  },
];

export const COPY: Record<Lang, SiteCopy> = {
  zh: {
    brand: '山西华成攒碳循环科技',
    brandEn: 'Shanxi Huacheng Zantan Circulation Technology',
    tagline: '临汾报废车厂 · 规范拆解 · 资源再生',
    nav: {
      home: '首页',
      process: '拆解流程',
      products: '服务项目',
      compliance: '合规',
      news: '新闻资讯',
      about: '关于我们',
      inquiry: '询价',
      contact: '联系',
    },
    langLabel: 'EN',
    menuOpen: '打开菜单',
    menuClose: '关闭菜单',
    footer: {
      blurb: '临汾正规报废车厂：报废机动车回收、规范拆解与资源再生。',
      visit: '栏目',
      rights: '山西华成攒碳循环科技有限公司',
      icp: '晋ICP备2026012984号-2',
      mps: '晋公网安备14102402000501号',
    },
    pending: '资料待补充',
    cs: {
      title: '在线客服',
      open: '在线客服',
      close: '关闭',
      wechat: '微信询价',
      call: '电话咨询',
      inquiry: '填写询价单',
      hint: CONTACT.wechatHintZh,
      greeting: '您好，我是华成攒碳在线客服，请问有什么可以帮您？',
      placeholder: '请输入您的问题…',
      send: '发送',
      connecting: '连接中…',
      offlineTip: '网络已断开，正在重连',
      waitingTip: '客服接入前可先留言，我们会尽快回复',
      endedTip: '会话已结束，重新打开可再次咨询',
      chips: ['报废车回收', '回用件采购', '再生材料咨询'],
    },
    home: {
      kicker: '山西临汾 · 正规报废车厂',
      title: '临汾报废车厂 · 把每一台报废车拆成可追溯的资源',
      lead: '山西华成攒碳循环科技是位于临汾市洪洞县的正规报废车厂，持山西省商务厅资质，提供收车评估、规范拆解、回收证明与再生材料出库一站式服务。',
      ctaProcess: '查看拆解流程',
      ctaInquiry: '微信询价',
      ctaContact: '联系我们',
      stats: [
        { value: '精拆线', label: '现代化智能产线' },
        { value: '1车1档', label: '全程可追溯' },
        { value: '绿色循环', label: '资源闭环利用' },
      ],
      introKicker: '企业简介',
      introTitle: '临汾报废车厂 · 山西华成攒碳',
      introMore: '了解更多',
      introParagraphs: [
        '该项目由山西华成攒碳循环科技有限公司投资建设，于 2022 年 7 月签约，2023 年 1 月开工建设，2024 年 4 月建成投产，是临汾地区专业的报废车回收拆解企业。',
        '公司位于临汾经济开发区甘亭工业园区，占地 25,000 平米，获商务厅批准拆解产能 25,000 台（含 5,000 台新能源车），员工 60 余人，专业从事机动车回收报废拆解，服务临汾及山西周边车主与单位。',
        '项目计划总投资 1,500 万元，目前已投产，具备年回收拆解 15,000 辆废旧汽车的能力，为车主提供评估、拆解、回收与处理一站式服务。在山西报废车厂选择中，合规资质与可追溯流程是我们的核心优势。',
      ],
      flowTitle: '从收车到出库',
      flowLead: '流程与厂内作业一致：先建档，再拆解，最后分类出库。',
      flowMore: '完整流程',
      productTitle: '我们提供的服务',
      productLead: '面向车主与企业客户，提供评估、收车、规范拆解与资源再生等配套服务。',
      productMore: '查看服务',
      videoTitle: '企业宣传片',
      videoLead: '走进厂区，了解精拆线、智能工位与绿色循环现场。',
      promoTitle: '企业宣传',
      promoLead: '位于临汾市洪洞县甘亭环保科技产业园；精拆线与智能工位投运，坚持合规拆解与再生材料闭环。',
      newsTitle: '新闻资讯',
      newsLead: '厂区动态、宣传日报与绿色拆解资讯。',
      newsMore: '更多资讯',
    },
    process: {
      kicker: '作业链路',
      title: '拆解流程',
      lead: '从收车建档到精拆分类、再生材料出库，每一步留下车辆、人员和日期，方便追溯。',
      steps: stepsZh,
    },
    products: {
      kicker: '服务',
      title: '临汾报废车回收与拆解服务',
      lead: '围绕报废机动车全流程，为临汾及山西车主提供评估、回收、规范拆解与再生资源处理等服务。',
      items: [
        { title: '车辆评估', body: '对报废车辆进行车况与残值评估，为车主提供清晰、合理的处置建议。' },
        { title: '报废车回收', body: '规范接收报废机动车，完成来源登记与一车一档建档，便于后续追溯。' },
        { title: '过磅结算', body: '整车过磅、议价结算，重量与金额对应到同一台车，流程透明。' },
        { title: '规范拆解', body: '经预处理后进入精拆与综合拆解，危废单独收集，保障安全与环保。' },
        { title: '回收证明办理', body: '协助办理报废机动车回收证明，营运与非营运车辆分类归档。' },
        { title: '再生资源处理', body: '按材质分类废钢、有色金属、塑料与橡胶，进入再生利用渠道。' },
      ],
    },
    compliance: {
      kicker: '规范经营',
      title: '合规与环保',
      lead: '回收、拆解和贮存按报废机动车管理要求执行。公司持有山西省商务厅核发的报废机动车回收拆解企业资质认定证书。',
      licenseTitle: '拆解资质证书',
      licenseLead: '证书编码 1410240019，由山西省商务厅批准，经营范围为报废机动车回收拆解（含新能源汽车回收拆解业务）。',
      licenseAlt: '报废机动车回收拆解企业资质认定证书',
      items: [
        { title: '资质范围内回收', body: '只接收符合报废机动车回收范围的车辆，并完成来源登记。' },
        { title: '回收证明', body: '办结后出具并归档回收证明，营运与非营运车辆分开统计。' },
        { title: '分类贮存', body: '金属、塑料、橡胶和危废分区存放，避免交叉污染。' },
        { title: '危废单独处置', body: '燃油、机油、制冷剂等在预处理阶段收集，交由有资质单位处置。' },
      ],
    },
    news: {
      kicker: '资讯',
      title: '新闻资讯',
      lead: '宣传性新闻、厂区日报与企业动态，展示绿色拆解与循环利用成果。',
      items: newsZh,
    },
    about: {
      kicker: '',
      title: '关于临汾报废车厂华成攒碳',
      paragraphs: [
        '山西华成攒碳是临汾地区专业报废车厂，从事报废机动车回收与拆解，于 2022 年 7 月签约，2023 年 1 月开工建设，2024 年 4 月建成投产。',
        '山西华成攒碳循环科技有限公司位于临汾经济开发区甘亭工业园区，成立于 2022 年 7 月，占地 25,000 平米，获商务厅批准拆解产能 25,000 台（含 5,000 台新能源车），员工 60 余人。是一家专业从事机动车回收报废拆解业务的企业。我们致力于为广大车主提供优质、安全、环保的汽车报废服务，让车辆得到合理利用，同时也为环境保护做出贡献。',
        '我们拥有一支六十人的专业团队，具备丰富的汽车报废经验和技术能力，可为车主提供一站式报废服务。服务范围包括汽车评估、汽车拆解、汽车回收、汽车处理等多个环节，确保车辆得到安全、环保的处理。我们始终坚持以客户为中心，提供优质服务与合理价格，让更多车主认识到汽车报废的重要性，为环保事业贡献力量。',
        '该项目计划总投资 1,500 万元，主要从事报废汽车拆解。目前项目已投产，已实现年回收拆解 15,000 辆废旧汽车的能力。',
      ],
      points: [
        { title: '一站式服务', body: '覆盖汽车评估、拆解、回收与处理全流程，为车主提供优质、安全、环保的报废服务。' },
        { title: '专业团队', body: '六十余人专业团队，具备丰富的汽车报废经验与技术能力，保障规范作业。' },
        { title: '绿色循环', body: '合规拆解与分类再生，推动报废车辆资源合理利用，助力环境保护。' },
      ],
      promoTitle: '企业概况',
      promoStats: [
        { value: '25,000㎡', label: '厂区占地面积' },
        { value: '25,000台', label: '批准拆解产能（含新能源 5,000 台）' },
        { value: '1,500万', label: '计划总投资' },
        { value: '15,000辆', label: '年回收拆解能力' },
      ],
      highlights: [
        { title: '签约落地', body: '2022 年 7 月签约，2023 年 1 月开工建设，2024 年 4 月建成投产。' },
        { title: '企业规模', body: '位于临汾经济开发区甘亭工业园区，占地 25,000 平米，员工 60 余人，获批拆解产能 25,000 台（含 5,000 台新能源车）。' },
        { title: '项目进展', body: '计划总投资 1,500 万元，目前已投产，具备年回收拆解 15,000 辆废旧汽车的能力。' },
      ],
      cultureKicker: '文化',
      cultureTitle: '企业文化',
      cultureLead: '以优质、安全、环保为服务准则，坚持态度、细节、目标、行动与团队协同，推动回收·拆解·再生闭环。',
    },
    contact: {
      kicker: '联络',
      title: '联系我们',
      lead: '业务咨询可电话、微信询价，或提交在线询价表单，我们会尽快回复。',
      region: '所在地区',
      phone: '电话 / 微信',
      email: '邮箱',
      address: '地址',
      map: '高德地图定位',
      mapOpen: '在高德地图中打开',
      inquiryCta: '前往在线询价',
    },
    inquiry: {
      kicker: '业务咨询',
      title: '在线询价',
      lead: '填写报废车回收、拆解服务或再生材料需求；也可添加客服手机号为微信好友沟通。',
      name: '联系人',
      phone: '联系电话',
      email: '邮箱',
      company: '单位名称',
      category: '询价类型',
      content: '需求说明',
      contentHint: '例如：车型数量、服务类型、材料规格、期望时间等',
      submit: '提交询价',
      submitting: '提交中…',
      note: '仅用于业务跟进，不会用于营销推送。',
      again: '再填一份',
      successTitle: '提交成功',
      successBody: '我们已收到您的询价，会尽快与您联系。',
      error: '提交失败，请稍后重试',
      categories: [
        { value: 'VEHICLE', label: '报废车回收' },
        { value: 'SERVICE', label: '拆解服务' },
        { value: 'MATERIAL', label: '再生材料' },
        { value: 'OTHER', label: '其他咨询' },
      ],
    },
  },
  en: {
    brand: 'Shanxi Huacheng Zantan Circulation Technology',
    brandEn: '山西华成攒碳循环科技',
    tagline: 'End-of-life vehicles · Traceable dismantling · Secondary resources',
    nav: {
      home: 'Home',
      process: 'Process',
      products: 'Services',
      compliance: 'Compliance',
      news: 'News',
      about: 'About',
      inquiry: 'Inquiry',
      contact: 'Contact',
    },
    langLabel: '中文',
    menuOpen: 'Open menu',
    menuClose: 'Close menu',
    footer: {
      blurb: 'Intake, compliant dismantling, and secondary-resource recovery from end-of-life vehicles.',
      visit: 'Sections',
      rights: 'Shanxi Huacheng Zantan Circulation Technology Co., Ltd.',
      icp: '晋ICP备2026012984号-2',
      mps: '晋公网安备14102402000501号',
    },
    pending: 'Details to be updated',
    cs: {
      title: 'Live customer service',
      open: 'Live help',
      close: 'Close',
      wechat: 'WeChat inquiry',
      call: 'Call us',
      inquiry: 'Inquiry form',
      hint: CONTACT.wechatHintEn,
      greeting: 'Hello — how can Huacheng Zantan help you today?',
      placeholder: 'Type your question…',
      send: 'Send',
      connecting: 'Connecting…',
      offlineTip: 'Disconnected — reconnecting',
      waitingTip: 'An agent will join soon. You can leave a message.',
      endedTip: 'This chat ended. Open again to start a new one.',
      chips: ['Vehicle recycling', 'Used parts', 'Secondary materials'],
    },
    home: {
      kicker: 'Linfen, Shanxi · Green dismantling',
      title: 'Every scrapped vehicle becomes a traceable resource',
      lead: 'Shanxi Huacheng Zantan operates in Ganting Eco-Tech Industrial Park, Hongdong, offering intake assessment, compliant dismantling, and secondary-resource services.',
      ctaProcess: 'See the process',
      ctaInquiry: 'WeChat inquiry',
      ctaContact: 'Contact',
      stats: [
        { value: 'Precision', label: 'Modern smart dismantling line' },
        { value: '1 file', label: 'Per vehicle trace' },
        { value: 'Green loop', label: 'Closed-loop recycling' },
      ],
      introKicker: 'About us',
      introTitle: 'Shanxi Huacheng Zantan',
      introMore: 'Learn more',
      introParagraphs: [
        'Invested by Shanxi Huacheng Zantan Circulation Technology Co., Ltd., the project was signed in July 2022, construction started in January 2023, and production began in April 2024.',
        'Based in Ganting Industrial Park, Linfen Economic Development Zone, the plant covers 25,000 m², with an approved dismantling capacity of 25,000 vehicles (including 5,000 NEVs) and a team of over 60 people.',
        'Total planned investment is RMB 15 million. The plant is in production and can recover and dismantle about 15,000 end-of-life vehicles a year.',
      ],
      flowTitle: 'From intake to shipment',
      flowLead: 'The public process matches the yard: open a file, dismantle, then sort and ship.',
      flowMore: 'Full process',
      productTitle: 'Our services',
      productLead: 'Assessment, intake, compliant dismantling, and secondary-resource handling for owners and business clients.',
      productMore: 'View services',
      videoTitle: 'Company film',
      videoLead: 'Tour the precision line, automated stations, and green recycling yard.',
      promoTitle: 'Company profile',
      promoLead: 'Based in Ganting Eco-Tech Industrial Park, Hongdong, Linfen. Precision lines and smart stations support compliant dismantling and recycling.',
      newsTitle: 'News',
      newsLead: 'Plant updates, promo diaries, and green dismantling stories.',
      newsMore: 'All news',
    },
    process: {
      kicker: 'Operating chain',
      title: 'Dismantling process',
      lead: 'From intake through selective dismantling and secondary-material shipment, each step keeps the vehicle, the operator, and the date.',
      steps: stepsEn,
    },
    products: {
      kicker: 'Services',
      title: 'Service offerings',
      lead: 'End-to-end services for end-of-life vehicles: assessment, recovery, compliant dismantling, and secondary-resource handling.',
      items: [
        { title: 'Vehicle assessment', body: 'Evaluate condition and residual value so owners get a clear, practical disposal plan.' },
        { title: 'ELV recovery', body: 'Accept end-of-life vehicles within licensed scope, register the source, and open one file per vehicle.' },
        { title: 'Weighing and settlement', body: 'Weigh, price, and settle transparently so weight and payment stay on the same record.' },
        { title: 'Compliant dismantling', body: 'Pre-treat, then run selective and bulk dismantling with segregated hazardous-waste handling.' },
        { title: 'Recycling certificates', body: 'Help issue and file recycling certificates for operating and non-operating vehicles.' },
        { title: 'Secondary resources', body: 'Sort steel, non-ferrous metals, plastics, and rubber into recycling channels.' },
      ],
    },
    compliance: {
      kicker: 'Operating rules',
      title: 'Compliance and environment',
      lead: 'Recovery, dismantling, and storage follow end-of-life vehicle requirements. The company holds an ELV recycling and dismantling qualification certificate issued by the Shanxi Department of Commerce.',
      licenseTitle: 'Dismantling qualification',
      licenseLead: 'Certificate No. 1410240019, approved by the Shanxi Department of Commerce for ELV recycling and dismantling, including new-energy vehicles.',
      licenseAlt: 'Qualification certificate for end-of-life vehicle recycling and dismantling enterprises',
      items: [
        { title: 'Licensed recovery', body: 'Only vehicles within the permitted recovery scope are accepted, and each source is registered.' },
        { title: 'Recycling certificate', body: 'A recycling certificate is issued and filed. Operating and non-operating vehicles are counted separately.' },
        { title: 'Segregated storage', body: 'Metals, plastics, rubber, and hazardous waste stay in separate areas.' },
        { title: 'Hazardous waste', body: 'Fuel, oil, and refrigerant are collected during pre-treatment and sent to licensed handlers.' },
      ],
    },
    news: {
      kicker: 'Updates',
      title: 'News',
      lead: 'Promotional stories, plant diaries, and company updates on green dismantling.',
      items: newsEn,
    },
    about: {
      kicker: 'Company',
      title: 'About Shanxi Huacheng Zantan',
      paragraphs: [
        'Invested by Shanxi Huacheng Zantan Circulation Technology Co., Ltd., the project was signed in July 2022, construction started in January 2023, and production began in April 2024.',
        'Located in Ganting Industrial Park, Linfen Economic Development Zone, the company was founded in July 2022. The plant covers 25,000 m², holds Commerce Department approval for 25,000 vehicles of dismantling capacity (including 5,000 NEVs), and employs more than 60 people. We specialize in motor-vehicle recovery and dismantling, and provide safe, environmentally responsible end-of-life vehicle services so resources are reused and the environment is protected.',
        'Our team of about sixty professionals brings strong ELV experience and technical capability for one-stop assessment, dismantling, recovery, and disposal. We stay customer-focused, offer fair pricing, and help more owners treat vehicle retirement as part of environmental responsibility.',
        'Planned investment totals RMB 15 million, focused on end-of-life vehicle dismantling. The project is in production and can already recover and dismantle about 15,000 vehicles a year.',
      ],
      points: [
        { title: 'One-stop service', body: 'Assessment, dismantling, recovery, and disposal in one flow—safe, compliant, and environmentally responsible.' },
        { title: 'Expert team', body: 'More than sixty professionals with deep ELV experience keep operations standardized and reliable.' },
        { title: 'Green loop', body: 'Compliant dismantling and sorted recycling put end-of-life vehicles back into productive use.' },
      ],
      promoTitle: 'At a glance',
      promoStats: [
        { value: '25,000 m²', label: 'Plant area' },
        { value: '25,000 units', label: 'Approved capacity (incl. 5,000 NEVs)' },
        { value: 'RMB 15M', label: 'Planned investment' },
        { value: '15,000/yr', label: 'Annual recovery capacity' },
      ],
      highlights: [
        { title: 'Project timeline', body: 'Signed July 2022, construction January 2023, production April 2024.' },
        { title: 'Scale', body: 'Ganting Industrial Park, Linfen Economic Development Zone; 25,000 m² site, 60+ staff, approved capacity 25,000 vehicles (incl. 5,000 NEVs).' },
        { title: 'Progress', body: 'RMB 15 million planned investment; now in production with capacity for about 15,000 vehicles a year.' },
      ],
      cultureKicker: 'Culture',
      cultureTitle: 'Corporate culture',
      cultureLead: 'Quality, safety, and environmental care guide our work—backed by attitude, detail, goals, action, and teamwork across recovery, dismantling, and regeneration.',
    },
    contact: {
      kicker: 'Reach us',
      title: 'Contact',
      lead: 'Call, inquire on WeChat, or submit the online form and we will follow up.',
      region: 'Region',
      phone: 'Phone / WeChat',
      email: 'Email',
      address: 'Address',
      map: 'Amap location',
      mapOpen: 'Open in Amap',
      inquiryCta: 'Go to inquiry form',
    },
    inquiry: {
      kicker: 'Business enquiry',
      title: 'Request a quote',
      lead: 'Tell us about vehicle recovery, dismantling services, or secondary materials—or add our phone number on WeChat.',
      name: 'Contact name',
      phone: 'Phone',
      email: 'Email',
      company: 'Company',
      category: 'Enquiry type',
      content: 'Requirements',
      contentHint: 'e.g. vehicle count, service type, material specs, preferred timing',
      submit: 'Submit enquiry',
      submitting: 'Submitting…',
      note: 'Used only for business follow-up, not marketing.',
      again: 'Submit another',
      successTitle: 'Submitted',
      successBody: 'We have received your enquiry and will contact you shortly.',
      error: 'Submission failed. Please try again later.',
      categories: [
        { value: 'VEHICLE', label: 'Vehicle recovery' },
        { value: 'SERVICE', label: 'Dismantling service' },
        { value: 'MATERIAL', label: 'Secondary materials' },
        { value: 'OTHER', label: 'Other' },
      ],
    },
  },
};
