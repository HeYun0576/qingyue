use crate::storage::{err,Result,TEXT_EXTS};
use serde_json::{json,Value};
use std::{path::{Path,PathBuf},io::ErrorKind,collections::HashSet};
use winreg::{enums::HKEY_CURRENT_USER,RegKey};
const ID:&str="QingYueLiteTauri.TextFile";
const APP:&str="QingYueLiteTauri";
const VERB:&str="QingYueLiteTauriOpen";
const CAP:&str=r"Software\QingYueLiteTauri\Capabilities";
fn set(key:&str,value:&str,data:&str)->Result<()>{let hk=RegKey::predef(HKEY_CURRENT_USER);let(k,_)=hk.create_subkey(key).map_err(err)?;k.set_value(value,&data).map_err(err)}
fn permitted(e:&str)->bool{!matches!(e,"bat"|"cmd"|"ps1")}
const VARIANTS:[(&str,&str,&str,&str);3]=[
 ("QingYueLiteTauri.TextFile","QingYueLiteTauri","QingYueLiteTauriOpen",r"Software\QingYueLiteTauri\Capabilities"),
 ("QingYueLite.TextFile","QingYueLite","QingYueLiteOpen",r"Software\QingYueLite\Capabilities"),
 ("QingYue.TextFile","QingYue","QingYueOpen",r"Software\QingYue\Capabilities")
];
fn owned_exe(name:&str)->bool{
 let name=name.to_ascii_lowercase();
 if ["qingyue.exe","qingyuelite.exe","qingyue-lite.exe","qingyuelitetauri.exe","qingyue-lite-tauri.exe","轻阅.exe","轻阅 lite.exe"].contains(&name.as_str()){return true}
 regex::Regex::new(r"^qingyue-(?:markdown|lite|lite-tauri)-[0-9][0-9a-z.+-]*-portable-(?:x64|arm64|ia32)\.exe$").unwrap().is_match(&name)
}
fn command_exe(command:&str)->Option<PathBuf>{
 let command=command.trim();
 let raw=if let Some(s)=command.strip_prefix('"'){s.split_once('"')?.0}else{let end=command.to_ascii_lowercase().find(".exe")?+4;&command[..end]};
 let path=PathBuf::from(raw);if !path.is_absolute()||!owned_exe(path.file_name()?.to_str()?){return None}Some(path)
}
fn dead_exe(path:&Path)->bool{
 // Access denial, a disconnected drive or a UNC share is not uninstall evidence.
 let Some(root)=path.ancestors().last()else{return false};
 if path.to_string_lossy().starts_with(r"\\")||!root.is_dir(){return false}
 matches!(std::fs::metadata(path),Err(e)if e.kind()==ErrorKind::NotFound)
}
fn refresh_shell(){
 #[link(name="shell32")]extern "system"{fn SHChangeNotify(event:i32,flags:u32,item1:*const std::ffi::c_void,item2:*const std::ffi::c_void);}
 unsafe{SHChangeNotify(0x08000000,0,std::ptr::null(),std::ptr::null());}
}
fn remove_value(hk:&RegKey,key:&str,value:&str)->usize{
 hk.open_subkey_with_flags(key,winreg::enums::KEY_WRITE).ok().map(|k|usize::from(k.delete_value(value).is_ok())).unwrap_or(0)
}
fn remove_key(hk:&RegKey,key:&str)->usize{usize::from(hk.delete_subkey_all(key).is_ok())}
fn read_command(hk:&RegKey,key:&str)->Option<String>{hk.open_subkey(format!(r"{key}\shell\open\command")).and_then(|k|k.get_value::<String,_>("")).ok()}
fn remove_explorer_history(hk:&RegKey,dead_names:&HashSet<String>,dead_ids:&HashSet<String>)->usize{
 let mut count=0;let base=r"Software\Microsoft\Windows\CurrentVersion\Explorer\FileExts";
 let extensions=hk.open_subkey(base).ok().map(|k|k.enum_keys().filter_map(std::result::Result::ok).collect::<Vec<_>>()).unwrap_or_default();
 for ext in extensions{
  let prefix=format!(r"{base}\{ext}");
  for id in dead_ids{count+=remove_value(hk,&format!(r"{prefix}\OpenWithProgids"),id);}
  let list=format!(r"{prefix}\OpenWithList");
  if let Ok(k)=hk.open_subkey_with_flags(&list,winreg::enums::KEY_READ|winreg::enums::KEY_WRITE){
   let entries=k.enum_values().filter_map(std::result::Result::ok).map(|(n,_)|n).collect::<Vec<_>>();
   let mut removed=HashSet::new();
   for key in entries{if key.len()==1&&k.get_value::<String,_>(&key).ok().is_some_and(|v|dead_names.contains(&v.to_ascii_lowercase()))&&k.delete_value(&key).is_ok(){removed.insert(key);count+=1;}}
   if let Ok(mru)=k.get_value::<String,_>("MRUList"){let next=mru.chars().filter(|c|!removed.contains(&c.to_string())).collect::<String>();if next!=mru{let _=k.set_value("MRUList",&next);}}
  }
 }
 count
}
fn remove_variant(hk:&RegKey,id:&str,app:&str,verb:&str,cap:&str)->usize{
 let mut n=remove_key(hk,&format!(r"Software\Classes\{id}"));
 n+=remove_key(hk,cap);n+=remove_value(hk,r"Software\RegisteredApplications",app);
 let classes=r"Software\Classes";
 let mut extensions=hk.open_subkey(classes).ok().map(|k|k.enum_keys().filter_map(std::result::Result::ok).filter(|e|e.starts_with('.')).collect::<HashSet<_>>()).unwrap_or_default();
 extensions.extend(TEXT_EXTS.iter().map(|e|format!(".{e}")));
 for ext in extensions{
  n+=remove_value(hk,&format!(r"{classes}\{ext}\OpenWithProgids"),id);
  n+=remove_key(hk,&format!(r"{classes}\SystemFileAssociations\{ext}\shell\{verb}"));
 }
 let shell_new=r"Software\Classes\.md\ShellNew";
 if hk.open_subkey(shell_new).and_then(|k|k.get_value::<String,_>("QingYueOwner")).ok().as_deref()==Some(id){
  for v in ["NullFile","ItemName","QingYueOwner"]{n+=remove_value(hk,shell_new,v);}
 }
 n
}
pub fn cleanup_stale()->Result<Value>{
 let hk=RegKey::predef(HKEY_CURRENT_USER);let mut count=0;
 let mut names=HashSet::new();let mut ids=HashSet::new();
 let base=r"Software\Classes\Applications";
 let entries=hk.open_subkey(base).ok().map(|k|k.enum_keys().filter_map(std::result::Result::ok).collect::<Vec<_>>()).unwrap_or_default();
 for name in entries.into_iter().filter(|n|owned_exe(n)){
  let key=format!(r"{base}\{name}");
  if let Some(path)=read_command(&hk,&key).as_deref().and_then(command_exe){
   if dead_exe(&path){count+=remove_key(&hk,&key);names.insert(name.to_ascii_lowercase());}
  }
 }
 for (id,app,verb,cap) in VARIANTS{
  let key=format!(r"Software\Classes\{id}");
  if let Some(path)=read_command(&hk,&key).as_deref().and_then(command_exe){
   if dead_exe(&path){count+=remove_variant(&hk,id,app,verb,cap);ids.insert(id.to_owned());if let Some(n)=path.file_name().and_then(|x|x.to_str()){names.insert(n.to_ascii_lowercase());}}
  }
 }
 // Check the merged classes view as well: never erase another live installation's history.
 let merged=RegKey::predef(winreg::enums::HKEY_CLASSES_ROOT);
 names.retain(|n|read_command(&merged,&format!(r"Applications\{n}")).as_deref().and_then(command_exe).is_none_or(|p|dead_exe(&p)));
 count+=remove_explorer_history(&hk,&names,&ids);
 if count>0{refresh_shell();}
 Ok(json!({"removed":count}))
}
// Only remove an old preview's Applications entry when both it and our own
// ProgID point to exactly the same legacy executable. Never touch Electron's
// QingYueLite.exe application entry or Windows' chosen default association.
fn legacy_application(command:&str)->Option<String>{
 let path=command.strip_prefix('"')?.strip_suffix("\" \"%1\"")?;
 let filename=Path::new(path).file_name()?.to_str()?;
 if ["QingYueLiteTauri.exe","qingyue-lite-tauri.exe"].iter().any(|n|n.eq_ignore_ascii_case(filename)){Some(filename.to_owned())}else{None}
}
fn remove_legacy_application(hk:&RegKey,previous:Option<&str>){
 let Some(command)=previous else{return};
 let Some(file)=legacy_application(command)else{return};
 let key=format!(r"Software\Classes\Applications\{file}");
 let existing=hk.open_subkey(format!(r"{key}\shell\open\command")).and_then(|k|k.get_value::<String,_>("")).ok();
 if existing.as_deref()==Some(command){let _=hk.delete_subkey_all(&key);}
}
fn prior_command(hk:&RegKey)->Option<String>{
 hk.open_subkey(format!(r"Software\Classes\{ID}\shell\open\command")).and_then(|k|k.get_value::<String,_>("")).ok()
}
pub fn status(exe:&Path)->Value{
 let hk=RegKey::predef(HKEY_CURRENT_USER);let cmd=hk.open_subkey(format!(r"Software\Classes\{ID}\shell\open\command")).and_then(|k|k.get_value::<String,_>("")).ok();
 json!({"registered":cmd.as_ref().is_some_and(|c|c==&format!("\"{}\" \"%1\"",exe.display())),"executablePath":exe})
}
pub fn register(exe:&Path)->Result<Value>{
 let hk=RegKey::predef(HKEY_CURRENT_USER);
 let previous=prior_command(&hk);
 let cmd=format!("\"{}\" \"%1\"",exe.display());let icon=format!("\"{}\",0",exe.display());let file=crate::storage::name(exe);
 let class=format!(r"Software\Classes\{ID}");let app=format!(r"Software\Classes\Applications\{file}");
 set(&class,"","轻阅 Lite 文档")?;set(&format!(r"{class}\DefaultIcon"),"",&icon)?;set(&format!(r"{class}\shell\open\command"),"",&cmd)?;
 set(&app,"FriendlyAppName","轻阅 Lite")?;set(&app,"ApplicationIcon",&icon)?;set(&format!(r"{app}\DefaultIcon"),"",&icon)?;set(&format!(r"{app}\shell\open\command"),"",&cmd)?;
 set(r"Software\RegisteredApplications",APP,CAP)?;set(CAP,"ApplicationName","轻阅 Lite")?;set(CAP,"ApplicationIcon",&icon)?;
 for e in TEXT_EXTS.iter().filter(|e|permitted(e)){let extension=format!(".{e}");set(&format!(r"Software\Classes\{extension}\OpenWithProgids"),ID,"")?;set(&format!(r"{app}\SupportedTypes"),&extension,"")?;set(&format!(r"{CAP}\FileAssociations"),&extension,ID)?;
 let key=format!(r"Software\Classes\SystemFileAssociations\{extension}\shell\{VERB}");set(&key,"","轻阅 Lite")?;set(&key,"Icon",&icon)?;set(&format!(r"{key}\command"),"",&cmd)?;}
 remove_legacy_application(&hk,previous.as_deref());refresh_shell();
 Ok(status(exe))
}
pub fn unregister(exe:&Path)->Result<Value>{
 let hk=RegKey::predef(HKEY_CURRENT_USER);let cmd=format!("\"{}\" \"%1\"",exe.display());
 let mut names=HashSet::new();let mut ids=HashSet::new();
 let previous=prior_command(&hk);
 // An older copy must not unregister a newer working copy.
 if previous.as_ref().is_some_and(|v|v.eq_ignore_ascii_case(&cmd)){
  remove_variant(&hk,ID,APP,VERB,CAP);ids.insert(ID.to_owned());
 }
 let file=crate::storage::name(exe);let key=format!(r"Software\Classes\Applications\{file}");
 if read_command(&hk,&key).is_some_and(|v|v.eq_ignore_ascii_case(&cmd)){remove_key(&hk,&key);names.insert(file.to_ascii_lowercase());}
 remove_explorer_history(&hk,&names,&ids);refresh_shell();Ok(status(exe))
}

#[cfg(test)]mod branding_tests{
 use super::*;
 #[test]fn only_old_native_preview_can_be_cleaned_up(){
  assert_eq!(legacy_application(r#""C:\Tools\QingYueLiteTauri.exe" "%1""#).as_deref(),Some("QingYueLiteTauri.exe"));
  assert_eq!(legacy_application(r#""C:\Tools\qingyue-lite-tauri.exe" "%1""#).as_deref(),Some("qingyue-lite-tauri.exe"));
  assert!(legacy_application(r#""C:\Tools\QingYueLite.exe" "%1""#).is_none());
  assert!(legacy_application(r#""C:\Tools\QingYue-Lite.exe" "%1""#).is_none());
  assert!(legacy_application(r#""C:\Tools\QingYueLiteTauri.exe" "%1" --extra"#).is_none());
 }
}

#[cfg(test)]mod stale_tests{
 use super::*;
 #[test]fn cleanup_only_recognizes_qingyue_executables(){
  assert!(owned_exe("QingYue-Lite-0.2.0-Portable-x64.exe"));
  assert!(owned_exe("QingYue-Lite.exe"));
  assert!(command_exe(r#""C:\Tools\QingYue-Lite.exe" "%1""#).is_some());
  assert!(command_exe(r#""C:\Tools\Notion.exe" "%1""#).is_none());
  assert!(!owned_exe("QingYue-suspicious.exe"));
 }
}
