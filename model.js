((root) => {
  'use strict';
  const stageStates = {planned:'برنامه‌ریزی', active:'در حال اجرا', done:'تکمیل‌شده'};
  const decisionStates = {proposed:'پیشنهاد', approved:'تأیید تصمیم', verified:'تأیید اجرا', held:'معلق'};
  const phases = {before:'پیش از تغییر', after:'پس از تغییر', observation:'بازبینی'};
  const kinds = {page:'صفحه', category:'دسته', product:'محصول', option:'گزینهٔ سفارش', reference:'ارجاع'};
  const nodeStates = {live:'موجود یا اجراشده', planned:'پیشنهادی', reserve:'رزرو بدون محصول', hold:'معلق'};
  const defaultStages = [
    ['برداشت و مدارک اولیه', 'از سایت فعلی، URLها، کاتالوگ و وضعیت ایندکس یک برداشت ثبت کنید.'],
    ['هدف جست‌وجو و ساختار', 'برای هر هدف، صفحهٔ مقصد و رابطهٔ دسته با محصول را مشخص کنید.'],
    ['پایلوت و کنترل وابستگی', 'فرم، داده، آدرس و اتصال‌های یک نمونه را پیش از انتشار گسترده بیازمایید.'],
    ['انتشار و مهاجرت', 'نقشهٔ نهایی، مسیرهای هدایت و لینک‌های داخلی را با خروجی عمومی تطبیق دهید.'],
    ['کنترل و تحویل', 'XML، کنونیکال، خروجی موبایل و کارهای باز را در پرونده ثبت کنید.'],
  ];

  const uid = () => globalThis.crypto?.randomUUID?.() || `id-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const today = () => new Intl.DateTimeFormat('sv-SE', {timeZone:'Asia/Tehran'}).format(new Date());
  const normalize = value => String(value ?? '').toLowerCase().replace(/\u064A/g,'ی').replace(/\u0643/g,'ک').replace(/[‌\s]+/g,' ').trim();

  function safeLink(raw, allowPath = false) {
    if (!raw) return '';
    if (allowPath && /^\/(?!\/)[^\\?#\s]*$/.test(raw)) return raw;
    try {
      const url = new URL(raw);
      if (['https:', 'http:'].includes(url.protocol) && !url.username && !url.password) return url.href;
    } catch {}
    return '';
  }

  function cleanProject(data) {
    const invalid = message => { throw new Error(message); };
    const string = (value, {required = false, label = 'متن'} = {}) => {
      if (value == null && !required) return '';
      if (typeof value !== 'string' || (required && !value.trim())) invalid(`${label} معتبر نیست.`);
      return value.trim();
    };
    const id = value => {
      if (typeof value !== 'string' || !/^[a-zA-Z0-9_-]+$/.test(value)) invalid('شناسهٔ یک مورد معتبر نیست.');
      return value;
    };
    const choice = (choices, value) => {
      if (!Object.hasOwn(choices,value)) invalid('یکی از وضعیت‌های پرونده معتبر نیست.');
      return value;
    };
    const list = (value, visit) => {
      if (!Array.isArray(value)) invalid('یکی از فهرست‌های پرونده معتبر نیست.');
      return value.map(visit);
    };
    const date = value => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(value))
          || new Date(value).toISOString().slice(0,10) !== value) invalid('تاریخ باید میلادی و در قالب سال-ماه-روز باشد.');
      return value;
    };
    const link = (value, path = false) => {
      const candidate = string(value);
      if (!candidate) return '';
      const checked = safeLink(candidate,path);
      if (!checked) invalid('نشانی باید با http یا https شروع شود. در نقشه، مسیر داخلی هم پذیرفته می‌شود.');
      return checked;
    };
    if (!data || data.version !== 1) invalid('نسخهٔ فایل پرونده پشتیبانی نمی‌شود.');
    const title = value => string(value, {required:true,label:'عنوان'});
    const stages = list(data.stages, stage => ({
      id:id(stage.id), title:title(stage.title), description:string(stage.description),
      state:choice(stageStates,stage.state),
    }));
    const stageIds = new Set(stages.map(stage => stage.id));
    const stageRef = value => {
      if (!stageIds.has(value)) invalid('مرحلهٔ یکی از موارد در پرونده پیدا نشد.');
      return value;
    };
    if (stageIds.size !== stages.length) invalid('شناسهٔ مرحله تکراری است.');
    const decisions = list(data.decisions, item => ({
      id:id(item.id), stage:stageRef(item.stage), title:title(item.title), date:date(item.date),
      summary:string(item.summary, {required:true,label:'تصمیم'}),
      result:string(item.result), state:choice(decisionStates,item.state),
      supersedes:item.supersedes ? id(item.supersedes) : '',
    }));
    const prior = new Map();
    for (const decision of decisions) {
      if (prior.has(decision.id)) invalid('شناسهٔ تصمیم تکراری است.');
      if (decision.supersedes && prior.get(decision.supersedes)?.stage !== decision.stage) {
        invalid('تصمیم پیشین باید پیش از نسخهٔ جدید و در همان مرحله باشد.');
      }
      prior.set(decision.id, decision);
    }
    const evidence = list(data.evidence, item => ({
      id:id(item.id), stage:stageRef(item.stage), title:title(item.title), date:date(item.date),
      phase:choice(phases,item.phase), summary:string(item.summary), url:link(item.url),
    }));
    if (new Set(evidence.map(item => item.id)).size !== evidence.length) invalid('شناسهٔ مدرک تکراری است.');
    const seen = new Set();
    function cleanNode(node) {
      const key = id(node.id);
      if (seen.has(key)) invalid('شناسهٔ یک گره نقشه تکراری است.');
      seen.add(key);
      return {id:key, title:title(node.title), kind:choice(kinds,node.kind), state:choice(nodeStates,node.state),
        stage:node.stage ? stageRef(node.stage) : '', url:link(node.url,true), children:list(node.children,cleanNode)};
    }
    return {version:1, id:id(data.id), name:title(data.name), origin:link(data.origin),
      description:string(data.description), stages, decisions, evidence, tree:list(data.tree,cleanNode)};
  }

  function createProject(name, origin, description) {
    return cleanProject({
      version:1, id:uid(), name, origin, description, decisions:[], evidence:[], tree:[],
      stages:defaultStages.map(([title, detail], index) => ({
        id:uid(), title, description:detail, state:index === 0 ? 'active' : 'planned',
      })),
    });
  }

  function findNode(nodes, id) {
    for (const node of nodes) {
      if (node.id === id) return node;
      const child = findNode(node.children,id);
      if (child) return child;
    }
  }

  const model = {stageStates,decisionStates,phases,kinds,nodeStates,uid,today,normalize,safeLink,cleanProject,createProject,findNode};
  if (typeof module !== 'undefined') module.exports = model;
  else root.Ledger = model;
})(globalThis);
