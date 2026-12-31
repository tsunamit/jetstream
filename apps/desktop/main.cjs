const { app, BrowserWindow, ipcMain, shell, dialog, clipboard, Menu, Notification } = require('electron');
const { Connection, fileStorage } = require('./connection.cjs');
const fs = require('node:fs/promises');
const { safeURL, saveName } = require('./media.cjs');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
const identity = require('./product-identity.cjs');
identity.initialize(app, process.argv);
const dev = !app.isPackaged && process.argv.includes('--dev-launch') ? require('./dev-runtime.cjs').setup({app,args:process.argv,directory:__dirname}) : null;
const { capyProvider, validateKey } = require('./provider-capy.cjs');
const { createDesk } = require('./desk-operations.cjs');
const { Zoom, action: zoomAction } = require('./zoom.cjs');
const { UserConfig, configPath } = require('./user-config.cjs');

const hiddenTest = process.argv.includes('--test-hidden');
if (hiddenTest && (app.isPackaged || !(process.argv.includes('--demo') || process.argv.includes('--live') && !process.env.CAPY_API_KEY) || !process.argv.some(arg => arg.startsWith('--user-data-dir=') && arg.slice(16).startsWith(require('node:os').tmpdir())))) throw Error('Hidden tests require unpackaged demo/offline live and an isolated temporary profile.');
if (hiddenTest && process.platform === 'darwin') app.setActivationPolicy('prohibited');
const environmentKey = hiddenTest ? '' : process.env.CAPY_API_KEY ?? '';
delete process.env.CAPY_API_KEY;
const page = path.join(__dirname, 'index.html');
const pageURL = pathToFileURL(page).href;
let window, zoom, userConfig, connection, devAction;

function changeZoom(action) {
  const state = zoom.change(action);
  window.webContents.setZoomFactor(state.percent / 100);
  window.webContents.send('desk:zoom', state);
}
const shownNotifications = new Set();
const systemNotification = () => hiddenTest ? globalThis.NotificationStandIn : Notification;
function openNotification(threadId) {
  if (!window || window.isDestroyed()) return;
  if (!hiddenTest) {
    if (window.isMinimized()) window.restore();
    window.show(); window.focus(); app.focus({steal:true});
  }
  window.webContents.send('desk:notification', threadId);
}
function showNotification({title, body, threadId = ''}) {
  if (![title, body, threadId].every(value => typeof value === 'string' && value.length <= 1000)) throw Error('Invalid notification.');
  const Notice = systemNotification();
  if (!Notice?.isSupported()) return 'unsupported';
  return new Promise((resolve, reject) => {
    const item = new Notice({title, body, silent:true});
    item.on('show', () => resolve('sent'));
    item.on('failed', (_event, error) => { shownNotifications.delete(item); reject(Error(error)); });
    item.on('close', () => shownNotifications.delete(item));
    item.on('click', () => { shownNotifications.delete(item); if (threadId !== 'jetstream') openNotification(threadId); });
    shownNotifications.add(item);
    if (shownNotifications.size > 50) shownNotifications.delete(shownNotifications.values().next().value);
    item.show();
  });
}
async function saveFile({file, load}) {
  const name = saveName(file.name);
  const result = await dialog.showSaveDialog(window, {defaultPath:name, title:'Save attachment'});
  if (result.canceled || !result.filePath) return {canceled:true};
  if (path.extname(result.filePath).toLowerCase() !== path.extname(name).toLowerCase()) throw Error('Keep the original file extension.');
  await fs.writeFile(result.filePath, await load());
  return {saved:true};
}
const desk = createDesk({
  directory:app.getPath('userData'),
  restart:'Reopen the app',
  onChange: () => dev?.clear(),
  publish: batch => { if (window && !window.isDestroyed()) window.webContents.send('desk:stream', batch); },
  createAdapter: options => hiddenTest && options.mock && process.argv.includes('--test-provider=memory')
    ? require('./provider-memory.cjs').memoryProvider({emit:options.emit})
    : capyProvider({...options, demoFetch:options.mock && process.argv.includes('--demo-stream') ? require('./stream-demo.cjs').demoFetch : undefined}),
  saveFile,
  platform: shared => ({
    dev: (...args) => { if (!dev || !devAction) throw Error('Dev tools are unavailable in this build.'); return devAction(...args); },
    status: () => ({...shared.status(), dev:dev ? {checkpoint:dev.checkpoint(provider.scope), notice:dev.state.notice} : null}),
    threadReceipt: input => {
      if (dev?.state.blocked) throw Error('Read acknowledgments paused after Dev reload until you interact.');
      return shared.threadReceipt(input);
    },
    zoomState: () => zoom.state(),
    openConfig: async () => {
      if (hiddenTest) return {opened:false, path:userConfig.file};
      if (!(await fs.lstat(userConfig.file)).isFile()) throw Error('Config must be a regular JSON file: ' + userConfig.file);
      const error = await shell.openPath(userConfig.file);
      if (error) throw Error('Could not open config. Open ' + userConfig.file + ' in your editor.');
      return {opened:true, path:userConfig.file};
    },
    copyText: text => {
      if (typeof text !== 'string' || text.length > 200000) throw Error('Invalid clipboard text.');
      clipboard.writeText(text);
    },
    notifyPermission: ask => ask ? showNotification({title:'Jetstream', body:'This is a test notification.', threadId:'jetstream'}) : systemNotification()?.isSupported() ? 'sent' : 'unsupported',
    notify: input => showNotification(input),
    openLink: async value => {
      const url = safeURL(value);
      if (connection.demo) throw Error('External links are disabled in demo mode.');
      await shell.openExternal(url.href);
    }
  })
});
const { provider } = desk;

app.whenReady().then(async () => {
  const productName = identity.display(app, Boolean(dev));
  connection = new Connection({ directory: app.getPath('userData'),
    storage: hiddenTest || process.platform !== 'darwin' ? { isEncryptionAvailable: () => false } : fileStorage,
    validate: validateKey, environment: environmentKey, flags: process.argv });
  desk.useConnection(connection);
  await connection.start(); desk.changed();
  zoom = new Zoom(app.getPath('userData')); zoom.load();
  userConfig=new UserConfig({file:configPath({args:process.argv,packaged:app.isPackaged,dev:Boolean(dev),profile:app.getPath('userData')}),legacyDirectory:app.getPath('userData'),emit:state=>{
    if(window&&!window.isDestroyed())window.webContents.send('desk:config',state);
  }});
  desk.useConfig(userConfig);
  userConfig.start();
  window = new BrowserWindow({
    show: !hiddenTest, focusable: !hiddenTest, paintWhenInitiallyHidden: true,
    width: 1140, height: 760, minWidth: 640, minHeight: 600,
    title: productName, backgroundColor: '#151819',
    ...(process.platform === 'darwin' ? {titleBarStyle:'hidden', titleBarOverlay:true} : {}),
    webPreferences: { backgroundThrottling: !hiddenTest, preload: dev?.preload ?? path.join(__dirname, 'preload.cjs'), sandbox: true, contextIsolation: true, nodeIntegration: false }
  });
  if(dev)devAction=dev.attach(window,{scope:()=>provider.scope,busy:()=>connection.busy||connection.activeWrites>0,quiesce:desk.quiesce});
  if (app.isPackaged && process.platform === 'darwin' && process.arch === 'arm64') {
    const home = app.getPath('home');
    const target = path.join(home, 'Applications/Jetstream.app');
    if (process.execPath === path.join(target, 'Contents/MacOS/Jetstream') && !process.argv.some(arg => arg.startsWith('--user-data-dir='))) {
      const original = await fs.lstat(target);
      const running = require('./changelog.json').head;
      const {install, approveRestart} = require('./mac-update.cjs');
      let state = {phase:'idle', steps:[]};
      let confirm;
      let pendingCheck;
      let decide;
      const publish = () => window.webContents.send('alpha:status', state);
      const progress = label => {
        state = {phase:'busy', steps:[...state.steps, label]};
        publish();
      };
      const check = async () => {
        const blocked = await window.webContents.executeJavaScript('updateBlocker(false)');
        if (blocked) throw Error(blocked);
        if (connection.source === 'session' || connection.source === 'environment')
          throw Error('Save your Live connection before updating. A session key cannot survive a restart.');
        if (connection.busy || connection.activeWrites) throw Error('Wait for the active operation to finish.');
      };
      const review = async () => {
        const labels = await window.webContents.executeJavaScript('reviewUpdateDrafts()');
        const other = desk.otherDraftCount();
        state = {...state, count:labels.length + other, other};
        return {labels, other, scope:desk.provider.scope};
      };
      window.webContents.on('did-finish-load', publish);
      ipcMain.on('alpha:update', async (event, action) => {
        if (event.sender !== window.webContents || event.senderFrame !== window.webContents.mainFrame || event.senderFrame.url !== pageURL) return;
        if (['restart','force','refresh'].includes(action)) {
          confirm?.(action);
          confirm = null;
          return;
        }
        if (action === 'cancel' && ['checking','available'].includes(state.phase)) {
          pendingCheck.abort();
          decide?.(false);
          decide = null;
          state = {phase:'idle', steps:[]};
          return publish();
        }
        if (action === 'continue' && state.phase === 'available') {
          state = {phase:'busy', steps:[]};
          decide(true);
          decide = null;
          return publish();
        }
        if (action !== 'check' || !['idle','failed','current'].includes(state.phase)) return;
        const controller = pendingCheck = new AbortController();
        state = {phase:'checking', steps:[]};
        publish();
        try {
          const result = await install({home, target, original, running,
            progress, signal:controller.signal,
            approve: latest => new Promise(resolve => {
              if (controller.signal.aborted) return resolve(false);
              decide = resolve;
              state = {phase:'available', steps:[], latest};
              publish();
            }),
            ready: async (freeze, discard) => {
              if (!freeze) return check();
              app.once('will-quit', discard);
              try {
                state = {...state, phase:'ready'};
                for (;;) {
                  await review();
                  const choice = await new Promise(resolve => { confirm = resolve; publish(); });
                  state.error = '';
                  if (choice === 'refresh') continue;
                  try {
                    await check();
                    const before = await review();
                    if (!await approveRestart(choice, before, options => dialog.showMessageBox(window, options))) continue;
                    window.setEnabled(false);
                    if (JSON.stringify(await review()) !== JSON.stringify(before)) throw Error('Drafts changed. Review them again.');
                    await check();
                    break;
                  }
                  catch (error) {
                    if (window.isDestroyed()) throw error;
                    window.setEnabled(true);
                    state.error = error.message;
                  }
                }
              } finally {
                app.off('will-quit', discard);
              }
            }
          });
          if (controller.signal.aborted) return;
          if (result) {
            state = {...result, steps:[]};
            return publish();
          }
          app.quit();
        } catch (error) {
          if (controller.signal.aborted || window.isDestroyed()) return;
          window.setEnabled(true);
          const detail = error.cmd || error.code
            ? 'Check GitHub access, Node 22.12+, npm, Xcode Command Line Tools and free disk space.'
            : error.message;
          state = {...state, phase:'failed', error:detail};
          publish();
        }
      });
    }
  }
  const zoomMenu = {label:'View',submenu:[
    {id:'zoom-in',label:'Zoom In',accelerator:'CommandOrControl+=',click:()=>changeZoom('in')},
    {id:'zoom-out',label:'Zoom Out',accelerator:'CommandOrControl+-',click:()=>changeZoom('out')},
    {id:'zoom-reset',label:'Actual Size (100%)',accelerator:'CommandOrControl+0',click:()=>changeZoom('reset')}
  ]};
  const menu = Menu.buildFromTemplate([...(process.platform === 'darwin' ? [{role:'appMenu'}] : []), {role:'editMenu'}, zoomMenu, {role:'windowMenu'}]);
  Menu.setApplicationMenu(hiddenTest ? null : menu);
  window.webContents.on('before-input-event', (event,input) => {
    const action = zoomAction(input,process.platform === 'darwin');
    if (!action) return;
    event.preventDefault();
    changeZoom(action);
  });
  window.webContents.on('did-finish-load', () => window.webContents.setZoomFactor(zoom.value / 100));
  window.setMenuBarVisibility(false);
  window.on('hide', () => provider.stop());
  window.webContents.on('did-start-navigation', () => provider.stop());
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event, url) => { if (url !== pageURL) event.preventDefault(); });
  window.webContents.session.setPermissionRequestHandler((_sender, _permission, callback) => callback(false));
  for (const name of Object.keys(desk.operations)) {
    ipcMain.handle('desk:' + name, (event, ...args) => {
      if (event.sender !== window.webContents || event.senderFrame !== window.webContents.mainFrame || event.senderFrame.url !== pageURL) {
        throw new Error('Unknown sender.');
      }
      return desk.invoke(name, args);
    });
  }
  window.loadFile(page);
});
app.on('window-all-closed', () => app.quit());
app.on('before-quit', () => {provider.stop();userConfig?.close();});
