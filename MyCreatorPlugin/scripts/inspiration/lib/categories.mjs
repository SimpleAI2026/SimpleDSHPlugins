export const MODEL_CATEGORIES = [
  'Architecture & Spaces',
  'Brand & Logos',
  'Characters & People',
  'Charts & Infographics',
  'Documents & Publishing',
  'Game & Entertainment',
  'History & Classical Themes',
  'Illustration & Art',
  'Other Use Cases',
  'Photography & Realism',
  'Posters & Typography',
  'Products & E-commerce',
  'Scenes & Storytelling',
  'UI & Interfaces',
  'Editing & Reference',
];

const EVOLINK = {
  'ad-creative': 'Posters & Typography',
  character: 'Characters & People',
  comparison: 'Other Use Cases',
  ecommerce: 'Products & E-commerce',
  portrait: 'Photography & Realism',
  poster: 'Posters & Typography',
  ui: 'UI & Interfaces',
};

const GPT_IMAGE2_SKILL = {
  'Anime & Manga': 'Illustration & Art',
  Gaming: 'Game & Entertainment',
  'Retro & Cyberpunk': 'Illustration & Art',
  'Cinematic & Animation': 'Scenes & Storytelling',
  'Character Design': 'Characters & People',
  'Typography & Posters': 'Posters & Typography',
  Illustration: 'Illustration & Art',
  Watercolor: 'Illustration & Art',
  'Ink & Chinese': 'Illustration & Art',
  'Pixel Art': 'Illustration & Art',
  Isometric: 'Illustration & Art',
  'Product & Food': 'Products & E-commerce',
  'Brand Systems & Identity': 'Brand & Logos',
  Photography: 'Photography & Realism',
  'Infographics & Field Guides': 'Charts & Infographics',
  'Research Paper Figures': 'Charts & Infographics',
  'Official OpenAI Cookbook Examples': 'Other Use Cases',
  'Edit Endpoint Showcase': 'Editing & Reference',
  'UI/UX Mockups': 'UI & Interfaces',
  'Data Visualization': 'Charts & Infographics',
  'Technical Illustration': 'Illustration & Art',
  'Architecture & Interior': 'Architecture & Spaces',
  'Scientific & Educational': 'Charts & Infographics',
  'Fashion Editorial': 'Photography & Realism',
  'Fine Art Painting': 'Illustration & Art',
  'More Illustration Styles': 'Illustration & Art',
  'Cinematic Film References': 'Scenes & Storytelling',
  'Beauty & Lifestyle': 'Photography & Realism',
  'Events & Experience': 'Scenes & Storytelling',
  'Tattoo Design': 'Illustration & Art',
  'Screen Photography': 'Photography & Realism',
};

const ZEROLU_GPT = {
  'Photography & Photorealism': 'Photography & Realism',
  'Game & Entertainment': 'Game & Entertainment',
  'UI/UX & Social Media': 'UI & Interfaces',
  'Video, Animation & Collage': 'Scenes & Storytelling',
  'Typography & Poster Design': 'Posters & Typography',
  'Infographics, Education & Documents': 'Charts & Infographics',
  'Character & Consistency': 'Characters & People',
  'Image Editing & Style Transfer': 'Editing & Reference',
};

const ZEROLU_NANO = {
  'Photorealism & Aesthetics': 'Photography & Realism',
  'Creative Experiments': 'Illustration & Art',
  'Education & Knowledge': 'Charts & Infographics',
  'E-commerce & Virtual Studio': 'Products & E-commerce',
  'Workplace & Productivity': 'Other Use Cases',
  'Photo Editing & Restoration': 'Editing & Reference',
  'Interior Design': 'Architecture & Spaces',
  'Social Media & Marketing': 'Posters & Typography',
  'Daily Life & Translation': 'Scenes & Storytelling',
  'Social Networking & Avatars': 'Characters & People',
};

const YOUMIND = {
  'Profile / Avatar': 'Characters & People',
  'Social Media Post': 'UI & Interfaces',
  'Infographic / Edu Visual': 'Charts & Infographics',
  'YouTube Thumbnail': 'Posters & Typography',
  'Comic / Storyboard': 'Illustration & Art',
  'Product Marketing': 'Products & E-commerce',
  'E-commerce Main Image': 'Products & E-commerce',
  'Game Asset': 'Game & Entertainment',
  'Poster / Flyer': 'Posters & Typography',
  'App / Web Design': 'UI & Interfaces',
  Photography: 'Photography & Realism',
  'Cinematic / Film Still': 'Scenes & Storytelling',
  'Anime / Manga': 'Illustration & Art',
  Illustration: 'Illustration & Art',
  'Sketch / Line Art': 'Illustration & Art',
  'Comic / Graphic Novel': 'Illustration & Art',
  '3D Render': 'Illustration & Art',
  'Chibi / Q-Style': 'Illustration & Art',
  Isometric: 'Illustration & Art',
  'Pixel Art': 'Illustration & Art',
  'Oil Painting': 'Illustration & Art',
  Watercolor: 'Illustration & Art',
  'Ink / Chinese Style': 'Illustration & Art',
  'Retro / Vintage': 'Illustration & Art',
  'Cyberpunk / Sci-Fi': 'Illustration & Art',
  Minimalism: 'Illustration & Art',
  'Portrait / Selfie': 'Characters & People',
  'Influencer / Model': 'Characters & People',
  Character: 'Characters & People',
  'Group / Couple': 'Characters & People',
  Product: 'Products & E-commerce',
  'Food / Drink': 'Photography & Realism',
  'Fashion Item': 'Products & E-commerce',
  'Animal / Creature': 'Illustration & Art',
  Vehicle: 'Products & E-commerce',
  'Architecture / Interior': 'Architecture & Spaces',
  'Landscape / Nature': 'Photography & Realism',
  'Cityscape / Street': 'Photography & Realism',
  'Diagram / Chart': 'Charts & Infographics',
  'Text / Typography': 'Posters & Typography',
  'Abstract / Background': 'Illustration & Art',
};

const GLIDEA_TOP = {
  有趣: 'Illustration & Art',
  生活: 'Photography & Realism',
  工作: 'Posters & Typography',
  学习: 'Charts & Infographics',
};

const GLIDEA_SUB = {
  电商: 'Products & E-commerce',
  装修: 'Architecture & Spaces',
  头像: 'Characters & People',
  海报: 'Posters & Typography',
  封面: 'Posters & Typography',
  PPT: 'Posters & Typography',
  信息图: 'Charts & Infographics',
  插画: 'Illustration & Art',
  漫画: 'Illustration & Art',
  表情包: 'Illustration & Art',
  滤镜: 'Editing & Reference',
  美食: 'Photography & Realism',
  穿搭: 'Characters & People',
  解构: 'Editing & Reference',
  旅游: 'Scenes & Storytelling',
  Cosplay: 'Photography & Realism',
  吐槽: 'Scenes & Storytelling',
  想象: 'Illustration & Art',
  总结: 'Charts & Infographics',
};

export function mapEvoLinkCategory(slug) {
  return EVOLINK[slug] ?? 'Other Use Cases';
}

export function mapGptImage2SkillCategory(label) {
  return GPT_IMAGE2_SKILL[label] ?? 'Other Use Cases';
}

export function mapZeroLuGptCategory(section) {
  return ZEROLU_GPT[section] ?? 'Other Use Cases';
}

export function mapZeroLuNanoCategory(section) {
  return ZEROLU_NANO[section] ?? 'Other Use Cases';
}

export function youMindCategoryFromTitle(title) {
  for (const category of Object.keys(YOUMIND).sort((a, b) => b.length - a.length)) {
    const prefix = `${category} - `;
    if (title.startsWith(prefix)) return { category, name: title.slice(prefix.length).trim() };
  }
  return { category: '', name: title };
}

export function mapYouMindCategory(category) {
  return YOUMIND[category] ?? '';
}

export function mapGlideaCategory(top, sub) {
  return GLIDEA_SUB[sub] || GLIDEA_TOP[top] || 'Other Use Cases';
}

export function classifyCategory(title, prompt) {
  const text = `${title}\n${prompt}`.toLowerCase();
  const rules = [
    [/game|游戏|rpg|hud/, 'Game & Entertainment'],
    [/e-?commerce|电商|product|产品|商品|packaging/, 'Products & E-commerce'],
    [/infographic|信息图|chart|diagram|流程图|数据分析|数据分析|timeline|图表|科普/, 'Charts & Infographics'],
    [/architecture|室内|建筑|interior|room|空间设计/, 'Architecture & Spaces'],
    [/logo|brand|品牌|vi\s|identity/, 'Brand & Logos'],
    [/edit(ing)?|修复|重绘|style transfer|换装|换脸|remove|outpaint|inpaint|参考图/, 'Editing & Reference'],
    [/ui\b|interface|app\b|web\b|界面|网页|截图|mockup/, 'UI & Interfaces'],
    [/poster|海报|typography|排版|封面|flyer|banner/, 'Posters & Typography'],
    [/comic|manga|漫画|分镜|storyboard/, 'Illustration & Art'],
    [/illustration|插画|画画|watercolor|水彩|oil painting|手绘|cartoon|动画|anime|二次元/, 'Illustration & Art'],
    [/portrait|selfie|人物|肖像|avatar|头像|角色|character/, 'Characters & People'],
    [/photo|摄影|写实|photoreal|camera|camera|电影|cinematic/, 'Photography & Realism'],
    [/map|地图|travel|旅行|城市|street|场景|story/, 'Scenes & Storytelling'],
    [/document|文档|ppt|slide|报告|论文/, 'Documents & Publishing'],
  ];
  for (const [pattern, category] of rules) if (pattern.test(text)) return category;
  return 'Other Use Cases';
}

export function ensureModelCategory(value) {
  return MODEL_CATEGORIES.includes(value) ? value : 'Other Use Cases';
}
