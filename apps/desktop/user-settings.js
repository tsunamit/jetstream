const preferenceViews={appearance:Appearance,notifications:notifications.preferences,sounds:Sounds};
function storedPreferences() {return Object.fromEntries(Object.entries(preferenceViews).map(([section,view])=>[section,view.stored()]));}
const userSettings={revision:null,ready:false,config:storedPreferences()};
userSettings.loaded=new Promise(resolve=>{userSettings.markLoaded=resolve;});
const pendingKey='jetstream.settings-pending';
const preferences={pending:Object.fromEntries(Object.keys(preferenceViews).map(section=>[section,{}])),saving:false};
function keepPending() {
  const waiting=Object.values(preferences.pending).some(values=>Object.keys(values).length);
  try {if(waiting)localStorage.setItem(pendingKey,JSON.stringify(preferences.pending));else localStorage.removeItem(pendingKey);} catch {}
}
function savePreference(section,name,value) {
  preferences.pending[section][name]=value;keepPending();
  if(!preferences.saving)void flushPreferences();
}
function showPreferences() {
  for(const [section,view] of Object.entries(preferenceViews))view.apply({...userSettings.config[section],...preferences.pending[section]});
}
async function writePreferences(section,values,retry=true) {
  try {return await desk.saveConfig(section,{...userSettings.config[section],...values},userSettings.revision);}
  catch(error) {
    const state=await desk.userConfig();applyUserConfig(state);
    if(state.error||!retry)throw error;
    return writePreferences(section,values,false);
  }
}
async function flushPreferences() {
  preferences.saving=true;
  await userSettings.loaded;
  for(;;) {
    const section=Object.keys(preferences.pending).find(name=>Object.keys(preferences.pending[name]).length);
    if(!section)break;
    const pending=preferences.pending[section],view=preferenceViews[section],values={...pending};
    try {
      const state=await writePreferences(section,values);
      for(const [name,value] of Object.entries(values))if(pending[name]===value)delete pending[name];
      keepPending();
      applyUserConfig(state);showPreferences();view.status('Saved in the settings file.');
    } catch(error) {
      for(const name of Object.keys(pending))delete pending[name];
      keepPending();
      showPreferences();view.status('Not saved. '+error.message);say('Setting not saved. '+error.message);
    }
  }
  preferences.saving=false;
}
const migratedKey='jetstream.settings-in-file';
function migratePreferences(state) {
  let done=false;
  try {done=localStorage.getItem(migratedKey)==='1';} catch {}
  if(!state.unmigrated||done||userSettings.migrating)return false;
  userSettings.migrating=desk.migratePreferences(storedPreferences()).then(result=>{
    try {localStorage.setItem(migratedKey,'1');} catch {}
    applyUserConfig(result,true);
  }).catch(error=>{userSettings.markLoaded();fail(error);});
  return true;
}
function applyUserConfig(state,force=false) {
  if(userSettings.ready&&Number.parseInt(state.revision)<Number.parseInt(userSettings.revision))return;
  const changed=state.revision!==userSettings.revision;
  userSettings.revision=state.revision;
  $('keymaps-location').textContent='Settings file: '+state.path;
  $('keymaps-error').textContent=state.error;
  keyConfigIssue=state.error;
  settingsFile.changed(state);
  if(!changed&&userSettings.ready&&!force) {renderKeyHints();return;}
  if(layoutView.editRevision!=null) {
    $('layout-status').textContent='Config changed on disk; pending resize cancelled. Review and retry.';
    say($('layout-status').textContent);
  }
  clearKeySequence();
  keyConfig=state.config.keymaps;keyMac=state.mac;
  keyBindings=Keymaps.compile(keyConfig,keyMac);keyRepairConfig=state.repairKeymaps;keyReady=true;
  composer.cancelInsertChord();newThread.editor.cancelInsertChord();
  syncComposerBindings();
  if(layoutView.drag)layoutView.finish(true);
  clearTimeout(layoutView.saveTimer);layoutView.saveTimer=null;layoutView.editRevision=null;
  layoutView.config={...state.config.layout};layoutView.ready=true;layoutView.apply();
  setToolActivity(state.config.showToolActivity);
  userSettings.ready=true;
  if(!migratePreferences(state)&&(!userSettings.migrating||!state.unmigrated)) {
    if(!state.error) {userSettings.config=state.config;showPreferences();}
    userSettings.markLoaded();
  }
  renderKeyHints();
  if(state.error)say(state.error);
}
$('open-config').onclick=()=>desk.openConfig().catch(fail);
$('reload-config').onclick=()=>desk.reloadConfig().then(state=>{
  applyUserConfig(state);
  if(!state.error) {editKeymaps();$('keymaps-error').textContent='Config reloaded.';}
}).catch(fail);
desk.onConfig(applyUserConfig);
try {
  const saved=JSON.parse(localStorage.getItem(pendingKey)||'{}');
  for(const [section,values] of Object.entries(preferences.pending))Object.assign(values,saved[section]);
} catch {}
void flushPreferences();
let legacyToolActivity=null;
try {const value=localStorage.getItem('showToolActivity');if(value==='true'||value==='false')legacyToolActivity=value==='true';}catch{}
desk.migrateToolActivity(legacyToolActivity).then(applyUserConfig).catch(async error=>{applyUserConfig(await desk.userConfig());fail(error);});
