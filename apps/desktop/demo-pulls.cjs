const fs = require('node:fs');
const path = require('node:path');
const DiffModel = require('./diff-model.js');
const {memoryHost} = require('./code-host-memory.cjs');

const host = 'sample', repositories = {p1:'sample/jetstream', p2:'sample/field-notes', p3:'sample/observatory'};
const samples = [
  {project:'p1', threadId:'t1', number:41, title:'Ship fonts with the app and rename the crew list', branch:'local-fonts', hours:2, sample:'local-fonts'},
  {project:'p1', threadId:'t1', number:39, title:'Play a sound for notifications', branch:'notification-sound', hours:9, sample:'notification-sound', draft:true},
  {project:'p1', threadId:'t2', number:38, title:'Edit every setting and key in one settings file', branch:'settings-file', hours:20, sample:'settings-file'},
  {project:'p1', threadId:'t3', number:36, title:'View and edit Markdown attachments', branch:'markdown-attachments', hours:26, sample:'markdown-attachments'},
  {project:'p1', threadId:'c1', number:35, title:'Highlight code syntax', branch:'code-colors', hours:31, sample:'code-colors'},
  {project:'p1', number:33, title:'Opened by hand, with no linked thread', branch:'by-hand', hours:70, sample:'scrolling'},
  {project:'p3', threadId:'c2', number:12, title:'Fix scrolling past images and tall diagrams', branch:'scrolling', hours:1, sample:'scrolling'},
  {project:'p3', threadId:'t6', number:11, title:'Turn the activity list into a task board', branch:'task-board', hours:5, sample:'task-board'},
  {project:'p3', threadId:'t6', number:10, title:'Add a chime for nightly signals', branch:'nightly-chime', hours:50, sample:'notification-sound', draft:true}
];
const diffs = new Map();
function files(sample) {
  if (!diffs.has(sample)) diffs.set(sample, DiffModel.parse(fs.readFileSync(path.join(__dirname, 'samples', sample + '.diff'), 'utf8')));
  return diffs.get(sample);
}
const within = repo => samples.filter(item => repositories[item.project] === repo);
const sampleHost = () => memoryHost({
  host, name:'Sample host',
  pulls:repo => within(repo).map(({number, title, branch, draft, hours, sample}) => {
    const changed = files(sample), sum = key => changed.reduce((total, file) => total + file[key], 0);
    return {number, title, branch, base:'main', draft:draft === true, updatedAt:new Date(Date.now() - hours * 3600000).toISOString(), fileCount:changed.length, additions:sum('additions'), deletions:sum('deletions')};
  }),
  diff:(repo, number) => { const item = within(repo).find(item => item.number === number); return item && files(item.sample); }
});
const repository = project => repositories[project] ? [{host, repo:repositories[project]}] : [];
const owner = pull => within(pull.repo).find(item => item.number === pull.number)?.threadId;
module.exports = {sampleHost, repository, owner};
