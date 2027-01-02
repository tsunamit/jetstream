const fs = require('node:fs');
const path = require('node:path');
const DiffModel = require('./diff-model.js');

const samples = [
  {id:'pull-41', threadId:'t1', number:41, title:'Ship fonts with the app and rename the crew list', branch:'local-fonts', hours:2, sample:'local-fonts', machine:'live', local:{commits:2, files:3}},
  {id:'pull-39', threadId:'t1', number:39, title:'Play a sound for notifications', branch:'notification-sound', hours:9, sample:'notification-sound', draft:true, machine:'asleep'},
  {id:'pull-38', threadId:'t2', number:38, title:'Edit every setting and key in one settings file', branch:'settings-file', hours:20, sample:'settings-file', machine:'unreachable'},
  {id:'pull-36', threadId:'t3', number:36, title:'View and edit Markdown attachments', branch:'markdown-attachments', hours:26, sample:'markdown-attachments'},
  {id:'pull-35', threadId:'c1', number:35, title:'Highlight code syntax', branch:'code-colors', hours:31, sample:'code-colors'},
  {id:'pull-12', threadId:'c2', number:12, title:'Fix scrolling past images and tall diagrams', branch:'scrolling', hours:1, sample:'scrolling'},
  {id:'pull-11', threadId:'t6', number:11, title:'Turn the activity list into a task board', branch:'task-board', hours:5, sample:'task-board'},
  {id:'pull-10', threadId:'t6', number:10, title:'Add a chime for nightly signals', branch:'nightly-chime', hours:50, sample:'notification-sound', draft:true}
];
const diffs = new Map();
function files(sample) {
  if (!diffs.has(sample)) diffs.set(sample, DiffModel.parse(fs.readFileSync(path.join(__dirname, 'samples', sample + '.diff'), 'utf8')));
  return diffs.get(sample);
}
function list(threads) {
  return samples.filter(item => threads.some(thread => thread.id === item.threadId)).map(({hours, sample, machine, ...item}) => {
    const seen = Date.now() - (machine === 'live' ? 0 : hours * 3600000), changed = files(sample), thread = threads.find(entry => entry.id === item.threadId), sum = key => changed.reduce((total, file) => total + file[key], 0);
    return {...item, ...(machine ? {machine:{state:machine, seenAt:new Date(seen).toISOString()}} : {}), repo:'sample/jetstream', base:'main', draft:item.draft === true, updatedAt:new Date(Date.now() - hours * 3600000).toISOString(),
      fileCount:changed.length, additions:sum('additions'), deletions:sum('deletions'), threadCode:thread.code, threadTitle:thread.title};
  }).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}
function diff(id) {
  const item = samples.find(entry => entry.id === id);
  if (!item) throw Error('Sample pull request unavailable.');
  const changed = files(item.sample), loose = changed.length - (item.local?.files ?? 0);
  return {id, files:item.local ? changed.map((file, index) => index >= loose ? {...file, local:file.status === 'added' ? 'untracked' : 'uncommitted'} : index < 2 ? {...file, local:'unpushed'} : file) : changed};
}
module.exports = {list, diff};
