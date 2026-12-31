// The Chat look, without a team: switching, the list of chats, messages, new tasks, a message that becomes a task, the ⋯ menu, computer.
const { chromium, devices } = require('playwright');
const path = require('path');
const URL = 'file://' + path.resolve(__dirname, '../public/index.html');
let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const wait = (ms) => new Promise(r => setTimeout(r, ms));
const shot = (p, n) => p.screenshot({ path: path.resolve(__dirname, '../screenshots/' + n + '.png') });
const H = 3600000, now = Date.now();
const T = (id, title, parentId, h, more = {}) => ({ id, title, description: '', dueDate: '', startDate: '', estimateMin: null, parentId, completed: false, tagIds: [], createdAt: now - h * H, updatedAt: now - h * H, ...more });
const tasks = () => [T('pay', 'Payments app', null, 30, { description: 'Everything about paying: OTP, refunds and invoices.' }), T('otp', 'Fix OTP on Android', 'pay', 2, { estimateMin: 60 }), T('sms', 'Check the SMS permission', 'otp', 1.9), T('login', 'Login screen', 'pay', 28, { completed: true, completedAt: now - 1 * H }),
  T('web', 'Website', null, 50), T('ban', 'Banner', 'web', 49), T('ca', 'Call the CA', null, 60), T('old', 'Old thing', null, 90, { completed: true, completedAt: now - 80 * H })];
const hold = async (p, sel) => { const b = await p.locator(sel).first().boundingBox(); const x = b.x + b.width / 2, y = b.y + 10; await p.mouse.move(x, y); await p.mouse.down(); await wait(600); await p.mouse.up(); await wait(150); };
const state = (p, src) => p.evaluate((s) => new Function('st', 'return ' + s)(window.TreeFlowApp.getState()), src);
const pick = async (p, id) => { await p.click('#' + id); await wait(120); };
(async () => {
  const browser = await chromium.launch();
  for (const phone of [true, false]) {
    const ctx = await browser.newContext(phone ? { ...devices['iPhone 13'] } : { viewport: { width: 1280, height: 800 } });
    const p = await ctx.newPage(), errs = [];
    p.on('pageerror', e => errs.push(e.message));
    await p.goto(URL);
    await p.evaluate((l) => { const st = window.TreeFlowApp.getState(); st.tasks = l; st.activeViewId = 'view-all'; window.TreeFlowApp.render(); }, tasks());
    const W = phone ? 'phone' : 'computer';
    ok(await p.locator('#task-output .task-row').count() > 0 && !(await p.locator('.ch-it').count()), W + ': starts in Classic');
    await p.click('#btn-more');
    await p.click('#btn-look');
    await pick(p, 'look-chat');
    ok(await p.locator('#pick-backdrop.open').count() === 0, 'no "for whom" question without a team');
    const names = await p.locator('.ch-it b').allInnerTexts();
    ok(names.join() === 'Payments app,Website,Call the CA', 'chats, latest first: ' + names);
    ok(/You finished Login screen/.test(await p.locator('.ch-it').first().innerText()) && /1 of 2/.test(await p.locator('.ch-it').first().innerText()), 'last line and progress');
    ok((await p.innerText('#mode-plan')) === 'Chats' && (await p.innerText('#mode-execute')) === 'My tasks' && !(await p.isVisible('#mode-recent')) && !(await p.isVisible('#btn-toggle-drawer')), 'Chats · My tasks, no Activity and filter');
    await shot(p, 't180-home-' + W);
    if (!phone) ok(await p.locator('#chat-page .chat-none').isVisible(), 'pick a chat on the left');
    await p.click('.ch-fold');
    ok(await p.locator('.ch-it.done').count() === 1, 'finished ones under "done"');
    await p.click('.ch-it >> nth=0');
    await wait(200);
    ok(/1 of 2 done/.test(await p.innerText('.chat-sub')) && await p.locator('.chat-list .cb').count() === 2, 'inside: count and its tasks');
    ok(await p.locator('.cb.done').count() === 1 && /Login screen/.test(await p.innerText('.cb.done')) && /You finished Login screen/.test(await p.innerText('.chat-list')), 'finished task stays in place, faded, with a line');
    ok(/Everything about paying/.test(await p.innerText('.chat-pin')), 'description on top');
    // messages
    await p.fill('.chat-type textarea', 'OTP is failing\nsee https://example.com/otp');
    await p.click('[data-do=send]');
    await p.fill('.chat-type textarea', 'Good, test it once');
    await p.click('[data-do=send]');
    await wait(150);
    ok(await p.locator('.chat-msg.me').count() === 2 && await p.locator('.chat-msg .link-card').count() === 1, 'two messages, the link has a card');
    ok(await p.evaluate(() => { const l = document.querySelector('.chat-list'); return l.scrollHeight - l.scrollTop - l.clientHeight < 3; }), 'scrolled to the newest');
    await shot(p, 't180-chat-' + W);
    // a new task
    await p.click('[data-do=kind]');
    ok(await p.locator('.chat-boxes button').count() === 3, 'the boxes open');
    await p.fill('.chat-type textarea', 'Refund screen');
    await p.click('[data-box=due]'); await p.click('.dp-day.today'); await wait(100);
    await p.click('[data-box=est]'); await p.click('#pick-backdrop [data-min="60"]'); await wait(100);
    await p.click('[data-box=status]'); await p.click('#pick-backdrop .pick-item >> nth=1'); await wait(100);
    await shot(p, 't180-newtask-' + W);
    await p.click('[data-do=send]'); await wait(150);
    const rf = await state(p, "st.tasks.find(t => t.title === 'Refund screen')");
    ok(rf && rf.parentId === 'pay' && rf.dueDate && rf.estimateMin === 60 && rf.status === 'planning', 'task with due, time and status');
    ok(!(await p.locator('.chat-boxes').isVisible()) && (await p.inputValue('.chat-type textarea')) === '', 'back to a message');
    // a message becomes a task
    if (phone) await hold(p, '.chat-msg'); else await p.click('.chat-msg .chat-words', { button: 'right', position: { x: 5, y: 5 } });
    ok(await p.locator('#msg-task').isVisible(), 'hold: the menu');
    await shot(p, 't180-hold-' + W);
    await pick(p, 'msg-task');
    const mt = await state(p, "st.tasks.find(t => t.fromMsg)");
    ok(mt && mt.title === 'OTP is failing' && /example/.test(mt.description) && await p.locator('.chat-msg').count() === 1, 'now a task; the message is gone from its place');
    ok(await p.evaluate(() => { const a = [...document.querySelectorAll('.chat-list > *')].map(x => x.innerText); return a.findIndex(x => /OTP is failing/.test(x)) < a.findIndex(x => /Good, test it once/.test(x)); }), 'in the same place');
    ok(/From your message/.test(await p.innerText('.chat-list')), 'where it came from');
    await shot(p, 't180-made-' + W);
    // delete a message
    await wait(400); // (the list has stopped moving)
    await p.locator('.chat-msg .chat-b').click({ button: 'right', position: { x: 6, y: 6 } }); await wait(300);
    await pick(p, 'msg-delete'); await pick(p, 'msg-delete-yes');
    ok(await p.locator('.chat-msg').count() === 0 && (await state(p, "st.tasks.find(t => t.id === 'pay').msgs.length")) === 1, 'message deleted');
    // tabs
    await p.click('[data-tab=tasks]');
    ok(await p.locator('.chat-list .cb').count() === 3 && await p.locator('.cb.done').count() === 0, 'Tasks: only the open ones');
    await p.click('[data-do=fold]');
    ok(await p.locator('.cb.done').count() === 1, 'and the done ones on tap');
    await shot(p, 't180-tasks-' + W);
    await p.click('[data-tab=files]');
    ok(await p.locator('.chat-list .link-card').count() === 1, 'Files: the link');
    await p.click('[data-tab=all]');
    // chat in a chat
    await p.locator('.cb', { hasText: 'Fix OTP' }).locator('.cb-title').click();
    await wait(200);
    ok((await p.innerText('.chat-name')) === 'Fix OTP on Android' && /Payments app ›/.test(await p.innerText('.chat-sub')) && await p.locator('.chat-head .cb-chip').count() === 3, 'a chat in a chat: path and chips');
    await shot(p, 't180-inside-' + W);
    await p.click('.chat-head [data-quick=due]'); await p.click('.dp-day.today'); await wait(100);
    ok(/Today/.test(await p.innerText('.chat-head .cb-chips')), 'due date from the chip');
    await p.click('.chat-list .cb .task-checkbox'); await p.click('#pick-backdrop .pick-item >> text=Closed'); await wait(150);
    ok(await p.locator('.cb.done').count() === 1, 'ticked off: faded');
    await p.click('[data-do=more]');
    await shot(p, 't180-menu-' + W);
    await pick(p, 'chat-o-goal');
    ok(await state(p, "st.tasks.find(t => t.id === 'otp').isGoal === true"), '⋯: goal');
    await p.click('[data-do=more]'); await pick(p, 'chat-o-move'); await wait(200);
    ok(await p.locator('#task-sheet.open').count() === 1 && await p.locator('#loc-dd-list').isVisible(), '⋯: move opens the place list');
    await p.keyboard.press('Escape'); await wait(200);
    if (await p.locator('#task-sheet.open').count()) { await p.keyboard.press('Escape'); await wait(300); }
    await p.click('[data-do=up]'); await wait(150);
    ok((await p.innerText('.chat-name')) === 'Payments app', 'path: up');
    // typed text stays with its chat
    await p.fill('.chat-type textarea', 'half a thought');
    if (phone) { await p.click('[data-do=back]'); await wait(150); } else await p.click('.ch-it >> nth=1');
    if (phone) { ok(!(await p.isVisible('#chat-page')) && await p.isVisible('.ch-list'), 'back: the list of chats'); await p.click('.ch-it >> nth=1'); }
    await wait(150);
    ok((await p.inputValue('.chat-type textarea')) === '', 'another chat starts empty');
    if (phone) await p.click('[data-do=back]');
    await p.click('.ch-it >> nth=0'); await wait(150);
    ok((await p.inputValue('.chat-type textarea')) === 'half a thought', 'and the typed words are still there');
    if (!phone) ok(await p.locator('.ch-it.sel').count() === 1 && await p.isVisible('#chat-page') && await p.isVisible('.ch-list'), 'list left, chat right');
    // My tasks as it is today, search too
    if (phone) await p.click('[data-do=back]');
    await p.click('#mode-execute'); await wait(200);
    if (!phone && await p.isVisible('#chat-page')) { await p.click('#mode-execute'); await wait(200); }
    ok(!(await p.isVisible('#chat-page')) && await p.locator('#task-output .task-row').count() > 0, 'My tasks: the usual list');
    await p.click('#mode-plan'); await wait(150);
    await p.click('#btn-search-toggle'); await p.fill('#search-input', 'banner'); await wait(200);
    ok(await p.locator('#task-output .task-row').count() > 0, 'search: the usual results');
    await p.click('#search-clear'); await wait(100);
    // + Task
    await p.click('#fab-add-task'); await p.fill('#task-title-input', 'Brand new'); await p.click('#btn-save-task'); await wait(300);
    ok(await p.locator('.ch-list').isVisible() && /Brand new|Added|added/.test(await p.innerText('.ch-it >> nth=0')) && !(await p.locator('body.task-box').count()), '+ Task: on top of the list');
    // light, then back to Classic; it stays after a reload
    await p.click('#btn-more'); await p.click('#btn-theme-toggle'); await p.click('.ch-it >> nth=1'); await wait(200);
    await shot(p, 't180-light-' + W);
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'nothing sticks out');
    await p.reload(); await wait(300);
    ok(await p.isVisible('#chat-page') && await p.evaluate(() => window.TreeFlowApp.lookNow()) === 'chat', 'still Chat after a reload');
    if (phone) await p.click('[data-do=back]');
    await wait(100);
    await p.click('#btn-more'); await p.click('#btn-look'); await pick(p, 'look-classic');
    ok(!(await p.isVisible('#chat-page')) && !(await p.locator('.ch-it').count()) && (await p.innerText('#mode-plan')) === 'Plan' && await p.isVisible('#mode-recent') && await p.locator('#task-output .task-row, .focused-root-card').count() > 0, 'Classic is back as it was');
    ok(!errs.length, 'no page errors ' + JSON.stringify(errs));
    await ctx.close();
  }
  console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
  await browser.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('Error: ' + e.stack); process.exit(1); });
