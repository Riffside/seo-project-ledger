(() => {
  'use strict';
  const M = window.Ledger;
  const seed = M.cleanProject(window.LEDGER_SAMPLE);
  const storageKey = 'riffside-seo-ledger-v1';
  const $ = id => document.getElementById(id);
  const number = new Intl.NumberFormat('fa-IR');
  const calendar = new Intl.DateTimeFormat('fa-IR',{dateStyle:'long',timeZone:'Asia/Tehran'});
  const prettyDate = iso => calendar.format(new Date(iso + 'T12:00:00Z'));
  const clone = value => JSON.parse(JSON.stringify(value));
  const views = ['evidence','decisions','map','prompts'];
  let state = readStorage();
  let stageId = '';
  let evidencePhase = '';
  let mapQuery = '';
  let mapStatus = '';
  let wide = false;
  let promptId = window.LEDGER_PROMPTS[0].id;
  let promptBranch = '';
  let submit = null;
  let noticeTimer;

  function readStorage() {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey));
      const projects = saved?.projects?.map(M.cleanProject);
      if (projects?.length && projects.some(project => project.id === saved.active)) {
        return {...saved, projects};
      }
    } catch {}
    return {active:seed.id, projects:[seed], theme:'light'};
  }

  function notice(message) {
    const box = $('notice');
    box.textContent = message;
    box.hidden = false;
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => {box.hidden = true;}, 6000);
  }

  function persist() {
    try {
      localStorage.setItem(storageKey,JSON.stringify(state));
      return true;
    } catch {
      notice('ذخیره در مرورگر در دسترس نبود. قبل از خروج، فایل پروژه را دریافت کنید.');
      return false;
    }
  }

  const current = () => state.projects.find(project => project.id === state.active);
  const activeStage = () => current().stages.find(stage => stage.id === stageId);
  const currentView = () => {
    const hash = location.hash.slice(1);
    return views.includes(hash) ? hash : 'evidence';
  };
  const node = (tag, text, props = {}) => {
    const element = document.createElement(tag);
    if (text) element.textContent = text;
    for (const [name,value] of Object.entries(props)) element.setAttribute(name,value);
    return element;
  };
  const btn = (label, action, attrs = {}) => {
    const element = node('button',label,{type:'button',...attrs});
    element.addEventListener('click',action);
    return element;
  };
  const badge = (label, key) => node('span',label,{class:`tag ${key}`});
  const empty = text => node('p',text,{class:'empty'});
  const scoped = items => stageId ? items.filter(item => item.stage === stageId) : items;
  const options = choices => Object.entries(choices);
  const stageOptions = () => current().stages.map(stage => [stage.id,stage.title]);
  const currentStageOption = () => stageId || current().stages[0]?.id || '';

  function setProject(project) {
    const valid = M.cleanProject(project);
    if (state.projects.some(item => item.id === valid.id)) {
      state.projects = state.projects.map(item => item.id === valid.id ? valid : item);
    } else state.projects.push(valid);
    state.active = valid.id;
    const saved = persist();
    render();
    if (saved) notice('پرونده ذخیره شد.');
  }

  function change(update) {
    const draft = clone(current());
    update(draft);
    setProject(draft);
  }

  function resetScope() {
    stageId = '';
    evidencePhase = '';
    mapQuery = '';
    mapStatus = '';
    promptBranch = '';
    wide = false;
  }

  function activateStage(id) {
    stageId = id;
    promptBranch = '';
    render();
    $('stage-list').querySelector('[aria-pressed=true]')?.focus({preventScroll:true});
  }

  function select(choices, selected, title) {
    const element = node('select','',title ? {'aria-label':title} : {});
    for (const [value,label] of choices) element.append(node('option',label,{value}));
    element.value = selected;
    return element;
  }

  const descriptor = (key, label, value = '', type = 'text', config = {}) => ({key,label,value,type,...config});
  function editor(title, specs, save) {
    $('editor-title').textContent = title;
    $('editor-error').hidden = true;
    const fields = specs.map(spec => {
      const field = node('div','',{class:'field'});
      const id = 'field-' + spec.key;
      const input = spec.choices ? select(spec.choices,spec.value) : node(spec.type === 'textarea' ? 'textarea' : 'input');
      input.id = id;
      field.append(node('label',spec.label,{for:id}),input);
      input.name = spec.key;
      if (!spec.choices) {
        if (input.tagName === 'INPUT') input.type = spec.type;
        input.value = spec.value;
        input.dir = spec.technical ? 'ltr' : 'auto';
        if (spec.technical) input.classList.add('technical');
      }
      if (spec.required) input.required = true;
      return field;
    });
    $('fields').replaceChildren(...fields);
    submit = save;
    $('editor').showModal();
  }

  function editProject(makeNew) {
    const project = makeNew ? {} : current();
    editor(makeNew ? 'شروع پروژهٔ جدید' : 'مشخصات پروژه', [
      descriptor('name','نام پروژه',project.name,'text',{required:true}),
      descriptor('origin','آدرس اصلی سایت',project.origin,'url',{technical:true}),
      descriptor('description','دامنهٔ کار',project.description,'textarea'),
    ], values => {
      if (makeNew) {
        const fresh = M.createProject(values.name,values.origin,values.description);
        resetScope();
        location.hash = 'evidence';
        setProject(fresh);
      } else change(draft => Object.assign(draft,values));
    });
  }

  function editStage(stage) {
    editor(stage ? 'ویرایش مرحله' : 'مرحلهٔ جدید', [
      descriptor('title','عنوان مرحله',stage?.title,'text',{required:true}),
      descriptor('description','دامنهٔ مرحله',stage?.description,'textarea'),
      descriptor('state','وضعیت',stage?.state || 'planned','select',{choices:options(M.stageStates)}),
    ], values => change(draft => {
      if (stage) Object.assign(draft.stages.find(item => item.id === stage.id),values);
      else draft.stages.push({id:M.uid(),...values});
    }));
  }

  function editEvidence(item) {
    editor(item ? 'ویرایش مدرک' : 'ثبت مدرک', [
      descriptor('stage','مرحله',item?.stage || currentStageOption(),'select',{choices:stageOptions()}),
      descriptor('title','عنوان مدرک',item?.title,'text',{required:true}),
      descriptor('date','تاریخ مشاهده',item?.date || M.today(),'date',{required:true,technical:true}),
      descriptor('phase','زمان مدرک نسبت به تغییر',item?.phase || evidencePhase || 'before','select',{choices:options(M.phases)}),
      descriptor('summary','مشاهده و دامنهٔ بررسی',item?.summary,'textarea'),
      descriptor('url','نشانی فایل یا صفحه',item?.url,'url',{technical:true}),
    ], values => change(draft => {
      if (item) Object.assign(draft.evidence.find(entry => entry.id === item.id),values);
      else draft.evidence.push({id:M.uid(),...values});
    }));
  }

  function addDecision(previous) {
    editor(previous ? 'ثبت نسخهٔ بعدی تصمیم' : 'ثبت تصمیم', [
      ...(previous ? [] : [descriptor('stage','مرحله',currentStageOption(),'select',{choices:stageOptions()})]),
      descriptor('title','عنوان تصمیم',previous?.title,'text',{required:true}),
      descriptor('date','تاریخ',M.today(),'date',{required:true,technical:true}),
      descriptor('state','وضعیت',previous?.state || 'proposed','select',{choices:options(M.decisionStates)}),
      descriptor('summary','تصمیم و دلیل',previous?.summary,'textarea',{required:true}),
      descriptor('result','نتیجهٔ مشاهده یا کار باز',previous?.result,'textarea'),
    ], values => change(draft => {
      draft.decisions.push({id:M.uid(),...values,stage:previous?.stage || values.stage,supersedes:previous?.id || ''});
    }));
  }

  function editNode(item, parent) {
    editor(item ? 'ویرایش گره' : parent ? 'افزودن فرزند به «' + parent.title + '»' : 'افزودن گره نقشه', [
      descriptor('title','عنوان گره',item?.title,'text',{required:true}),
      descriptor('kind','نوع گره',item?.kind || 'category','select',{choices:options(M.kinds)}),
      descriptor('state','وضعیت',item?.state || 'planned','select',{choices:options(M.nodeStates)}),
      descriptor('stage','مرحله',item?.stage || parent?.stage || stageId,'select',{choices:[['','بدون مرحله'],...stageOptions()]}),
      descriptor('url','نشانی عمومی یا مسیر داخلی',item?.url,'text',{technical:true}),
    ], values => change(draft => {
      if (item) Object.assign(M.findNode(draft.tree,item.id),values);
      else {
        const siblings = parent ? M.findNode(draft.tree,parent.id).children : draft.tree;
        siblings.push({id:M.uid(),...values,children:[]});
      }
    }));
  }

  function renderHeader(project) {
    const list = $('project-list');
    list.replaceChildren(...state.projects.map(item => node('option',item.name,{value:item.id})));
    list.value = project.id;
    $('project-title').textContent = project.name;
    $('project-description').textContent = project.description;
    $('project-description').hidden = !project.description;
    const done = project.stages.filter(stage => stage.state === 'done').length;
    const progress = node('progress','',{value:done,max:Math.max(project.stages.length,1),'aria-label':'مراحل تکمیل‌شده'});
    $('progress').replaceChildren(progress,node('span',`${number.format(done)} از ${number.format(project.stages.length)} مرحله تکمیل شده`));
  }

  function renderStages(project) {
    const stageButtons = [{id:'',title:'همهٔ مراحل'},...project.stages].map((stage,index) => {
      const button = btn('',() => activateStage(stage.id),{class:'stage','aria-pressed':String(stageId === stage.id)});
      const label = node('span',stage.title,{dir:'auto'});
      if (stage.state) label.append(node('small',M.stageStates[stage.state]));
      button.append(node('span',index ? number.format(index) : '',{class:'stage-number','aria-hidden':'true'}),label);
      const li = node('li');
      li.append(button);
      return li;
    });
    $('stage-list').replaceChildren(...stageButtons);
  }

  function heading(title, action) {
    const row = node('div','',{class:'heading-row'});
    row.append(node('h2',title,{id:'panel-title'}));
    const actions = node('div','',{class:'actions'});
    if (stageId) actions.append(btn('ویرایش مرحله',() => editStage(activeStage())));
    if (action) actions.append(action);
    row.append(actions);
    const panel = $('panel');
    panel.replaceChildren(row);
    if (activeStage()?.description) panel.append(node('p',activeStage().description,{class:'muted'}));
    return panel;
  }

  function entry(title, date, tag) {
    const article = node('article','',{class:'entry'});
    const top = node('div','',{class:'entry-top'});
    top.append(node('h3',title,{dir:'auto'}),tag,node('time',prettyDate(date),{datetime:date,class:'muted'}));
    article.append(top);
    return article;
  }

  function stageName(id) {
    return current().stages.find(stage => stage.id === id)?.title || '';
  }

  function renderEvidence(project) {
    const panel = heading('فهرست مدارک نخست',btn('ثبت مدرک',() => editEvidence()));
    const bar = node('div','',{class:'filter'});
    const filter = select([['','تمام مدارک'],...options(M.phases)],evidencePhase,'زمان مدرک');
    filter.onchange = () => {evidencePhase = filter.value;draw();};
    bar.append(filter);
    const rows = node('div');
    panel.append(bar,rows);
    function draw() {
      const records = scoped(project.evidence).filter(item => !evidencePhase || item.phase === evidencePhase);
      const order = {before:0,after:1,observation:2};
      records.sort((a,b) => order[a.phase] - order[b.phase] || a.date.localeCompare(b.date));
      rows.replaceChildren(...records.map(item => {
        const card = entry(item.title,item.date,badge(M.phases[item.phase],item.phase));
        if (!stageId) card.append(node('small',stageName(item.stage)));
        if (item.summary) card.append(node('p',item.summary,{dir:'auto'}));
        const tools = node('div','',{class:'toolbar'});
        if (item.url) tools.append(node('a','باز کردن مدرک',{href:item.url,target:'_blank',rel:'noopener noreferrer'}));
        tools.append(btn('ویرایش',() => editEvidence(item)));
        card.append(tools);
        return card;
      }));
      if (!records.length) rows.append(empty('برای این نما مدرکی ثبت نشده است.'));
    }
    draw();
  }

  function renderDecisions(project) {
    const panel = heading('دفتر ثبت تصمیمات',btn('ثبت تصمیم',() => addDecision()));
    const groups = project.stages.filter(stage => !stageId || stage.id === stageId);
    for (const stage of groups) {
      const decisions = project.decisions.filter(item => item.stage === stage.id);
      if (!decisions.length) continue;
      if (!stageId) panel.append(node('p',stage.title,{class:'muted'}));
      for (const item of decisions) {
        const card = entry(item.title,item.date,badge(M.decisionStates[item.state],item.state));
        card.id = 'decision-' + item.id;
        card.append(node('p',item.summary,{dir:'auto'}));
        if (item.result) card.append(node('p',item.result,{dir:'auto',class:'muted'}));
        const tools = node('div','',{class:'toolbar'});
        if (item.supersedes) {
          tools.append(btn('رفتن به نسخهٔ پیشین',() => {
            const prior = $('decision-' + item.supersedes);
            prior.tabIndex = -1;
            prior.focus();
            prior.scrollIntoView({block:'center'});
          }));
        }
        tools.append(btn('ثبت نسخهٔ بعدی',() => addDecision(item)),btn('مدارک این مرحله',() => {
          stageId = item.stage;
          evidencePhase = '';
          location.hash = 'evidence';
        }));
        card.append(tools);
        panel.append(card);
      }
    }
    if (!scoped(project.decisions).length) panel.append(empty('تصمیم‌های مؤثر بر ساختار یا اجرای این مرحله را ثبت کنید.'));
  }

  function renderMap(project) {
    const panel = heading('نقشهٔ زنده',btn('افزودن گره',() => editNode()));
    const bar = node('div','',{class:'filter'});
    const query = node('input','',{type:'search',placeholder:'جست‌وجوی عنوان یا مسیر','aria-label':'جست‌وجوی عنوان یا مسیر',dir:'auto'});
    query.value = mapQuery;
    const status = select([['','همهٔ وضعیت‌ها'],...options(M.nodeStates)],mapStatus,'وضعیت گره');
    const tree = node('div','',{class:'tree',role:'region','aria-label':'شاخه‌های نقشه',tabindex:'0'});
    const count = node('p','',{class:'muted','aria-live':'polite'});
    bar.append(query,status,btn('باز کردن همه',() => {wide = true;draw(true);}),btn('بستن همه',() => {wide = false;draw();}));
    panel.append(bar,count,tree);
    query.oninput = () => {mapQuery = query.value;draw();};
    status.onchange = () => {mapStatus = status.value;draw();};

    function draw(opened = false) {
      let matched = 0;
      const term = M.normalize(mapQuery);
      const filtered = Boolean(term || mapStatus || stageId);
      function prune(item) {
        const children = item.children.map(prune).filter(Boolean);
        const own = (!stageId || item.stage === stageId) && (!mapStatus || item.state === mapStatus)
          && (!term || M.normalize(item.title + ' ' + item.url).includes(term));
        if (own) ++matched;
        return own || children.length ? {item,children} : null;
      }
      const rows = project.tree.map(prune).filter(Boolean);
      const expand = opened || wide || (filtered && matched <= 150);
      tree.classList.toggle('wide',wide && rows.length > 1);
      tree.replaceChildren(...rows.map(row => renderNode(row,expand)));
      count.textContent = matched ? number.format(matched) + ' گره در این نما' + (wide && rows.length > 1 ? '، با پیمایش افقی' : '') : '';
      if (!rows.length) tree.append(empty('گره‌ای در این نما نیست. فیلترها را بردارید یا گره تازه‌ای اضافه کنید.'));
    }

    function renderNode(row, expand) {
      const {item,children} = row;
      const container = node(children.length ? 'details' : 'div','',{class:'node'});
      container.append(node(children.length ? 'summary' : 'strong',item.title,{dir:'auto'}));
      const meta = node('div','',{class:'node-meta'});
      meta.append(badge(M.nodeStates[item.state],item.state),node('small',M.kinds[item.kind]));
      if (item.url) {
        const address = node('bdi',item.url,{class:'url'});
        const target = M.safeLink(item.url) || (project.origin && M.safeLink(new URL(item.url,project.origin).href));
        if (target) {
          const link = node('a','',{href:target,target:'_blank',rel:'noopener noreferrer'});
          link.append(address);
          meta.append(link);
        } else meta.append(address);
      }
      meta.append(btn('ویرایش',() => editNode(item)),btn('افزودن فرزند',() => editNode(null,item)));
      container.append(meta);
      if (children.length) {
        let built = false;
        const build = () => {
          if (built) return;
          container.append(...children.map(child => renderNode(child,expand)));
          built = true;
        };
        container.ontoggle = () => {if (container.open) build();};
        if (expand) {container.open = true;build();}
      }
      return container;
    }
    draw();
  }

  function renderPrompts(project) {
    const panel = heading('پرامپت‌های آماده');
    const toolbar = node('div','',{class:'filter'});
    const templates = select(window.LEDGER_PROMPTS.map(item => [item.id,item.title]),promptId,'پرامپت آماده');
    const branches = select([['','همهٔ شاخه‌ها'],...project.tree.map(item => [item.id,item.title])],promptBranch,'شاخهٔ مرتبط');
    const output = node('textarea','',{class:'prompt-body','aria-label':'متن پرامپت',dir:'auto'});
    const copy = btn('کپی پرامپت',async () => {
      try {
        await navigator.clipboard.writeText(output.value);
        notice('پرامپت کپی شد.');
      } catch {
        output.focus();
        output.select();
        notice('متن انتخاب شد. برای کپی از صفحه‌کلید استفاده کنید.');
      }
    },{class:'primary'});
    function fill() {
      const template = window.LEDGER_PROMPTS.find(item => item.id === templates.value);
      const branch = project.tree.find(item => item.id === branches.value);
      const context = [
        'پروژهٔ ' + project.name,
        project.origin && 'سایت ' + project.origin,
        activeStage() && 'مرحلهٔ ' + activeStage().title,
        branch && 'شاخهٔ ' + branch.title,
      ].filter(Boolean);
      output.value = context.join('\n') + '\n\n' + template.body;
    }
    templates.onchange = () => {promptId = templates.value;fill();};
    branches.onchange = () => {promptBranch = branches.value;fill();};
    toolbar.append(templates,branches);
    panel.append(toolbar,output,copy);
    fill();
  }

  const renderView = {evidence:renderEvidence,decisions:renderDecisions,map:renderMap,prompts:renderPrompts};
  function render() {
    const project = current();
    if (!project.stages.some(item => item.id === stageId)) stageId = '';
    const view = currentView();
    document.documentElement.dataset.theme = state.theme === 'dark' ? 'dark' : 'light';
    const dark = state.theme === 'dark';
    $('theme').setAttribute('aria-pressed',String(dark));
    $('theme').textContent = dark ? 'حالت روشن' : 'حالت تیره';
    for (const link of $('views').querySelectorAll('a')) {
      if (link.dataset.view === view) link.setAttribute('aria-current','page');
      else link.removeAttribute('aria-current');
    }
    renderHeader(project);
    renderStages(project);
    renderView[view](project);
  }

  $('theme').onclick = () => {
    state.theme = state.theme === 'dark' ? 'light' : 'dark';
    persist();
    render();
  };
  $('new').onclick = () => editProject(true);
  $('edit-project').onclick = () => editProject(false);
  $('add-stage').onclick = () => editStage();
  $('project-list').onchange = () => {
    state.active = $('project-list').value;
    resetScope();
    persist();
    render();
  };
  $('import').onclick = () => $('project-file').click();
  $('project-file').onchange = async () => {
    const [file] = $('project-file').files;
    if (!file) return;
    try {
      const contents = M.cleanProject(JSON.parse(await file.text()));
      if (state.projects.some(item => item.id === contents.id)) contents.id = M.uid();
      resetScope();
      setProject(contents);
      location.hash = 'evidence';
    } catch (error) {
      notice(error instanceof SyntaxError ? 'فایل واردشده JSON معتبر نیست.' : error.message);
    } finally {
      $('project-file').value = '';
    }
  };
  $('export').onclick = () => {
    const project = current();
    const file = new Blob([JSON.stringify(project,null,2) + '\n'],{type:'application/json'});
    const href = URL.createObjectURL(file);
    const link = node('a','',{download:project.id + '.json',href});
    link.click();
    setTimeout(() => URL.revokeObjectURL(href),1000);
  };
  $('cancel').onclick = () => $('editor').close();
  $('edit-form').onsubmit = event => {
    event.preventDefault();
    try {
      submit(Object.fromEntries(new FormData(event.currentTarget)));
      $('editor').close();
    } catch (error) {
      $('editor-error').textContent = error.message;
      $('editor-error').hidden = false;
    }
  };
  window.addEventListener('hashchange',render);
  render();
})();
