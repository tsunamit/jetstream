import { marked } from 'marked';
import DOMPurify from 'dompurify';
import mermaid from 'mermaid';
import hljs from 'highlight.js/lib/common';
import './conversation-buffer.js';
import { liveText } from './live-text.js';

const escape = text => String(text).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const httpsURL = value => {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : null;
  } catch { return null; }
};
let diagramId = 0;
function scrollable(node, label) {
  node.tabIndex = 0;
  node.setAttribute('aria-label',label);
  node.addEventListener('keydown',event => {
    if(event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || event.target!==node)return;
    if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
    event.preventDefault();
    if(event.key==='Home')node.scrollLeft=0;
    else if(event.key==='End')node.scrollLeft=node.scrollWidth;
    else node.scrollLeft+=event.key==='ArrowLeft'?-48:48;
  });
  return node;
}
const diagramColors = ['#3d5a80','#4a6b52','#7a5a3a','#6a4a78','#2f6b70','#7a4450','#5a5f3a','#4d5570'];
const diagramScale = (name, values) => Object.fromEntries(values.map((value, index) => [name + index, value]));
mermaid.initialize({ startOnLoad:false, securityLevel:'strict', theme:'base', htmlLabels:false, suppressErrorRendering:true,
  themeVariables:{darkMode:true, dropShadow:'none', fontFamily:'ui-monospace,SFMono-Regular,Menlo,Consolas,"DejaVu Sans Mono",monospace', fontSize:'14px', primaryColor:'#303638', primaryBorderColor:'#303638', primaryTextColor:'#e7e8e9', secondaryColor:'#29322e', secondaryTextColor:'#e7e8e9', secondaryBorderColor:'#29322e', tertiaryColor:'#24282a', tertiaryTextColor:'#e7e8e9', tertiaryBorderColor:'#24282a', lineColor:'#a2a7ab', textColor:'#e7e8e9', mainBkg:'#303638', nodeBorder:'#303638', actorBkg:'#303638', actorBorder:'#303638', actorTextColor:'#e7e8e9', signalColor:'#a2a7ab', signalTextColor:'#e7e8e9', labelBoxBkgColor:'#24282a', labelBoxBorderColor:'#24282a', labelTextColor:'#e7e8e9', noteBkgColor:'#29322e', noteBorderColor:'#29322e', noteTextColor:'#e7e8e9',
    background:'#1d2023', edgeLabelBackground:'#24282a', compositeBackground:'#1d2023', doneTaskBkgColor:'#4a6b52', doneTaskBorderColor:'#4a6b52', critBkgColor:'#7a4450', critBorderColor:'#c98a96', taskTextColor:'#e7e8e9', taskTextDarkColor:'#e7e8e9', taskTextLightColor:'#e7e8e9', taskTextOutsideColor:'#e7e8e9', specialStateColor:'#a2a7ab',
    ...diagramScale('git',diagramColors), ...diagramScale('gitBranchLabel',diagramColors.map(() => '#e7e8e9')),
    ...diagramScale('cScale',[...diagramColors,...diagramColors.slice(0,4)]), ...diagramScale('cScaleLabel',Array(12).fill('#e7e8e9')), ...diagramScale('cScaleInv',Array(12).fill('#a2a7ab')),
    ...diagramScale('pie',[null,...diagramColors,...diagramColors.slice(0,4)]), pieStrokeColor:'#1d2023', pieOuterStrokeColor:'#1d2023', pieSectionTextColor:'#e7e8e9', pieOpacity:'1',
    xyChart:{backgroundColor:'transparent', titleColor:'#e7e8e9', xAxisLabelColor:'#e7e8e9', xAxisTitleColor:'#e7e8e9', xAxisTickColor:'#a2a7ab', xAxisLineColor:'#a2a7ab', yAxisLabelColor:'#e7e8e9', yAxisTitleColor:'#e7e8e9', yAxisTickColor:'#a2a7ab', yAxisLineColor:'#a2a7ab', plotColorPalette:'#3d5a80,#e3c482,#8fb59a,#c98a96'}},
  flowchart:{htmlLabels:false}, sequence:{useMaxWidth:true}, maxTextSize:20000,
  secure:['securityLevel','startOnLoad','maxTextSize','suppressErrorRendering','theme','themeVariables','flowchart','htmlLabels'] });

const diagramStyling = /^[ \t]*(?:(?:classDef|style|linkStyle)[ \t]+[\w,.-]+(?:[ \t]*,[ \t]*[\w.-]+)*[ \t]+[a-z-]+[ \t]*:.*)$/gm;
function diagramSource(source) {
  let title = '';
  const body = source.replace(/^\s*---[ \t]*\r?\n([\s\S]*?)\r?\n[ \t]*---[ \t]*(?:\r?\n|$)/, (_match, header) => {
    title = header.match(/^title:[ \t]*(.+)$/m)?.[1].trim().replace(/^(['"])(.*)\1$/, '$2') ?? '';
    return '';
  }).replace(diagramStyling, '');
  if (source.length > 20000 || /%%\{|^\s*---|(^|;)\s*click\s+\S+\s+(href\b|call\b|")|@import|url\(|@\{[^}]*\bimg\s*:/im.test(body)) throw new Error('Unsupported diagram');
  return title ? '---\ntitle: ' + JSON.stringify(title) + '\n---\n' + body : body;
}

const maxHighlightedSource = 20000;
function highlight(code, source, language) {
  if (source.length > maxHighlightedSource || !hljs.getLanguage(language)) return;
  code.innerHTML = DOMPurify.sanitize(hljs.highlight(source, {language, ignoreIllegals:true}).value, {ALLOWED_TAGS:['span'], ALLOWED_ATTR:['class'], ALLOW_DATA_ATTR:false});
  code.classList.add('hljs');
}

function highlightLines(lines, language) {
  const source = lines.join('\n');
  if (source.length > maxHighlightedSource * 3 || !hljs.getLanguage(language)) return null;
  const html = DOMPurify.sanitize(hljs.highlight(source, {language, ignoreIllegals:true}).value, {ALLOWED_TAGS:['span'], ALLOWED_ATTR:['class'], ALLOW_DATA_ATTR:false});
  const open = [];
  return html.split('\n').map(line => {
    const start = open.join('');
    for (const [tag] of line.matchAll(/<\/?span[^>]*>/g)) tag[1] === '/' ? open.pop() : open.push(tag);
    return start + line + '</span>'.repeat(open.length);
  });
}

function button(label, action, scope = () => true) {
  const node = document.createElement('button');
  node.type = 'button';
  node.textContent = label;
  node.onclick = async () => {
    const owner = scope(), valid = () => owner !== null && scope() === owner;
    if (!valid()) return;
    node.disabled = true;
    try { await action(node, valid); } catch { if (valid()) node.textContent = 'Unavailable · retry'; }
    finally { node.disabled = false; }
  };
  return node;
}

const fileKinds = file => ({
  markdown:ReferenceTargets.isMarkdown(file),
  html:/^text\/html\s*(;|$)/i.test(file.mediaType || '') || /\.html?$/i.test(file.name || ''),
  image:/^image\/(png|jpeg|gif|webp)$/.test(file.mediaType),
  audio:/^audio\/[a-z0-9.+-]+$/i.test(file.mediaType || ''),
  video:/^video\/(mp4|webm|quicktime)\s*(;|$)/i.test(file.mediaType || '')
});
let playing = null;
function stopAudio() {
  const current = playing;
  playing = null;
  current?.audio?.pause();
  if (current) current.node.textContent = 'Play';
}
function playButton(threadId, fileId, scope) {
  let data;
  return button('Play', async (node, valid) => {
    const stopping = playing?.node === node;
    stopAudio();
    if (stopping) return;
    clip?.video.pause();
    const current = playing = {node};
    try {
      data ??= (await window.desk.media(threadId, fileId, 'audio')).data;
      if (playing !== current || !valid()) return;
      const audio = current.audio = new Audio(data);
      audio.onended = () => { if (playing === current) stopAudio(); };
      audio.ontimeupdate = () => { if (playing === current && !node.isConnected) stopAudio(); };
      await audio.play();
      if (playing === current) node.textContent = 'Stop';
    } catch (error) {
      if (playing !== current) return;
      playing = null;
      throw error;
    }
  }, scope);
}

const MAX_CLIP = 12 * 1024 * 1024;
const fileSize = size => size < 1048576 ? Math.max(1, Math.round(size / 1024)) + ' KB' : (size / 1048576).toFixed(1) + ' MB';
const changeLayout = update => globalThis.preserveMediaLayout ? globalThis.preserveMediaLayout(update) : update();
let clip = null, clipRequest = 0;
function closeClip() {
  const current = clip;
  clip = null;
  if (!current) return;
  current.video.pause();
  current.closed?.();
  current.video.removeAttribute('src');
  URL.revokeObjectURL(current.url);
}
async function openClip(threadId, fileId, {valid = () => true, closed} = {}) {
  const request = ++clipRequest;
  closeClip();
  stopAudio();
  const loaded = await loadClip(threadId, fileId, () => request === clipRequest && valid());
  if (!loaded) return null;
  const {video} = loaded;
  video.controls = true;
  clip = {...loaded, closed};
  return video;
}
window.openClip = openClip;
async function loadClip(threadId, fileId, valid) {
  const {data} = await window.desk.media(threadId, fileId, 'video');
  if (!valid()) return null;
  const [, type, encoded] = data.match(/^data:([^;]+);base64,(.*)$/s);
  const url = URL.createObjectURL(new Blob([Uint8Array.from(atob(encoded), char => char.charCodeAt(0))], {type}));
  const video = document.createElement('video');
  video.playsInline = true;
  video.preload = 'auto';
  try {
    await new Promise((resolve, reject) => { video.onloadeddata = resolve; video.onerror = () => reject(Error('This clip format cannot be played here.')); video.src = url; video.load(); });
  } catch (error) {
    URL.revokeObjectURL(url);
    if (!valid()) return null;
    throw error;
  }
  if (valid()) return {video, url};
  URL.revokeObjectURL(url);
  return null;
}
const MAX_POSTER = 2 * 1024 * 1024, POSTER_BUDGET = 24 * 1024 * 1024;
let posters = Promise.resolve(), posterThread = null, posterBytes = 0;
async function loadPoster(threadId, file, box, scope, play) {
  const owner = scope(), valid = () => owner !== null && scope() === owner && box.isConnected;
  if (!valid() || box.dataset.attempted) return;
  box.dataset.attempted = 'true';
  if (posterThread !== threadId) { posterThread = threadId; posterBytes = 0; }
  if (posterBytes + file.sizeBytes > POSTER_BUDGET) return;
  posterBytes += file.sizeBytes;
  const loaded = await loadClip(threadId, file.fileId, valid);
  if (!loaded) return;
  await Promise.race([new Promise(resolve => loaded.video.requestVideoFrameCallback(resolve)), new Promise(resolve => setTimeout(resolve, 250))]);
  const {video, url} = loaded, scale = Math.min(1, 960 / Math.max(video.videoWidth, video.videoHeight));
  const picture = document.createElement('canvas'), poster = document.createElement('button');
  picture.width = Math.max(1, Math.round(video.videoWidth * scale));
  picture.height = Math.max(1, Math.round(video.videoHeight * scale));
  picture.getContext('2d').drawImage(video, 0, 0, picture.width, picture.height);
  video.removeAttribute('src');
  URL.revokeObjectURL(url);
  poster.type = 'button';
  poster.className = 'image-button clip-poster';
  poster.dataset.loaded = 'true';
  poster.setAttribute('aria-label', 'Play ' + (file.name || 'clip'));
  poster.onclick = () => play.click();
  const frame = document.createElement('span');
  frame.append(picture);
  poster.append(frame);
  changeLayout(() => box.prepend(poster));
}
function clipButton(threadId, file, box, scope) {
  const label = 'Play clip' + (file.sizeBytes > 0 ? ' · ' + fileSize(file.sizeBytes) : '');
  const play = button(label, async (node, valid) => {
    node.textContent = 'Loading clip…';
    const frame = document.createElement('div');
    frame.className = 'clip';
    const video = await openClip(threadId, file.fileId, {valid:() => valid() && box.isConnected, closed:() => changeLayout(() => { frame.remove(); box.classList.remove('playing'); })});
    node.textContent = label;
    if (!video) return;
    const focused = document.activeElement === node || document.activeElement === document.body;
    frame.append(video);
    changeLayout(() => { box.prepend(frame); box.classList.add('playing'); });
    if (focused) document.getElementById('conversation').focus({preventScroll:true});
    video.play().catch(() => {});
  }, scope);
  return play;
}

const automaticImages = new WeakMap();
const imageObserver = new IntersectionObserver(entries => {
  for (const entry of entries) if (entry.isIntersecting) {
    imageObserver.unobserve(entry.target);
    automaticImages.get(entry.target)?.();
  }
}, {root:document.getElementById('transcript'), rootMargin:'240px'});
new MutationObserver(records => {
  const visit = (node, action) => {
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    if (node.matches('[data-auto-image]')) action(node);
    node.querySelectorAll('[data-auto-image]').forEach(action);
  };
  for (const record of records) {
    record.removedNodes.forEach(node => visit(node, box => imageObserver.unobserve(box)));
    record.addedNodes.forEach(node => visit(node, box => {
      if (box.isConnected && automaticImages.has(box)) imageObserver.observe(box);
    }));
  }
}).observe(document.getElementById('entries'), {childList:true, subtree:true});

function sanitizeMarkdown(html) {
  return DOMPurify.sanitize(html, {
    ALLOWED_TAGS:['p','br','h1','h2','h3','h4','h5','h6','strong','em','del','ul','ol','li','blockquote','table','thead','tbody','tr','th','td','pre','code','hr','a','span'],
    ALLOWED_ATTR:['href','class','data-media','align','start'], ALLOW_DATA_ATTR:false, ADD_ATTR:['data-media','data-ref']
  });
}
function codeBlock(pre, makeButton) {
  scrollable(pre,'Code · scroll with arrow keys');
  const code = pre.querySelector('code');
  if (!code) return null;
  const block = document.createElement('div');
  block.className = 'code-block';
  pre.replaceWith(block);
  const toolbar = document.createElement('div');
  toolbar.className = 'code-toolbar';
  const language = document.createElement('span');
  language.textContent = code.className.replace('language-', '') || 'text';
  highlight(code, code.textContent, language.textContent);
  toolbar.append(language, makeButton('Copy code', async (node, valid) => {
    await window.desk.copyText(code.textContent);
    if (!valid()) return;
    node.textContent = 'Copied';
  }));
  block.append(toolbar, pre);
  return {block, toolbar, code};
}

const markdownOptions = {gfm:true, breaks:true};
const liveRenderer = new marked.Renderer();
liveRenderer.html = ({text}) => escape(text);
liveRenderer.image = ({text}) => '<span>' + escape('[Image: ' + (text || 'image') + ']') + '</span>';
liveRenderer.link = function({tokens}) { return '<a>' + this.parser.parseInline(tokens) + '</a>'; };
const documentRenderer = new marked.Renderer();
documentRenderer.html = liveRenderer.html;
documentRenderer.image = liveRenderer.image;
documentRenderer.checkbox = ({checked}) => checked ? '☑ ' : '☐ ';
documentRenderer.link = function({href,tokens}) {
  const url=httpsURL(href), label=this.parser.parseInline(tokens);
  return url ? `<a href="${escape(url)}">${label}</a>` : label;
};
function liveFragment(text, renderer=liveRenderer) {
  const template = document.createElement('template');
  template.innerHTML = sanitizeMarkdown(marked.parse(text, {...markdownOptions, renderer}));
  const {content} = template;
  for(const link of content.querySelectorAll('a[href]')) {
    const url=link.href;
    link.removeAttribute('href');
    referenceNavigation.bind(link,{kind:'external',url});
  }
  for (const node of [...content.childNodes]) if (node.nodeType === Node.TEXT_NODE && !node.data.trim()) node.remove();
  for (const pre of content.querySelectorAll('pre')) codeBlock(pre, button);
  for (const table of content.querySelectorAll('table')) scrollable(table,'Table · scroll with arrow keys');
  return content;
}
const live = (article, body) => liveText(article, body, {lex:text => new marked.Lexer(markdownOptions).blockTokens(text, []), fragment:liveFragment});

async function render(item, threadId, scope = () => true) {
  const renderButton = (label, action) => button(label, action, scope);
  const root = document.createElement('div');
  root.className = 'markdown';
  if (item.callId || item.source === 'tool' && item.id) root.dataset.conversationCall = item.callId || item.id;
  const images = [];
  const targets = [];
  const context = {attachments:item.attachments,references:item.references,links:providerInfo?.links};
  const targetFor = href => {
    const target = ReferenceTargets.resolve(href,context);
    if(target?.kind==='attachment') {
      const file=item.attachments.find(row=>row.file.fileId===target.fileId).file;
      return {...target,threadId,messageId:item.id,...fileKinds(file)};
    }
    return target;
  };
  const renderer = new marked.Renderer();
  renderer.html = ({text}) => escape(text);
  renderer.image = ({href, text}) => {
    images.push({href, text});
    return '<span data-media="' + (images.length - 1) + '"></span>';
  };
  renderer.link = function({href, tokens}) {
    const label = this.parser.parseInline(tokens);
    const target = targetFor(href);
    if(!target)return label;
    targets.push(target);
    return '<a data-ref="'+(targets.length-1)+'">'+label+'</a>';
  };
  root.innerHTML = sanitizeMarkdown(marked.parse(String(item.text ?? '').slice(0, 200000), {...markdownOptions, renderer}));
  for (const a of root.querySelectorAll('a')) {
    const target=targets[Number(a.dataset.ref)];
    a.removeAttribute('data-ref');
    if(target)referenceNavigation.bind(a,target);
  }
  ReferenceTargets.decorate(root,referenceNavigation.codes(),referenceNavigation.bind);
  const files = (Array.isArray(item.attachments) ? item.attachments : []).filter(a => a?.file?.fileId);
  const used = new Set();
  const media = async (file, title, snapshot = false) => {
    const box = document.createElement('div');
    box.className = 'attachment';
    const name = document.createElement('a');
    name.textContent = title || file.name || 'Attachment';
    const target={kind:'attachment',threadId,messageId:item.id,fileId:file.fileId,label:title || file.name || 'Attachment',snapshot,...fileKinds(file)};
    referenceNavigation.bind(name,target);
    box.append(name);
    if (/^image\/(png|jpeg|gif|webp)$/.test(file.mediaType)) {
      const image = document.createElement('button'); image.type = 'button'; image.className = 'image-button';
      image.setAttribute('aria-label', 'Enlarge ' + (title || file.name || 'Image'));
      image.replaceChildren(document.createTextNode('Image loading…'));
      image.onclick = async () => {
        if(scope() !== null && box.isConnected)await referenceNavigation.preview(target);
      };
      referenceNavigation.register(image,target);
      const hint = document.createElement('span'); hint.className = 'image-hint';
      hint.textContent = globalThis.imagePreviewHint?.() || 'Enter opens preview · Esc closes';
      box.append(hint);
      const loadImage = async auto => {
        const owner = scope(), valid = () => owner !== null && scope() === owner;
        if (auto && box.dataset.attempted) return;
        if (!valid() || !box.isConnected) return;
        load.disabled = true;
        try {
          const result = await window.desk.media(threadId, file.fileId, auto ? 'auto-preview' : 'preview');
          const img = new Image(); img.alt = title || file.name || 'Image'; img.src = result.data;
          await img.decode();
          if (!valid() || !box.isConnected) return;
          const update = () => { image.replaceChildren(img); image.dataset.loaded = 'true'; box.dataset.attempted = 'true'; load.remove(); };
          if (globalThis.preserveMediaLayout) globalThis.preserveMediaLayout(update); else update();
        } catch {
          if (valid() && box.isConnected) { box.dataset.attempted = 'true'; image.textContent = 'Image unavailable'; load.textContent = 'Load image · retry'; }
        } finally { load.disabled = false; }
      };
      const load = renderButton('Load image', () => loadImage(false));
      box.prepend(image);
      box.append(load);
      automaticImages.set(box, () => loadImage(true));
      box.dataset.autoImage = '';
    }
    if (target.audio) box.append(playButton(threadId, file.fileId, scope));
    if (target.video && file.sizeBytes > MAX_CLIP) {
      const note = document.createElement('span');
      note.textContent = fileSize(file.sizeBytes) + ' · over the 12 MB limit, open it in Capy';
      box.append(note);
      return box;
    }
    if (target.video) {
      const play = clipButton(threadId, file, box, scope);
      play.classList.add('clip-play');
      box.append(play);
      if (file.sizeBytes > 0 && file.sizeBytes <= MAX_POSTER) {
        automaticImages.set(box, () => { posters = posters.then(() => loadPoster(threadId, file, box, scope, play)).catch(() => {}); });
        box.dataset.autoImage = '';
      }
    }
    box.append(renderButton('Save file…', async (node, valid) => {
      const result = await window.desk.media(threadId, file.fileId, 'save');
      if (!valid()) return;
      node.textContent = result.canceled ? 'Save file…' : 'Saved · save again…';
    }));
    return box;
  };
  for (const span of root.querySelectorAll('[data-media]')) {
    const {href, text} = images[Number(span.dataset.media)] ?? {};
    const target=targetFor(href);
    const attachment = files.find(a => a.file.fileId === target?.fileId || a.file.fileId === href || 'capy-file:' + a.file.fileId === href || a.file.sourcePath === href);
    if (attachment) { used.add(attachment.file.fileId); span.replaceWith(await media(attachment.file, text, Boolean(target?.snapshot))); }
    else {
      const safe = httpsURL(href);
      span.replaceWith(safe ? renderButton('Open remote image in browser: ' + (text || 'image'), () => window.desk.openLink(safe)) : document.createTextNode('[Image unavailable: ' + (text || 'unsupported reference') + ']'));
    }
  }
  for (const a of files) if (!used.has(a.file.fileId)) root.append(await media(a.file, a.title));
  for(const ref of Array.isArray(item.references)?item.references:[]) {
    if(files.some(row=>row.file.fileId===ref.fileId))continue;
    const note=document.createElement('span');note.className='reference-unavailable';note.textContent=(ref.title || ref.path || 'Drive file')+' · No attached copy; Drive browsing is unavailable.';root.append(note);
  }
  for (const pre of root.querySelectorAll('pre')) {
    const framed = codeBlock(pre, renderButton);
    if (!framed) continue;
    const {block, toolbar, code} = framed, source = code.textContent;
    if (code.classList.contains('language-mermaid')) {
      const diagram = document.createElement('div');
      diagram.className = 'diagram';
      for (const name of ['--ui-font', '--letter-gap']) diagram.style.setProperty(name, getComputedStyle(document.documentElement).getPropertyValue(name));
      scrollable(diagram,'Diagram · scroll with arrow keys');
      block.append(diagram);
      try {
        const {svg} = await mermaid.render('diagram-' + (++diagramId), diagramSource(source));
        diagram.innerHTML = DOMPurify.sanitize(svg, {USE_PROFILES:{svg:true, svgFilters:true}, FORBID_TAGS:['foreignObject','a','image','use','script'], FORBID_ATTR:['href','xlink:href','onload','onclick']});
        for (const node of diagram.querySelectorAll('*')) for (const attr of [...node.attributes]) {
          if ([...attr.value.matchAll(/url\(([^)]*)\)/gi)].some(match => !match[1].trim().replace(/^['"]|['"]$/g, '').startsWith('#'))) node.removeAttribute(attr.name);
        }
        for (const style of diagram.querySelectorAll('style')) {
          const urls = [...style.textContent.matchAll(/url\(([^)]*)\)/gi)];
          if (/@import/i.test(style.textContent) || urls.some(match => !match[1].trim().replace(/^['"]|['"]$/g, '').startsWith('#'))) style.remove();
        }
        const details = document.createElement('details');
        const summary = document.createElement('summary'); summary.textContent = 'Diagram source';
        details.append(summary, pre); block.append(details);
        const open=document.createElement('button');open.type='button';open.textContent='Open diagram';
        const target={kind:'diagram',threadId,messageId:item.id,index:[...root.querySelectorAll('.code-block')].indexOf(block),label:'Diagram'};
        referenceNavigation.bind(open,target);
        toolbar.append(open);
        diagram.addEventListener('click',() => {
          if(diagram.closest('#entries') && getSelection().isCollapsed)open.click();
        });
        diagram.addEventListener('keydown',event => {
          if(event.key!=='Enter' || event.target!==diagram)return;
          event.preventDefault();open.click();
        });
      } catch { diagram.textContent = 'Diagram unavailable. Source is shown above.'; }
    }
  }
  for(const table of root.querySelectorAll('table'))scrollable(table,'Table · scroll with arrow keys');
  return window.ConversationBuffer.wrapTool(root, item, threadId);
}
window.richText = {render,highlightLines,scrollable,live,markdownFragment:text=>liveFragment(text,documentRenderer)};
