const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ ...devices['iPhone 13'] })).newPage();
  const errs=[]; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type()==='error') errs.push(m.text()); });
  await p.goto('file://' + require('path').resolve(__dirname, '../public/index.html'));
  // old-format saved data
  await p.evaluate(() => {
    const now = Date.now();
    const old = {
      theme: 'dark', activeViewId: 'view-priority-time', viewsOrderV2: true,
      groupByPrimary: 'tagGroup:priority', groupBySecondary: 'tagGroup:time', sortBy: 'manual', showCompleted: true, flatView: true,
      selectedTagIds: ['p-med'],
      tagGroups: [
        { id:'priority', name:'Priority', mandatory:false, tags:[{id:'p-high',name:'High',color:'#ef4444'},{id:'p-med',name:'Medium',color:'#f59e0b'},{id:'p-low',name:'Low',color:'#10b981'}]},
        { id:'time', name:'Time', mandatory:false, tags:[{id:'t-5m',name:'5m',color:'#38bdf8'},{id:'t-30m',name:'30m',color:'#818cf8'},{id:'t-2h',name:'2h+',color:'#c084fc'}]},
        { id:'context', name:'Context', mandatory:false, tags:[{id:'c-deep',name:'Deep Work',color:'#06b6d4'}]}
      ],
      tasks: [
        { id:'a', title:'High, due later', parentId:null, completed:false, dueDate:'2026-12-20', tagIds:['p-high','t-30m'], createdAt: now-5000 },
        { id:'b', title:'High, due soon', parentId:null, completed:false, dueDate:'2026-12-03', tagIds:['p-high','t-5m'], createdAt: now-4000 },
        { id:'c', title:'Medium task', parentId:null, completed:false, dueDate:'', tagIds:['p-med','t-5m','c-deep'], createdAt: now-3000 },
        { id:'d', title:'High, no date', parentId:null, completed:false, dueDate:'', tagIds:['p-high'], createdAt: now-2000 },
        { id:'e', title:'Low task', parentId:null, completed:false, dueDate:'', tagIds:['p-low','t-2h'], createdAt: now-1000 }
      ],
      views: [
        { id:'view-all', name:'All Tasks', builtin:true, groupByPrimary:'none', groupBySecondary:'none', sortBy:'manual', showCompleted:true, includeSubtasks:true, flatView:false, selectedTagIds:[] },
        { id:'view-priority-time', name:'Priority → Time', builtin:true, groupByPrimary:'tagGroup:priority', groupBySecondary:'tagGroup:time', sortBy:'manual', showCompleted:true, includeSubtasks:true, flatView:true, selectedTagIds:[] },
        { id:'view-recent', name:'Recent', builtin:true, groupByPrimary:'none', groupBySecondary:'none', sortBy:'recent', showCompleted:true, includeSubtasks:true, flatView:false, selectedTagIds:[] },
        { id:'view-priority', name:'By Priority', builtin:true, groupByPrimary:'tagGroup:priority', groupBySecondary:'none', sortBy:'manual', showCompleted:true, includeSubtasks:true, flatView:true, selectedTagIds:[] },
        { id:'v-mine', name:'My High', builtin:false, groupByPrimary:'tagGroup:priority', groupBySecondary:'none', sortBy:'manual', showCompleted:true, includeSubtasks:true, flatView:true, selectedTagIds:['p-high'] }
      ]
    };
    localStorage.setItem('treeflow_state_v1', JSON.stringify(old));
  });
  await p.reload(); await p.waitForTimeout(300);
  const st = await p.evaluate(() => JSON.parse(localStorage.getItem('treeflow_state_v1')));
  console.log('tag groups:', st.tagGroups.map(g => g.name).join(', '));
  console.log('priority order:', st.tasks.filter(t => typeof t.prioRank === 'number').sort((a,b)=>a.prioRank-b.prioRank).map(t => t.title).join(' > '));
  console.log('tags left on c:', st.tasks.find(t=>t.id==='c').tagIds.join(','), '| filter tags:', JSON.stringify(st.selectedTagIds));
  console.log('views:', st.views.map(v => v.name + (v.id===st.activeViewId?'*':'') + '[' + v.groupByPrimary + ']').join(' | '));
  console.log('my view tag filter:', JSON.stringify(st.views.find(v=>v.id==='v-mine').selectedTagIds));
  console.log('heading:', await p.textContent('#active-view-heading'));
  console.log('lane rows:', await p.$$eval('#prio-lane .task-row', r => r.map(x => x.querySelector('.task-title-btn').textContent + ' [' + x.querySelector('.prio-badge').textContent + ']').join(' / ')));
  console.log('time groups:', await p.$$eval('#task-output > .group-section .group-header', h => h.map(x => x.textContent.replace(/\s+/g,' ').trim()).join(' | ')));
  console.log('badges in time groups:', await p.$$eval('#task-output > .group-section .task-row', r => r.map(x => { const b = x.querySelector('.prio-badge'); return x.querySelector('.task-title-btn').textContent + (b ? ' (' + b.textContent + ')' : ''); }).join(' / ')));
  await p.click('#btn-toggle-drawer');
  console.log('group-by options:', await p.$$eval('#group-by-primary option', o => o.map(x => x.textContent).join(', ')));
  console.log('errors:', errs.length ? errs : 'none');
  await b.close();
})();
