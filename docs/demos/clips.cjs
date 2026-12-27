'use strict';
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

module.exports = {
  hero:{video:true, marks:['orb142', 'web86'], open:'orb139', async run(c) {
    const marks = ['Fix double webhook charges', 'Reconnect the webhook stream', 'Speed up the orders query'];
    c.say('Mark the threads you use most'); await wait(1500);
    await c.keys('Mark this thread', 'Space a', {lead:900}); await wait(1300);
    await c.keys('Your marked threads', 'Space h', {lead:700}); await c.picker(); await wait(2300);
    await c.quiet('Escape'); await wait(150);
    for (const [mark, id] of [[1, 'orb142'], [2, 'web86'], [3, 'orb139'], [1, 'orb142']]) {
      await c.keys('Jump to mark ' + mark, 'Space ' + mark, {marks, mark}); await c.at(id); await wait(1100);
    }
    await c.keys('Find any thread', 'Space p f', {lead:700}); await c.picker(); await wait(500);
    await c.type('rate', 130); await wait(900);
    await c.keys('Open it', 'Enter'); await c.at('orb141'); await wait(1100);
    await c.keys('Reply in Vim', 'i', {lead:600}); await wait(300);
    await c.type('Per key, please.', 60); await wait(300);
    await c.quiet('Escape', '0', 'w'); await wait(300);
    await c.keys('Change a word', 'c w', {lead:600}); await wait(250);
    await c.type('organization', 60); await wait(300);
    await c.quiet('Escape'); await wait(300);
    await c.chord('Send', 'Ctrl Enter', {lead:600}); await wait(1100);
    c.say('Watch the agent work'); await wait(3700); await c.sees('All 26 API tests pass.');
    await c.keys('Back to mark 1', 'Space 1', {lead:700, marks, mark:1}); await c.at('orb142'); await wait(1900);
  }},
  marks:{marks:['orb142', 'web86'], open:'orb141', async run(c) {
    const before = ['Fix double webhook charges', 'Reconnect the webhook stream', 'Add rate limits'];
    const after = [before[2], before[0], before[1]];
    c.say('Mark the threads you use most'); await wait(1300);
    await c.keys('Mark this thread', 'Space a', {lead:700}); await wait(1200);
    for (const [mark, id] of [[1, 'orb142'], [2, 'web86'], [3, 'orb141']]) {
      await c.keys('Jump to mark ' + mark, 'Space ' + mark, {marks:before, mark}); await c.at(id); await wait(1000);
    }
    await c.keys('See your marks', 'Space h', {lead:600}); await c.picker(); await wait(1400);
    await c.quiet('G'); await wait(500);
    await c.keys('Move it up', 'K', {lead:600}); await wait(500);
    await c.keys('Move it up', 'K'); await wait(1300);
    await c.quiet('Escape'); await wait(300);
    for (const [mark, id] of [[2, 'orb142'], [1, 'orb141']]) {
      await c.keys('Jump to mark ' + mark, 'Space ' + mark, {marks:after, mark}); await c.at(id); await wait(1200);
    }
    await wait(500);
  }},
  search:{async run(c) {
    c.say('Find any thread'); await wait(900);
    await c.keys('Find any thread', 'Space p f', {lead:600}); await c.picker(); await wait(500);
    await c.type('webhook', 100); await wait(900);
    await c.chord('Next result', 'Ctrl n'); await wait(700);
    await c.chord('Next result', 'Ctrl n'); await wait(800);
    await c.chord('Previous result', 'Ctrl p'); await wait(700);
    await c.keys('Open it', 'Enter'); await c.at('web86'); await wait(1600);
  }},
  vim:{place:'bottom:250px', async setup(c) {
    await c.quiet('i');
    await c.type('Before we merge:', 0);
    for (const line of ['- update the changelog', '- run the smoke tests', '- tell support']) { await c.quiet('Enter'); await c.type(line, 0); }
    await c.quiet('Escape', 'g', 'g', '0');
  }, async run(c) {
    c.say('Edit replies in Vim'); await wait(1100);
    await c.quiet('j'); await wait(300);
    await c.keys('Cut a line', 'd d'); await wait(700);
    await c.keys('Paste it below', 'p'); await wait(800);
    await c.quiet('k'); await wait(200);
    await c.keys('Add to the end', 'A'); await wait(200);
    await c.type(' today', 60); await wait(200);
    await c.quiet('Escape'); await wait(300);
    await c.quiet('j'); await c.keys('Repeat the edit', '.'); await wait(600);
    await c.quiet('j'); await c.keys('Repeat it again', '.'); await wait(700);
    await c.keys('Undo', 'u'); await wait(800);
    await c.quiet('0', 'w'); await wait(200);
    await c.keys('Change a word', 'c i w'); await wait(300);
    await c.type('email', 70); await wait(200);
    await c.quiet('Escape'); await c.sees('- email support'); await wait(1300);
  }},
  panes:{visit:['orb139'], open:'orb141', async run(c) {
    c.say('Move between windows'); await wait(1000);
    for (const [key, label] of [['h', 'Go to the sidebar'], ['l', 'Go to the chat'], ['j', 'Go to the reply'], ['k', 'Back to the chat']]) {
      await c.chord(label, 'Ctrl ' + key); await wait(750);
    }
    for (const [key, label, id] of [['o', 'Previous thread', 'orb139'], ['o', 'Previous thread', 'orb142'], ['i', 'Next thread', 'orb139'], ['i', 'Next thread', 'orb141']]) {
      await c.chord(label, 'Ctrl ' + key); await c.at(id); await wait(850);
    }
    await wait(500);
  }},
  create:{place:'bottom:160px', async run(c) {
    c.say('Start a new thread'); await wait(900);
    await c.keys('Start a new thread', 'Space t n'); await wait(700);
    await c.type('Alert me when webhook retries spike', 45); await wait(250);
    await c.quiet('Escape'); await wait(300);
    await c.keys('Pick a Captain', 'Space o c'); await wait(600);
    await c.type('pay', 100); await wait(500);
    await c.keys('Pick a Captain', 'Enter'); await wait(800);
    await c.keys('Create it and go back', ': w q', {gap:130}); await wait(400);
    await c.keys('Create it and go back', 'Enter'); await c.sees('Thread created'); await wait(2200);
  }},
  folds:{async setup(c) { await c.quiet('g', 'g'); }, async run(c) {
    c.say('Fold tool output'); await wait(1000);
    await c.quiet('j'); await wait(280); await c.quiet('j'); await wait(280); await c.quiet('j'); await c.sees('Ln 3,'); await wait(280);
    await c.keys('Open one group', 'z o'); await wait(1300);
    await c.keys('Close it', 'z c'); await wait(900);
    await c.keys('Open everything', 'z R'); await wait(1600);
    await c.keys('Close everything', 'z M'); await wait(1300);
  }},
  keys:{place:'top:96px', timeout:3000, async run(c) {
    c.say('Forget a key?'); await wait(1200);
    await c.keys('Press Space and pause', 'Space'); await wait(2000);
    await c.keys('See what comes next', 'Space t', {press:'t'}); await wait(1800);
    await c.keys('New Captain', 'Space t c', {press:'c', place:'bottom:190px'}); await c.sees('[new Captain]'); await wait(1700);
  }}
};
