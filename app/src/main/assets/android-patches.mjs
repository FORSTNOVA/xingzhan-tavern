import fs from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { patchMedia } from './android-media-patches.mjs';
import { applyAndroidChatPatch } from './android-chat-patch.mjs';

const startupMarker='/* XINGZHAN_STARTUP_TIMING_V1 */';
const startupBackup='.android-startup-script.backup';
const startupCharactersMarker='// XINGZHAN_STARTUP_TIMING_V1';
const startupCharactersBackup='.android-startup-characters.backup';
const startupSettingsMarker='// XINGZHAN_STARTUP_SETTINGS_TIMING_V1';
const startupSettingsBackup='.android-startup-settings.backup';
const startupExtensionsMarker='// XINGZHAN_STARTUP_EXTENSIONS_TIMING_V1';
const startupExtensionsBackup='.android-startup-extensions.backup';

async function restoreStartupFile(file,backup,marker){
 try{await fs.access(backup);}catch{return;}
 const text=await fs.readFile(file,'utf8');if(!text.includes(marker))return;
 try{await fs.rename(backup,file);}catch(error){throw new Error('启动计时已关闭，但无法恢复原文件：'+error.message);}
}

async function startupCharacters(root){
 const file=path.join(root,'src/endpoints/characters.js'),backup=path.join(root,startupCharactersBackup);
 let text=await fs.readFile(file,'utf8');if(text.includes(startupCharactersMarker))return;
 const routeAnchor="router.post('/all', async function (request, response) {";
 const routeStart=text.indexOf(routeAnchor);
 if(routeStart<0)throw new Error('角色列表接口计时入口已变化');
 const routeEnd=text.indexOf("router.post('/get'",routeStart);
 if(routeEnd<0)throw new Error('角色列表接口结束位置已变化');
 let route=text.slice(routeStart,routeEnd);
 route=route.replace(routeAnchor,`${startupCharactersMarker}\n${routeAnchor}\n    const __xRoute=performance.now();`);
 const sendAnchor='        return response.send(data);';
 if(!route.includes(sendAnchor))throw new Error('角色列表响应计时入口已变化');
 route=route.replace(sendAnchor,"        response.once('finish',()=>console.info('[XINGZHAN_STARTUP] characters-api count='+pngFiles.length+' result='+data.length+' total='+Math.round(performance.now()-__xRoute)+'ms'));\n"+sendAnchor);
 text=text.slice(0,routeStart)+route+text.slice(routeEnd);
 try{await fs.access(backup);}catch{await fs.copyFile(file,backup);}
 await fs.writeFile(file,text);
}

async function startupSettingsEndpoint(root){
 const file=path.join(root,'src/endpoints/settings.js'),backup=path.join(root,startupSettingsBackup);
 let text=await fs.readFile(file,'utf8');if(text.includes(startupSettingsMarker))return;
 const routeAnchor="router.post('/get', (request, response) => {";
 const routeStart=text.indexOf(routeAnchor);
 if(routeStart<0)throw new Error('设置接口计时入口已变化');
 const routeEnd=text.indexOf("router.post('/get-snapshots'",routeStart);
 if(routeEnd<0)throw new Error('设置接口结束位置已变化');
 let route=text.slice(routeStart,routeEnd);
 route=route.replace(routeAnchor,`${startupSettingsMarker}\n${routeAnchor}\n    const __xSettingsRoute=performance.now();`);
 const sendAnchor='    response.send({';
 if(!route.includes(sendAnchor))throw new Error('设置响应计时入口已变化');
 route=route.replace(sendAnchor,"    response.once('finish',()=>console.info('[XINGZHAN_STARTUP] settings-api total='+Math.round(performance.now()-__xSettingsRoute)+'ms settingsChars='+settings.length+' presets='+novelai_setting_names.length+openai_setting_names.length+textgenerationwebui_preset_names.length+koboldai_setting_names.length+' worlds='+worldFiles.length));\n"+sendAnchor);
 text=text.slice(0,routeStart)+route+text.slice(routeEnd);
 try{await fs.access(backup);}catch{await fs.copyFile(file,backup);}
 await fs.writeFile(file,text);
}

async function startupExtensions(root){
 const file=path.join(root,'public/scripts/extensions.js'),backup=path.join(root,startupExtensionsBackup);
 let text=await fs.readFile(file,'utf8');
 const activationStart=text.indexOf('async function activateExtensions() {');
 const activationEnd=text.indexOf('\nasync function connectClickHandler()',activationStart);
 if(activationStart<0||activationEnd<0)throw new Error('扩展激活计时区间已变化');
 let activation=text.slice(activationStart,activationEnd);
 if(!activation.includes('__xExtensionIndex')){
  activation=activation.replace('    const promises = [];',"    const promises = [];\n    let __xExtensionIndex=0;");
  activation=activation.replace('    for (let entry of extensions) {','    for (let entry of extensions) {\n        const __xExtensionStart=performance.now();');
  const itemAnchor='                promises.push(promise);';
  if(!activation.includes(itemAnchor))throw new Error('扩展单项计时入口已变化');
  activation=activation.replace(itemAnchor,"                console.info('[XINGZHAN_STARTUP] extensions-item '+(++__xExtensionIndex)+' '+Math.round(performance.now()-__xExtensionStart)+'ms');\n"+itemAnchor);
  activation='// XINGZHAN_STARTUP_EXTENSION_ITEMS\n'+activation;
 }
 text=text.slice(0,activationStart)+activation+text.slice(activationEnd);
 if(text.includes(startupExtensionsMarker)){
  await fs.writeFile(file,text);
  return;
 }
 const start=text.indexOf('export async function loadExtensionSettings(');
 const end=text.indexOf('\nexport function doDailyExtensionUpdatesCheck()',start);
 if(start<0||end<0)throw new Error('扩展加载计时区间已变化');
 let region=text.slice(start,end);
 region=region.replace('export async function loadExtensionSettings(settings, versionChanged, enableAutoUpdate) {',`${startupExtensionsMarker}\nexport async function loadExtensionSettings(settings, versionChanged, enableAutoUpdate) {`);
 const awaits=[
  ['await eventSource.emit(event_types.EXTENSIONS_FIRST_LOAD);',"await window.__xStartupMeasure('extensions-first-load',()=>eventSource.emit(event_types.EXTENSIONS_FIRST_LOAD));"],
  ['const extensions = await discoverExtensions();',"const extensions = await window.__xStartupMeasure('extensions-discover',()=>discoverExtensions());\n    console.info('[XINGZHAN_STARTUP] extensions-count '+extensions.length);"],
  ['manifests = await getManifests(extensionNames);',"manifests = await window.__xStartupMeasure('extensions-manifests',()=>getManifests(extensionNames));"],
  ['await autoUpdateExtensions(false);',"await window.__xStartupMeasure('extensions-auto-update',()=>autoUpdateExtensions(false));"],
  ['await activateExtensions();',"await window.__xStartupMeasure('extensions-activate',()=>activateExtensions());"],
 ];
 for(const [from,to] of awaits){if(region.includes(from))region=region.replace(from,to);else if(from!=='await autoUpdateExtensions(false);')throw new Error('扩展加载计时锚点缺失：'+from);}
 text=text.slice(0,start)+region+text.slice(end);
 try{await fs.access(backup);}catch{await fs.copyFile(file,backup);}
 await fs.writeFile(file,text);
}

export async function startupTiming(root,assetRoot){
 const flag=path.join(assetRoot,'.startup-timing-enabled');let enabled=false;
 try{await fs.access(flag);enabled=true;}catch{}
 const script=path.join(root,'public/script.js'),backup=path.join(root,startupBackup);
 if(!enabled){
  await restoreStartupFile(script,backup,startupMarker);
  await restoreStartupFile(path.join(root,'src/endpoints/characters.js'),path.join(root,startupCharactersBackup),startupCharactersMarker);
  await restoreStartupFile(path.join(root,'src/endpoints/settings.js'),path.join(root,startupSettingsBackup),startupSettingsMarker);
  await restoreStartupFile(path.join(root,'public/scripts/extensions.js'),path.join(root,startupExtensionsBackup),startupExtensionsMarker);
  return;
 }
 let text=await fs.readFile(script,'utf8');
 if(text.includes(startupMarker)){
  await startupCharacters(root);
  await startupSettingsEndpoint(root);
  await startupExtensions(root);
  return;
 }
 try{await fs.access(backup);}catch{await fs.copyFile(script,backup);}
 const anchor=/async function firstLoadInit\(\) \{\r?\n    try \{/;
 if(!anchor.test(text))throw new Error('酒馆启动入口已变化，无法安装临时计时');
 text=text.replace(anchor,`async function firstLoadInit() {\n    ${startupMarker}\n    const __xStart=performance.now();\n    const __xMeasure=async(name,run)=>{const t=performance.now();try{return await run();}finally{console.info('[XINGZHAN_STARTUP] '+name+' '+Math.round(performance.now()-t)+'ms');}};\n    console.info('[XINGZHAN_STARTUP] frontend-init-start');\n    try {`);
 const phases=[
  ['await getClientVersion();',"await __xMeasure('client-version',()=>getClientVersion());"],
  ['await initSecrets();',"await __xMeasure('init-secrets',()=>initSecrets());"],
  ['await readSecretState();',"await __xMeasure('read-secret-state',()=>readSecretState());"],
  ['await initLocales();',"await __xMeasure('init-locales',()=>initLocales());"],
  ['await initExtensions();',"await __xMeasure('init-extensions',()=>initExtensions());"],
  ['await initPresetManager();',"await __xMeasure('preset-manager',()=>initPresetManager());"],
  ['await initSystemMessages();',"await __xMeasure('system-messages',()=>initSystemMessages());"],
  ['await getSettings(initLoaderHandle);',"await __xMeasure('get-settings',()=>getSettings(initLoaderHandle));"],
  ['await checkOpenRouterAuth();',"await __xMeasure('check-auth',()=>checkOpenRouterAuth());"],
  ['await getUserAvatars(true, user_avatar);',"await __xMeasure('user-avatars',()=>getUserAvatars(true, user_avatar));"],
  ['await getCharacters();',"await __xMeasure('characters',()=>getCharacters());"],
  ['await getBackgrounds();',"await __xMeasure('backgrounds',()=>getBackgrounds());"],
  ['await initTokenizers();',"await __xMeasure('tokenizers',()=>initTokenizers());"],
  ['await initPersonas();',"await __xMeasure('personas',()=>initPersonas());"],
  ['await initSlashCommandAutoComplete();',"await __xMeasure('slash-autocomplete',()=>initSlashCommandAutoComplete());"],
  ['await initScrapers();',"await __xMeasure('scrapers',()=>initScrapers());"],
  ['await eventSource.emit(event_types.APP_INITIALIZED);',"await __xMeasure('app-initialized',()=>eventSource.emit(event_types.APP_INITIALIZED));"],
  ['await initLoaderHandle.hide();',"await __xMeasure('hide-loader',()=>initLoaderHandle.hide());"],
  ['await fixViewport();',"await __xMeasure('fix-viewport',()=>fixViewport());"],
  ['await eventSource.emit(event_types.APP_READY);',"await __xMeasure('app-ready',()=>eventSource.emit(event_types.APP_READY));\n    console.info('[XINGZHAN_STARTUP] frontend-total '+Math.round(performance.now()-__xStart)+'ms');"]
 ];
 for(const [from,to] of phases){if(!text.includes(from))throw new Error('酒馆启动计时锚点缺失：'+from);text=text.replace(from,to);}
 const getCharactersAnchor="    const response = await fetch('/api/characters/all', {";
 const getCharactersReplacement="    const response = await window.__xStartupMeasure('characters-api-wait',()=>fetch('/api/characters/all', {";
 if(!text.includes(getCharactersAnchor))throw new Error('角色列表请求计时入口已变化');
 text=text.replace(getCharactersAnchor,getCharactersReplacement);
 const fetchEnd=/        body: JSON\.stringify\(\{\}\),\r?\n    \}\);\r?\n    if \(response\.ok\) \{/;
 if(!fetchEnd.test(text))throw new Error('角色列表请求计时结束锚点已变化');
 text=text.replace(fetchEnd,"        body: JSON.stringify({}),\n    }));\n    if (response.ok) {");
 const jsonAnchor='        const getData = await response.json();';
 const jsonReplacement="        const getData = await window.__xStartupMeasure('characters-json',()=>response.json());";
 if(!text.includes(jsonAnchor))throw new Error('角色列表 JSON 计时入口已变化');
 text=text.replace(jsonAnchor,jsonReplacement);
 const groupsAnchor=/        await getGroups\(\);\r?\n        await printCharacters\(true\);/;
 if(!groupsAnchor.test(text))throw new Error('角色列表渲染计时入口已变化');
 text=text.replace(groupsAnchor,"        await window.__xStartupMeasure('characters-groups',()=>getGroups());\n        await window.__xStartupMeasure('characters-render',()=>printCharacters(true));");
 const settingsStart=text.indexOf('export async function getSettings(');
 const settingsEnd=text.indexOf('//MARK: saveSettings()',settingsStart);
 if(settingsStart<0||settingsEnd<0)throw new Error('设置加载计时区间已变化');
 let settingsRegion=text.slice(settingsStart,settingsEnd);
 const settingsFetch="    const response = await fetch('/api/settings/get', {";
 if(!settingsRegion.includes(settingsFetch))throw new Error('设置请求计时入口已变化');
 settingsRegion=settingsRegion.replace(settingsFetch,"    const response = await window.__xStartupMeasure('settings-api-wait',()=>fetch('/api/settings/get', {");
 const settingsFetchEnd=/        cache: 'no-cache',\r?\n    \}\);/;
 if(!settingsFetchEnd.test(settingsRegion))throw new Error('设置请求计时结束锚点已变化');
 settingsRegion=settingsRegion.replace(settingsFetchEnd,"        cache: 'no-cache',\n    }));");
 settingsRegion=settingsRegion.replace('    const data = await response.json();',"    const data = await window.__xStartupMeasure('settings-response-json',()=>response.json());");
 settingsRegion=settingsRegion.replace('        settings = JSON.parse(data.settings);',"        const __xSettingsParse=performance.now();\n        settings = JSON.parse(data.settings);\n        console.info('[XINGZHAN_STARTUP] settings-inner-parse '+Math.round(performance.now()-__xSettingsParse)+'ms chars='+data.settings.length);");
 const settingsAwaits=[
  ['await setUserControls(data.enable_accounts);',"await window.__xStartupMeasure('settings-user-controls',()=>setUserControls(data.enable_accounts));"],
  ['await eventSource.emit(event_types.SETTINGS_LOADED_BEFORE, settings);',"await window.__xStartupMeasure('settings-before-listeners',()=>eventSource.emit(event_types.SETTINGS_LOADED_BEFORE, settings));"],
  ['await loadTextGenSettings(data, settings);',"await window.__xStartupMeasure('settings-textgen',()=>loadTextGenSettings(data, settings));"],
  ['await loadPowerUserSettings(settings, data);',"await window.__xStartupMeasure('settings-power-user',()=>loadPowerUserSettings(settings, data));"],
  ['await eventSource.emit(event_types.SETTINGS_LOADED_AFTER, settings);',"await window.__xStartupMeasure('settings-after-listeners',()=>eventSource.emit(event_types.SETTINGS_LOADED_AFTER, settings));"],
  ['await loadExtensionSettings(settings, isVersionChanged, enableAutoUpdate);',"await window.__xStartupMeasure('settings-extensions',()=>loadExtensionSettings(settings, isVersionChanged, enableAutoUpdate));"],
  ['await eventSource.emit(event_types.EXTENSION_SETTINGS_LOADED);',"await window.__xStartupMeasure('settings-extension-listeners',()=>eventSource.emit(event_types.EXTENSION_SETTINGS_LOADED));"],
  ['await validateDisabledSamplers();',"await window.__xStartupMeasure('settings-validate-samplers',()=>validateDisabledSamplers());"],
  ['await eventSource.emit(event_types.SETTINGS_LOADED);',"await window.__xStartupMeasure('settings-loaded-listeners',()=>eventSource.emit(event_types.SETTINGS_LOADED));"],
 ];
 for(const [from,to] of settingsAwaits){if(!settingsRegion.includes(from))throw new Error('设置加载计时锚点缺失：'+from);settingsRegion=settingsRegion.replace(from,to);}
 text=text.slice(0,settingsStart)+settingsRegion+text.slice(settingsEnd);
 text=text.replace("const __xMeasure=async(name,run)=>{const t=performance.now();try{return await run();}finally{console.info('[XINGZHAN_STARTUP] '+name+' '+Math.round(performance.now()-t)+'ms');}};", "const __xMeasure=async(name,run)=>{const t=performance.now();try{return await run();}finally{console.info('[XINGZHAN_STARTUP] '+name+' '+Math.round(performance.now()-t)+'ms');}};\n    window.__xStartupMeasure=__xMeasure;");
 await fs.writeFile(script,text);
 await startupCharacters(root);
 await startupSettingsEndpoint(root);
 await startupExtensions(root);
}

async function applyAndroidCharacterListCache(root,assetRoot){
 const overlay=path.join(assetRoot,'android-characters.js');
 const overlayVersion=path.join(assetRoot,'android-characters.version');
 let version;
 try{version=(await fs.readFile(overlayVersion,'utf8')).trim();}catch{return;}
 const packageInfo=JSON.parse(await fs.readFile(path.join(root,'package.json'),'utf8'));
 if(packageInfo.version!==version){console.warn('Skipping Android character cache overlay because the bundled SillyTavern version does not match');return;}
 await fs.copyFile(overlay,path.join(root,'src/endpoints/characters.js'));
}

async function shareGlobalExtensions(root,baseRoot){
 const shared=path.join(baseRoot,'.android-global-extensions');await fs.mkdir(shared,{recursive:true});
 const original=path.join(root,'public/scripts/extensions/third-party');await fs.mkdir(path.dirname(original),{recursive:true});
 let stat;try{stat=await fs.lstat(original);}catch{}
 if(stat?.isSymbolicLink()){
  if(await fs.realpath(original)!==await fs.realpath(shared))throw new Error('全局扩展目录链接异常');return;
 }
 if(stat){
  if(!stat.isDirectory())throw new Error('全局扩展目录不是文件夹');
  for(const name of await fs.readdir(original)){const destination=path.join(shared,name);try{await fs.lstat(destination);}catch{await fs.cp(path.join(original,name),destination,{recursive:true});}}
  // Keep the original as a recoverable migration copy, rather than deleting it.
  await fs.rename(original,original+'.before-apk-sharing-'+Date.now());
 }
 await fs.symlink(shared,original,process.platform==='win32'?'junction':'dir');
}
async function enforceBackupRetention(root){
 try{
  const utilFile=path.join(root,'src/util.js');
  let text=await fs.readFile(utilFile,'utf8');
  if(text.includes("getConfigValue('backups.common.numberOfBackups', 50, 'number')")){
   await fs.writeFile(utilFile,text.replace("getConfigValue('backups.common.numberOfBackups', 50, 'number')","getConfigValue('backups.common.numberOfBackups', 5, 'number')"));
  }
  const backupDir=path.join(root,'data/default-user/backups');
  const entries=await fs.readdir(backupDir).catch(()=>[]);
  const settings=[];const chats=new Map();
  for(const f of entries){
   if(f.startsWith('settings_'))settings.push(f);
   else if(f.startsWith('chat_')){
    const m=f.match(/^(chat_.*?)_\d{8}-\d{6}\.jsonl$/);
    const k=m?m[1]:'other';
    if(!chats.has(k))chats.set(k,[]);
    chats.get(k).push(f);
   }
  }
  settings.sort();
  if(settings.length>5)for(const f of settings.slice(0,-5))await fs.unlink(path.join(backupDir,f)).catch(()=>{});
  for(const [,flist] of chats){
   flist.sort();
   if(flist.length>5)for(const f of flist.slice(0,-5))await fs.unlink(path.join(backupDir,f)).catch(()=>{});
  }
 }catch{}
}
async function enforceTtsRetention(root, assetRoot, days = 7) {
 try {
  const candidates = [
   path.join(root, '.android-system-tts'),
   path.join(root, 'tavern/.android-system-tts'),
   path.join(assetRoot, '.android-system-tts'),
   path.join(assetRoot, 'tavern/.android-system-tts')
  ];
  const maxAgeMs = days * 24 * 60 * 60 * 1000;
  const now = Date.now();
  let totalCleanedCount = 0;
  let totalFreedBytes = 0;

  for (const dir of new Set(candidates)) {
   let entries;
   try { entries = await fs.readdir(dir); } catch { continue; }
   for (const entry of entries) {
    const fullPath = path.join(dir, entry);
    try {
     const stat = await fs.stat(fullPath);
     if (entry.endsWith('.tmp')) {
      if (now - stat.mtimeMs > 3600000) await fs.unlink(fullPath).catch(() => {});
      continue;
     }
     if (!entry.endsWith('.wav') && !entry.endsWith('.json')) continue;
     const lastUsed = Math.max(stat.atimeMs || 0, stat.mtimeMs || 0);
     if (now - lastUsed > maxAgeMs) {
      totalFreedBytes += stat.size || 0;
      await fs.unlink(fullPath).catch(() => {});
      totalCleanedCount++;
     }
    } catch {}
   }
  }
  if (totalCleanedCount > 0) {
   console.info(`[XINGZHAN_TTS] 淘汰超过 ${days} 天未使用的语音缓存 ${totalCleanedCount} 项，释放 ${(totalFreedBytes / 1024 / 1024).toFixed(2)} MB`);
  }
 } catch (e) {
  console.warn('[XINGZHAN_TTS] 语音缓存淘汰失败:', e.message);
 }
}
export async function patchWorldEditorPicker(root) {
 const file = path.join(root, 'public/scripts/world-info.js');
 const source = await fs.readFile(file, 'utf8');
 const marker = '    // Android: search all world books in Pick to Edit.';
 if (source.includes(marker)) return;
 const newline = source.includes('\r\n') ? '\r\n' : '\n';
 const mobileGuard = ['    // Not needed on mobile', '    if (!isMobile()) {', ''].join(newline);
 const editor = "        $('#world_editor_select').select2({";
 const activeBooks = "        $('#world_info').select2({";
 const start = source.indexOf(mobileGuard + editor);
 const end = source.indexOf(activeBooks, start);
 if (start < 0 || end < 0) throw new Error('世界书“选择以编辑”初始化位置已变化，无法启用移动端检索');
 const picker = source.slice(start + mobileGuard.length, end);
 if (!picker.trimEnd().endsWith('});')) throw new Error('世界书选择器初始化不完整');
 const patched = source.slice(0, start) + marker + newline + picker.replace(/^    /gm, '') + mobileGuard + source.slice(end);
 const writeAtomic = createRequire(file)('write-file-atomic');
 await writeAtomic(file, patched, 'utf8');
}

export async function patchRecentChatsButton(root) {
 const file = path.join(root, 'public/scripts/welcome-screen.js');
 const source = await fs.readFile(file, 'utf8');
 const marker = '// Android: return to the recent chats list from the composer.';
 if (source.includes(marker)) return;
 const init = 'export function initWelcomeScreen() {';
 if (source.split(init).length !== 2) throw new Error('最近聊天初始化入口已变化，无法安装快捷按钮');
 const button = `
    ${marker}
    const recentLabel = t\`Recent Chats\`;
    const recentButton = $('<button type="button" class="menu_button fa-solid fa-clock-rotate-left"></button>')
        .attr({ id: 'android_recent_chats', title: recentLabel, 'aria-label': recentLabel })
        .css({ order: 1, alignSelf: 'center', flex: '0 0 var(--bottomFormBlockSize)', height: 'var(--bottomFormBlockSize)', margin: 0 })
        .insertAfter('#leftSendForm');
    const updateRecentButton = () => recentButton.toggle(getCurrentChatId() !== undefined);
    updateRecentButton();
    eventSource.on(event_types.CHAT_CHANGED, updateRecentButton);
    recentButton.on('click', async () => {
        if (is_send_press || is_group_generating) {
            toastr.info(t\`Please stop the message generation first.\`);
            return;
        }
        recentButton.prop('disabled', true);
        try {
            if (!await closeCurrentChat()) return;
            const panel = document.querySelector('#chat .welcomePanel');
            if (!panel) throw new Error('最近聊天列表未能打开');
            panel.classList.remove('recentHidden');
            const more = panel.querySelector('button.showMoreChats:not(.rotated)');
            if (more) more.click();
            panel.querySelector('.recentChatList').scrollIntoView({ block: 'start' });
        } catch (error) {
            console.error('无法返回最近聊天', error);
            toastr.error(error.message);
        } finally {
            recentButton.prop('disabled', false);
        }
    });`;
 const newline = source.includes('\r\n') ? '\r\n' : '\n';
 const patched = "import { closeCurrentChat } from '../script.js';" + newline
     + source.replace(init, () => init + button.replaceAll('\n', newline));
 await createRequire(file)('write-file-atomic')(file, patched, 'utf8');
}

export async function patchRuntime(root,assetRoot){
 await patchMedia(root,assetRoot);
 await patchWorldEditorPicker(root);
 await patchRecentChatsButton(root);
 await applyAndroidCharacterListCache(root,assetRoot);
 await startupTiming(root,assetRoot);
 await enforceBackupRetention(root);
 await applyAndroidChatPatch(root);
 await enforceTtsRetention(root, assetRoot, 7);
 if(path.resolve(root)!==path.resolve(assetRoot))for(const name of ['android-git.mjs','android-routes.mjs','android-downloads.js','android-probe.html'])await fs.copyFile(path.join(assetRoot,name),path.join(root,name));
 const extensions=path.join(root,'src/endpoints/extensions.js');let text=await fs.readFile(extensions,'utf8');
 const original="import { CheckRepoActions, default as simpleGit } from 'simple-git';";
 const replacement="import { CheckRepoActions, androidGit as simpleGit } from '../../android-git.mjs';";
 if(!text.includes(original)&&!text.includes(replacement))throw new Error('新版本扩展接口已变化，需更新 APK 后再升级');
 if(text.includes(original))await fs.writeFile(extensions,text.replace(original,replacement));
 // Android-bundled/local extensions may not contain a .git directory. Upstream
 // checks freshness (and fetches) before checking that, so update-all can fail
 // on a perfectly valid local extension. Check first and report a clean skip.
 text=await fs.readFile(extensions,'utf8');
 const updateCheck="const { isUpToDate, remoteUrl } = await checkIfRepoIsUpToDate(extensionPath);";
 const updateGuard="const repositoryCheck = simpleGit({ baseDir: extensionPath, ...OPTIONS });\n        if (!await repositoryCheck.checkIsRepo(CheckRepoActions.IS_REPO_ROOT)) {\n            console.info(`Skipping update for non-Git extension at ${extensionPath}`);\n            return response.send({ shortCommitHash: '', extensionPath, isUpToDate: true, remoteUrl: '', skipped: true, reason: 'not-a-git-repository' });\n        }\n        "+updateCheck;
 if(!text.includes(updateCheck)&&!text.includes('Skipping update for non-Git extension'))throw new Error('扩展更新处理接口已变化，无法安全应用 Android 非 Git 插件兼容补丁');
 if(!text.includes('Skipping update for non-Git extension'))await fs.writeFile(extensions,text.replace(updateCheck,updateGuard));
 const clientExtensions=path.join(root,'public/scripts/extensions.js');
 text=await fs.readFile(clientExtensions,'utf8');
 const responseAnchor='const data = await response.json();';
 const updateFunctionStart=text.indexOf('async function updateExtension(');
 const responseIndex=text.indexOf(responseAnchor,updateFunctionStart);
 if(updateFunctionStart<0||responseIndex<0)throw new Error('扩展更新客户端接口已变化，无法应用非 Git 插件提示');
 if(!text.slice(responseIndex,responseIndex+500).includes('if (data.skipped)')){
  const responseGuard=responseAnchor+"\n\n        if (data.skipped) {\n            if (!quiet) {\n                toastr.warning('This extension is local or has no Git repository, so it was skipped.');\n            }\n            return;\n        }";
  await fs.writeFile(clientExtensions,text.slice(0,responseIndex)+text.slice(responseIndex).replace(responseAnchor,responseGuard));
 }
 const server=path.join(root,'src/server-main.js');text=await fs.readFile(server,'utf8');
 if(!text.includes('installAndroidRoutes(app)')){
  if(!text.includes('function apply404Middleware() {'))throw new Error('新版本服务器接口已变化，需更新 APK 后再升级');
  text="import {installAndroidRoutes, trackAndroidRequests} from '../android-routes.mjs';\n"+text.replace('function apply404Middleware() {','function apply404Middleware() {\n    installAndroidRoutes(app);').replace('setupPrivateEndpoints(app);','app.use(trackAndroidRequests);\nsetupPrivateEndpoints(app);');
  await fs.writeFile(server,text);
 }
 await shareGlobalExtensions(assetRoot,assetRoot);
 if(path.resolve(root)!==path.resolve(assetRoot))await shareGlobalExtensions(root,assetRoot);
}
