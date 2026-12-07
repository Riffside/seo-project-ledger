const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const {readFileSync} = require('node:fs');
const path = require('node:path');
const {createProject, cleanProject, safeLink, findNode} = require('./model.js');

test('new projects keep independent stages and round-trip data', () => {
  const project = createProject('فروشگاه اول','https://example.test/','محدودهٔ پروژه');
  const another = createProject('فروشگاه دوم','','');
  assert.notEqual(project.id,another.id);
  assert.notEqual(project.stages[0].id,another.stages[0].id);
  assert.equal(project.stages[0].state,'active');
  assert.deepEqual(cleanProject(JSON.parse(JSON.stringify(project))),project);
});

test('decision revisions keep history and reject missing stage or predecessor', () => {
  const project = createProject('نمونه','','');
  const stage = project.stages[0].id;
  const old = {id:'old',stage,title:'مهاجرت URL',summary:'تصمیم ابتدا',state:'approved',date:'2026-12-07'};
  const next = {...old,id:'next',summary:'اصلاح',supersedes:'old',state:'verified'};
  project.decisions.push(old,next);
  assert.equal(cleanProject(project).decisions[1].supersedes,'old');
  assert.throws(() => cleanProject({...project,decisions:[next]}),/تصمیم پیشین/);
  assert.throws(() => cleanProject({...project,decisions:[{...old,stage:'missing'}]}),/مرحله/);
});

test('unsafe links and duplicated tree IDs are rejected', () => {
  assert.equal(safeLink('javascript:alert(1)'), '');
  assert.equal(safeLink('//external.test/',true), '');
  assert.equal(safeLink('/\\external.test/',true), '');
  assert.equal(safeLink('/category/gift-cards/',true), '/category/gift-cards/');
  assert.equal(safeLink('https://user:pw@example.test/'), '');
  const project = createProject('نمونه','','');
  const child = {id:'child',title:'محصول',stage:'',kind:'product',state:'planned',children:[]};
  project.tree.push({id:'parent',title:'دسته',kind:'category',state:'live',children:[child]});
  assert.equal(findNode(cleanProject(project).tree,'child').title,'محصول');
  project.tree.push(child);
  assert.throws(() => cleanProject(project),/تکراری/);
});

test('published sample is valid, scrubbed, and includes the staged case and full tree', () => {
  const context = {window:{}};
  const script = readFileSync(path.join(__dirname,'sample.js'),'utf8');
  vm.runInNewContext(script,context);
  const sample = cleanProject(context.window.LEDGER_SAMPLE);
  assert.equal(sample.origin,'');
  assert.equal(sample.stages.length,8);
  assert.equal(sample.tree.length,8);
  assert(sample.evidence.some(item => item.phase === 'before'));
  assert(sample.decisions.some(item => item.supersedes));
  const flatten = tree => tree.flatMap(item => [item,...flatten(item.children)]);
  assert.equal(flatten(sample.tree).length,5722);
  assert.equal(flatten(sample.tree).filter(item => item.state === 'reserve').length,25);
  // rtl-ignore-next: The escapes match Arabic character variants during the source redaction check.
  assert.doesNotMatch(script,/giminex|g4a4|جیمینکس|ج\u064Aم\u064An\u0643س|https?:|@|wp-admin|wp-json|wp-content|password|consumer_secret/i);
});
