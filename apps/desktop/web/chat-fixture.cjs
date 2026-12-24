'use strict';
const at = minute => new Date(Date.UTC(2026, 11, 8, 3, minute)).toISOString();
let sequence = 0;
const tool = (name, text, minute) => ({id:'tool-' + ++sequence, source:'tool', tool:name, text, createdAt:at(minute)});
const base = [
  {id:'ask-1', source:'user', text:'The retry banner flashes when I switch threads quickly. Can you find out why and fix it?', createdAt:at(0)},
  {id:'plan-1', source:'assistant', callId:'plan-1', text:'I’ll trace where the banner state is set, then reproduce the fast switch.', createdAt:at(0)},
  tool('bash', "rg -n 'retryBanner|setRetry' src/ --glob '!**/*.test.ts'", 1),
  tool('read', 'src/threads/thread-view.ts', 1),
  tool('read', 'src/threads/retry-banner.ts', 1),
  tool('bash', "git log --oneline -8 -- src/threads/retry-banner.ts && git show --stat HEAD~3 && rg -n 'AbortController' src/threads src/transport", 2),
  tool('bash', 'pnpm vitest run src/threads/retry-banner.test.ts', 3),
  {id:'finding-1', source:'assistant', callId:'finding-1', text:'Found it. The old thread’s failed request still updates the banner **after** you’ve switched away.\n\n1. Thread A fails and schedules its banner.\n2. You open thread B, and the timer isn’t cancelled.\n3. The banner shows for one frame on thread B.\n\nI’ll cancel the timer when the thread changes.', createdAt:at(4)},
  tool('edit', 'src/threads/retry-banner.ts', 5),
  tool('edit', 'src/threads/retry-banner.test.ts', 5),
  tool('bash', 'pnpm vitest run src/threads\n\n ✓ src/threads/retry-banner.test.ts (9 tests) 41ms\n ✓ src/threads/thread-view.test.ts (22 tests) 118ms\n\n Test Files  2 passed (2)\n      Tests  31 passed (31)', 6),
  {id:'done-1', source:'assistant', callId:'done-1', text:'## Fixed\n\nThe banner no longer appears on the wrong thread. The change is small:\n\n```ts\nexport function onThreadChange() {\n  clearTimeout(bannerTimer);\n  bannerTimer = undefined;\n}\n```\n\n| Check | Result |\n| --- | --- |\n| Unit tests | 31 passed |\n| Fast switching, 50 times | No flash |\n\n- The banner still shows when the **current** thread fails.\n- I didn’t change the retry delay.', createdAt:at(8)},
  {id:'ask-2', source:'user', text:'Nice. Does it still work if I go offline first?', createdAt:at(12)},
  tool('bash', 'pnpm playwright test offline-retry --headed=false', 13),
  {id:'done-2', source:'assistant', callId:'done-2', text:'Yes. Going offline shows the banner on the thread you’re viewing, and it clears once you reconnect.', createdAt:at(14)}
];
const long = Array.from({length:12}, (_, index) => [
  {id:'long-ask-' + index, source:'user', text:'Follow-up ' + (index + 1) + ': check the next screen for the same problem.', createdAt:at(20 + index)},
  ...Array.from({length:6}, (_, step) => tool(step % 2 ? 'read' : 'bash', step % 2 ? 'src/screens/screen-' + index + '.ts' : "rg -n 'setTimeout' src/screens/screen-" + index + '.ts', 20 + index)),
  {id:'long-answer-' + index, source:'assistant', callId:'long-answer-' + index, text:'Screen ' + (index + 1) + ' is fine. Its timer is cancelled when the view closes, so nothing can update it afterwards.\n\nI also checked that the cleanup runs when the view is replaced instead of closed.', createdAt:at(21 + index)}
]).flat();
async function install(page, items = base) {
  const state = {items:[...items]};
  await page.route('**/desk/messages', route => route.fulfill({json:{value:{items:state.items, cursor:null, beforeCursor:null}}}));
  await page.route('**/desk/threadReceipt', route => route.fulfill({json:{error:'Fixture is read-only.', code:'unsupported'}}));
  return state;
}
module.exports = {base, long, tool, install};
