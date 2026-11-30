use crate::storage::{err,Result,TEXT_EXTS};
use serde_json::{json,Value};
use std::path::Path;
use winreg::{enums::HKEY_CURRENT_USER,RegKey};
const ID:&str="QingYueLiteTauri.TextFile";
const APP:&str="QingYueLiteTauri";
const VERB:&str="QingYueLiteTauriOpen";
const CAP:&str=r"Software\QingYueLiteTauri\Capabilities";
fn set(key:&str,value:&str,data:&str)->Result<()>{let hk=RegKey::predef(HKEY_CURRENT_USER);let(k,_)=hk.create_subkey(key).map_err(err)?;k.set_value(value,&data).map_err(err)}
fn permitted(e:&str)->bool{!matches!(e,"bat"|"cmd"|"ps1")}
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
 set(&app,"FriendlyAppName","轻阅 Lite")?;set(&format!(r"{app}\shell\open\command"),"",&cmd)?;
 set(r"Software\RegisteredApplications",APP,CAP)?;set(CAP,"ApplicationName","轻阅 Lite")?;set(CAP,"ApplicationIcon",&icon)?;
 for e in TEXT_EXTS.iter().filter(|e|permitted(e)){let extension=format!(".{e}");set(&format!(r"Software\Classes\{extension}\OpenWithProgids"),ID,"")?;set(&format!(r"{app}\SupportedTypes"),&extension,"")?;set(&format!(r"{CAP}\FileAssociations"),&extension,ID)?;
 let key=format!(r"Software\Classes\SystemFileAssociations\{extension}\shell\{VERB}");set(&key,"","轻阅 Lite")?;set(&format!(r"{key}\command"),"",&cmd)?;}
 remove_legacy_application(&hk,previous.as_deref());
 Ok(status(exe))
}
pub fn unregister(exe:&Path)->Result<Value>{
 let hk=RegKey::predef(HKEY_CURRENT_USER);let previous=prior_command(&hk);remove_legacy_application(&hk,previous.as_deref());let _=hk.delete_subkey_all(format!(r"Software\Classes\{ID}"));let _=hk.delete_subkey_all(format!(r"Software\Classes\Applications\{}",crate::storage::name(exe)));let _=hk.delete_subkey_all(r"Software\QingYueLiteTauri");if let Ok(k)=hk.open_subkey_with_flags(r"Software\RegisteredApplications",winreg::enums::KEY_WRITE){let _=k.delete_value(APP);}
 for e in TEXT_EXTS.iter().filter(|e|permitted(e)){let extension=format!(".{e}");if let Ok(k)=hk.open_subkey_with_flags(format!(r"Software\Classes\{extension}\OpenWithProgids"),winreg::enums::KEY_WRITE){let _=k.delete_value(ID);}let _=hk.delete_subkey_all(format!(r"Software\Classes\SystemFileAssociations\{extension}\shell\{VERB}"));}
 Ok(status(exe))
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
