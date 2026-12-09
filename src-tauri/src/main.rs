#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod storage;
#[cfg(windows)]
mod registry;
#[cfg(not(windows))]
#[path="registry_stub.rs"]
mod registry;
use serde_json::{json,Value};
use base64::{Engine as _,engine::general_purpose::STANDARD};
use std::{collections::{HashSet,HashMap},fs,path::{Path,PathBuf},sync::{Arc,Mutex,atomic::{AtomicBool,Ordering}},time::Duration};
use tauri::{Emitter,Manager,WebviewUrl,WebviewWindowBuilder,WebviewWindow,WindowEvent,WebviewEvent,DragDropEvent};
use storage::{Result,err,MIB};
#[derive(Default)]struct Grants{files:HashSet<PathBuf>,folders:HashSet<PathBuf>,media_roots:HashSet<PathBuf>,writes:HashSet<PathBuf>}
struct Host{data:PathBuf,portable:bool,grants:Mutex<Grants>,pending:Mutex<Vec<String>>,ready:AtomicBool,close_allowed:AtomicBool,store_lock:Mutex<()>,prints:Mutex<HashMap<String,String>>}
type Shared=Arc<Host>;
fn startup_log(data:&Path,message:&str){
 use std::io::Write;
 let path=data.join("startup.log");
 if fs::metadata(&path).map(|m|m.len()>128*1024).unwrap_or(false){let _=fs::rename(&path,data.join("startup.previous.log"));}
 if let Ok(mut file)=fs::OpenOptions::new().create(true).append(true).open(&path){
  let text=message.replace(['\r','\n']," ");let _=writeln!(file,"{} {}",storage::stamp(),text.chars().take(1024).collect::<String>());
 }
}
#[cfg(feature="ci-smoke")]
fn smoke_enabled(host:&Host)->bool{
 std::env::var("QY_CI_SMOKE").as_deref()==Ok("1")&&host.data.parent().is_some_and(|p|p.join("qy-ci-fixture.marker").is_file())
}
#[cfg(feature="ci-smoke")]
fn smoke_context(host:&Host)->Result<Value>{
 if !smoke_enabled(host){return Err("CI fixture missing".into())}
 let parent=host.data.parent().ok_or("CI fixture directory missing")?;
 let root=storage::canonical(&parent.join("fixtures"))?;
 let fixture=allow_file(host,&root.join("demo.md"))?;
 let pdf=allow_write(host,&root.join("native-smoke.pdf"))?;
 let html=allow_write(host,&root.join("native-smoke.html"))?;
 let copy=allow_write(host,&root.join("native-smoke-copy.md"))?;
 Ok(json!({"fixture":fixture,"root":root,"pdf":pdf,"html":html,"copy":copy,"blockedImage":parent.join("blocked.png")}))
}

fn input(v:&Value)->Result<&str>{v.as_str().ok_or("参数必须是字符串".into())}
fn field<'a>(v:&'a Value,k:&str)->Result<&'a str>{v[k].as_str().ok_or_else(||format!("缺少 {k}"))}
fn absolute(p:&str)->Result<PathBuf>{let p=PathBuf::from(p);if !p.is_absolute(){return Err("路径必须为绝对路径".into())}Ok(p)}
fn allow_file(host:&Host,p:&Path)->Result<PathBuf>{let p=storage::canonical(p)?;if !p.is_file(){return Err("不是文件".into())}let mut g=host.grants.lock().map_err(err)?;g.files.insert(p.clone());if storage::is_md(&p){if let Some(d)=p.parent(){g.media_roots.insert(d.to_owned());}}Ok(p)}
fn allow_folder(host:&Host,p:&Path)->Result<PathBuf>{let p=storage::canonical(p)?;if !p.is_dir(){return Err("不是目录".into())}host.grants.lock().map_err(err)?.folders.insert(p.clone());Ok(p)}
fn allowed_file(host:&Host,p:&str,media_only:bool)->Result<PathBuf>{let p=storage::canonical(&absolute(p)?)?;let g=host.grants.lock().map_err(err)?;if !p.is_file()||media_only&&!storage::media(&p){return Err("文件类型或路径无效".into())}
 let ok=g.files.contains(&p)||g.folders.iter().any(|d|p.starts_with(d))||(media_only||storage::supported(&p))&&g.media_roots.iter().any(|d|p.starts_with(d));
 if !ok{return Err("文件未授权，请通过打开文件或文件夹选择".into())}Ok(p)}
fn allowed_folder(host:&Host,p:&str)->Result<PathBuf>{let p=storage::canonical(&absolute(p)?)?;if host.grants.lock().map_err(err)?.folders.contains(&p){Ok(p)}else{Err("请先选择文件夹".into())}}
fn allow_write(host:&Host,p:&Path)->Result<PathBuf>{let parent=storage::canonical(p.parent().ok_or("缺少目录")?)?;let out=parent.join(p.file_name().ok_or("缺少文件名")?);if out.exists()&&storage::canonical(&out)?!=out{return Err("拒绝写入链接路径".into())}host.grants.lock().map_err(err)?.writes.insert(out.clone());Ok(out)}
fn allowed_write(host:&Host,p:&str)->Result<PathBuf>{let raw=absolute(p)?;let parent=storage::canonical(raw.parent().ok_or("缺少目录")?)?;let p=parent.join(raw.file_name().ok_or("缺少文件名")?);if p.exists()&&storage::canonical(&p)?!=p{return Err("拒绝写入链接路径".into())}let g=host.grants.lock().map_err(err)?;if g.writes.contains(&p)||g.files.contains(&p)&&storage::supported(&p){Ok(p)}else{Err("请先通过保存对话框授权目标".into())}}
fn remember_grants(host:&Host){if let Ok(g)=host.grants.lock(){let v=json!({"files":g.files.iter().filter(|p|storage::supported(p)).take(2000).collect::<Vec<_>>(),"folders":g.folders.iter().take(100).collect::<Vec<_>>()});if let Ok(b)=serde_json::to_vec(&v){let _=storage::atomic(&host.data.join("grants.json"),&b);}}}
fn restore_grants(host:&Host){
 let Ok(b)=storage::read_limit(&host.data.join("grants.json"),MIB)else{return};
 let Ok(v)=serde_json::from_slice::<Value>(&b)else{return};
 let Ok(mut grants)=host.grants.lock()else{return};
 // Stored paths were canonical at grant time. Actual IO still canonicalizes and checks authorization.
 if let Some(files)=v["files"].as_array(){for item in files.iter().take(2000){if let Some(p)=item.as_str(){let p=PathBuf::from(p);if p.is_absolute()&&storage::supported(&p){if storage::is_md(&p){if let Some(dir)=p.parent(){grants.media_roots.insert(dir.to_owned());}}grants.files.insert(p);}}}}
 if let Some(folders)=v["folders"].as_array(){for item in folders.iter().take(100){if let Some(p)=item.as_str(){let p=PathBuf::from(p);if p.is_absolute(){grants.folders.insert(p);}}}}
}
// Recovery JSON is renderer-writable; it must not create native filesystem grants.
fn filter_session_grants(host:&Host,v:&mut Value){
 if let Some(p)=v["projectRoot"].as_str(){if allowed_folder(host,p).is_err(){v["projectRoot"]=Value::Null;v["projectOpen"]=json!(false);}}
 if let Some(tabs)=v["tabs"].as_array_mut(){for t in tabs.iter_mut().take(200){
  if let Some(p)=t["path"].as_str(){if allowed_file(host,p,false).is_err()&&t["content"].is_string(){t["path"]=Value::Null;t["dirty"]=json!(true);t["diskVersion"]=Value::Null;}}
 }}
}
fn queue_args(host:&Host,args:impl Iterator<Item=String>,cwd:&Path)->Vec<String>{args.filter(|s|!s.starts_with('-')).map(|s|if let Some(rest)=s.strip_prefix("file://"){let raw=rest.trim_start_matches("localhost");percent_encoding::percent_decode_str(raw).decode_utf8().map(|d|d.into_owned()).unwrap_or_else(|_|raw.to_owned())}else{s}).filter_map(|s|{let p=PathBuf::from(s);let p=if p.is_absolute(){p}else{cwd.join(p)};if !storage::supported(&p){return None}allow_file(host,&p).ok().map(|x|x.to_string_lossy().into_owned())}).collect()}
fn open_url(url:&str)->Result<()>{if !["https://","http://","mailto:"].iter().any(|prefix|url.starts_with(prefix)){return Err("仅允许 HTTP(S) 或邮件链接".into())}open::that_detached(url).map_err(err)}
fn info(host:&Host)->Value{let exe=std::env::current_exe().unwrap_or_default();json!({"version":env!("CARGO_PKG_VERSION"),"packaged":!cfg!(debug_assertions),"executablePath":exe,"portable":host.portable,"updateCapable":false,"updateChannel":"lite","installationDirectory":exe.parent(),"userDataDirectory":host.data})}
fn import_legacy(host:&Host)->Result<Value>{
 let Some(source)=rfd::FileDialog::new().set_title("选择旧 QingYueLite-Data 文件夹").pick_folder()else{return Ok(json!(false))};
 let source=storage::canonical(&source)?;
 if source.file_name().and_then(|x|x.to_str())!=Some("QingYueLite-Data"){return Err("请选择旧 QingYueLite-Data 文件夹".into())}
 let _guard=host.store_lock.lock().map_err(err)?;
 let has_content=|v:&Value|v["tabs"].as_array().is_some_and(|a|a.iter().any(|t|t["path"].is_string()||t["dirty"].as_bool()==Some(true)||t["content"].as_str().is_some_and(|s|!s.is_empty())));
 if has_content(&storage::load_session(&host.data,false)?)||has_content(&storage::load_session(&host.data,true)?)||fs::read_dir(host.data.join("history")).ok().is_some_and(|mut entries|entries.next().is_some()){return Err("新版本已有文档恢复或历史，请备份后使用空白数据目录导入".into())}
 let staging=tempfile::tempdir_in(&host.data).map_err(err)?;let mut total=0u64;
 fn copy(source:&Path,target:&Path,root:&Path,total:&mut u64,depth:usize)->Result<()>{
 if depth>4{return Err("旧版数据目录结构异常".into())}if !source.exists(){return Ok(())}let meta=fs::symlink_metadata(source).map_err(err)?;if meta.file_type().is_symlink()||!storage::canonical(source)?.starts_with(root){return Err("旧版数据含链接，拒绝导入".into())}
 if meta.is_dir(){fs::create_dir_all(target).map_err(err)?;for e in fs::read_dir(source).map_err(err)?{let e=e.map_err(err)?;copy(&e.path(),&target.join(e.file_name()),root,total,depth+1)?;}}else if meta.is_file()&&matches!(storage::ext(source).as_str(),"json"|"uri"){*total+=meta.len();if *total>256*MIB as u64{return Err("旧版恢复数据超过 256 MiB".into())}storage::atomic(target,&storage::read_limit(source,20*MIB)? )?;}Ok(())}
 for n in ["recovery","history"]{copy(&source.join(n),&staging.path().join(n),&source,&mut total,0)?;}
 let staged=staging.path().join("recovery");
 if staged.join("session.json").exists(){
  // Keep the imported working session in the archive slot so the renderer's
  // already-running empty session autosave cannot erase imported documents.
  if staged.join("previous-session.json").exists(){fs::rename(staged.join("previous-session.json"),staged.join("legacy-previous-session.json")).map_err(err)?;}
  fs::rename(staged.join("session.json"),staged.join("previous-session.json")).map_err(err)?;
 }
 if !staged.exists()&&!staging.path().join("history").exists(){return Err("所选目录没有可导入的恢复或历史数据".into())}
 let mut moved:Vec<(PathBuf,PathBuf)>=vec![];
 for n in ["recovery","history"]{let p=staging.path().join(n);if !p.exists(){continue}let dst=host.data.join(n);let backup=staging.path().join(format!("original-{n}"));
  if dst.exists(){fs::rename(&dst,&backup).map_err(err)?;}
  if let Err(e)=fs::rename(&p,&dst){if backup.exists(){let _=fs::rename(&backup,&dst);}for (d,b) in moved.into_iter().rev(){let _=fs::remove_dir_all(&d);if b.exists(){let _=fs::rename(b,d);}}return Err(err(e))}
  moved.push((dst,backup));
 }
 Ok(json!(true))
}
fn sync_command(host:&Host,op:&str,p:Value)->Result<Value>{
 match op{
 "open_dialog"=>{let Some(path)=rfd::FileDialog::new().set_title("打开文件").pick_file()else{return Ok(Value::Null)};let path=allow_file(host,&path)?;remember_grants(host);Ok(json!(path))}
 "folder_dialog"=>{let Some(path)=rfd::FileDialog::new().set_title("打开文件夹").pick_folder()else{return Ok(Value::Null)};let path=allow_folder(host,&path)?;remember_grants(host);Ok(json!(path))}
 "save_dialog"=>{let suggested=Path::new(input(&p)?);let mut dialog=rfd::FileDialog::new().set_title("保存 / 另存为").set_file_name(storage::name(suggested));let extension=storage::ext(suggested);if !extension.is_empty(){dialog=dialog.add_filter(extension.to_uppercase(),&[extension.as_str()]);}let Some(path)=dialog.save_file()else{return Ok(Value::Null)};Ok(json!(allow_write(host,&path)?))}
 "read_file"=>{let path=allowed_file(host,input(&p)?,false)?;if !storage::supported(&path){return Err("Lite 仅支持文本文件".into())}let before=storage::metadata(&path)?;let bytes=storage::read_limit(&path,32*MIB)?;let after=storage::metadata(&path)?;if before["modifiedAt"]!=after["modifiedAt"]||after["size"].as_u64()!=Some(bytes.len() as u64){return Err("文件读取期间已变化，请重试".into())}let(content,encoding)=storage::decode(&bytes)?;let large=if storage::is_md(&path){storage::split_assets(&content).0.len()>8*MIB}else{content.len()>8*MIB};let path=allow_file(host,&path)?;let mut v=after;v["path"]=json!(path);v["content"]=json!(content);v["encoding"]=json!(encoding);v["largeMode"]=json!(large);v["revision"]=json!(storage::revision(&bytes));Ok(v)}
 "write_file"|"export_html"=>{let path=allowed_write(host,field(&p,"path")?)?;let text=field(&p,if op=="write_file"{"content"}else{"html"})?;if text.len()>64*MIB{return Err("文档保存容量超限".into())}let bytes=storage::encode(text,p["encoding"].as_str().unwrap_or("utf8"));let expected=if p.get("expectedRevision").is_some(){Some(p["expectedRevision"].as_str().ok_or("QY_FILE_CONFLICT：无效文件版本")?)}else{None};{let _g=host.store_lock.lock().map_err(err)?;storage::atomic_checked(&path,&bytes,expected)?;}if storage::supported(&path){let _=allow_file(host,&path);remember_grants(host);}let mut v=storage::metadata(&path)?;v["revision"]=json!(storage::revision(&bytes));Ok(v)}
 "stat_file"=>storage::metadata(&allowed_file(host,input(&p)?,false)?),
 "read_binary"=>Ok(json!(STANDARD.encode(storage::read_limit(&allowed_file(host,input(&p)?,true)?,24*MIB)?))),
 "read_local_image"=>{
  let path=allowed_file(host,input(&p)?,true)?;
  let mime=match storage::ext(&path).as_str(){"png"=>"image/png","jpg"|"jpeg"=>"image/jpeg","gif"=>"image/gif","webp"=>"image/webp","bmp"=>"image/bmp","svg"=>"image/svg+xml","ico"=>"image/x-icon","avif"=>"image/avif",_=>return Err("不是受支持的图片".into())};
  let bytes=storage::read_limit(&path,24*MIB)?;
  Ok(json!(format!("data:{mime};base64,{}",STANDARD.encode(bytes))))
 }
 "write_binary"=>{let path=allowed_write(host,field(&p,"path")?)?;let encoded=field(&p,"data")?;if encoded.len()>44*MIB{return Err("图片导出容量超限".into())}let data=STANDARD.decode(encoded).map_err(err)?;if data.len()>32*MIB{return Err("图片导出容量超限".into())}storage::atomic(&path,&data)?;storage::metadata(&path)}
 "read_document_image"=>{let doc=allowed_file(host,field(&p,"documentPath")?,false)?;let root=doc.parent().ok_or("文档目录无效")?;let reference=percent_encoding::percent_decode_str(field(&p,"reference")?).decode_utf8().map_err(err)?;let candidate=Path::new(reference.as_ref());if candidate.is_absolute()||!reference.contains(".assets"){return Err("仅迁移相对 .assets 图片".into())}let actual=storage::canonical(&root.join(candidate))?;if !actual.starts_with(root)||!matches!(storage::ext(&actual).as_str(),"png"|"jpg"|"jpeg"|"webp"|"gif"|"bmp"|"svg"){return Err("图片路径无效".into())}Ok(json!(STANDARD.encode(storage::read_limit(&actual,6*MIB)?)))}
 "attach_file"=>{let source=allowed_file(host,field(&p,"source")?,false)?;let doc=allowed_file(host,field(&p,"documentPath")?,false)?;let root=doc.parent().ok_or("文档目录无效")?;let directory=root.join(format!("{}.assets",doc.file_stem().unwrap_or_default().to_string_lossy()));fs::create_dir_all(&directory).map_err(err)?;if !storage::canonical(&directory)?.starts_with(root){return Err("附件目录不安全".into())}let mut dest=directory.join(storage::name(&source));let mut index=2;while dest.exists(){dest=directory.join(format!("{}-{}.{}",source.file_stem().unwrap_or_default().to_string_lossy(),index,storage::ext(&source)));index+=1;if index>10000{return Err("附件同名过多".into())}}storage::atomic(&dest,&storage::read_limit(&source,128*MIB)?)?;Ok(json!({"path":dest,"name":storage::name(&dest),"relative":dest.strip_prefix(root).map_err(err)?}))}
 "load_tree"=>{let root=allowed_folder(host,input(&p)?)?;let items=storage::walk(&root,5000)?;Ok(json!({"root":root,"truncated":items.len()>=5000,"items":items}))}
 "search_folder"=>storage::search(&allowed_folder(host,field(&p,"root")?)?,field(&p,"query")?,p["matchCase"].as_bool().unwrap_or(false)),
 "replace_folder"=>{let root=allowed_folder(host,field(&p,"root")?)?;let _g=host.store_lock.lock().map_err(err)?;storage::replace(&root,field(&p,"search")?,field(&p,"replacement")?,p["matchCase"].as_bool().unwrap_or(false))},
 "save_session"=>{let _g=host.store_lock.lock().map_err(err)?;let result=storage::save_session(&host.data,p)?;remember_grants(host);Ok(result)}
 "load_session"|"load_archived_session"=>{let _g=host.store_lock.lock().map_err(err)?;let mut v=storage::load_session(&host.data,op=="load_archived_session")?;filter_session_grants(host,&mut v);Ok(v)}
 "archive_session"=>{let _g=host.store_lock.lock().map_err(err)?;storage::archive_session(&host.data)}
 "save_history"=>{let _g=host.store_lock.lock().map_err(err)?;storage::save_history(&host.data,p)}
 "list_history"=>{let _g=host.store_lock.lock().map_err(err)?;Ok(storage::list_history(&host.data,input(&p)?))}
 "read_history"=>{let _g=host.store_lock.lock().map_err(err)?;storage::read_history(&host.data,field(&p,"identity")?,field(&p,"file")?)}
 "import_legacy"=>import_legacy(host),
 "app_info"=>Ok(info(host)),
 "update_state"=>Ok(json!({"status":"idle","supported":false,"channel":"lite","version":null,"percent":0,"transferred":0,"total":0,"message":"预览版仅支持手动更新","installDirectory":std::env::current_exe().ok().and_then(|p|p.parent().map(Path::to_path_buf))})),
 "open_external"=>{open_url(input(&p)?)?;Ok(Value::Null)}
 "reveal_file"=>{let path=allowed_file(host,input(&p)?,false)?;if cfg!(windows){std::process::Command::new("explorer.exe").arg(format!("/select,{}",path.display())).spawn().map_err(err)?;}else{std::process::Command::new("open").arg("-R").arg(&path).spawn().map_err(err)?;}Ok(Value::Null)}
 "default_apps"=>{if cfg!(windows){open::that_detached("ms-settings:defaultapps").map_err(err)?;Ok(Value::Null)}else{let _child=std::process::Command::new("open").arg("x-apple.systempreferences:general").spawn().map_err(err)?;Ok(Value::Null)}}
 "association_cleanup"=>registry::cleanup_stale(),
 "association_status"=>Ok(registry::status(&std::env::current_exe().map_err(err)?)),
 "association_register"=>registry::register(&std::env::current_exe().map_err(err)?),
 "association_unregister"=>registry::unregister(&std::env::current_exe().map_err(err)?),
 _=>Err(format!("不支持的操作：{op}"))
 }
}
#[tauri::command]
async fn qingyue_command(window:WebviewWindow,app:tauri::AppHandle,host:tauri::State<'_,Shared>,op:String,payload:Value)->Result<Value>{
 if window.label()!="main"{return Err("仅主窗口可调用".into())}
 let host=host.inner().clone();
 match op.as_str(){
 "startup_files"=>Ok(json!(std::mem::take(&mut *host.pending.lock().map_err(err)?))),
 "renderer_ready"=>{let mut pending=host.pending.lock().map_err(err)?;host.ready.store(true,Ordering::SeqCst);startup_log(&host.data,"renderer-ipc-ready");Ok(json!(std::mem::take(&mut *pending)))}
 "frontend_first_document"=>{startup_log(&host.data,if payload.as_bool()==Some(true){"first-document-visible"}else{"first-document-empty"});Ok(Value::Null)}
 "frontend_ready"=>{startup_log(&host.data,if payload.as_bool()==Some(true){"frontend-ready opened=true"}else{"frontend-ready opened=false"});Ok(Value::Null)}
 "frontend_failed"=>{startup_log(&host.data,"frontend-startup-failed");Ok(Value::Null)}
 #[cfg(feature="ci-smoke")]
 "ci_smoke_context"=>smoke_context(&host),
 #[cfg(feature="ci-smoke")]
 "ci_smoke_window"=>{
  if !smoke_enabled(&host){return Err("CI fixture missing".into())}
  if let (Some(w),Some(h))=(payload["width"].as_f64(),payload["height"].as_f64()){
   if !(900.0..=1600.0).contains(&w)||!(600.0..=1000.0).contains(&h){return Err("CI viewport out of range".into())}
   window.set_size(tauri::LogicalSize::new(w,h)).map_err(err)?;
  }
  Ok(json!({"title":window.title().map_err(err)?}))
 },
 #[cfg(feature="ci-smoke")]
 "ci_smoke_allow_folder"=>{
  if !smoke_enabled(&host){return Err("CI fixture missing".into())}
  let root=host.data.parent().ok_or("CI fixture directory missing")?.join("fixtures");
  allow_folder(&host,&root)?;Ok(Value::Null)
 },
 #[cfg(feature="ci-smoke")]
 "ci_smoke_report"=>{
  if !smoke_enabled(&host){return Err("CI fixture missing".into())}
  let bytes=serde_json::to_vec(&payload).map_err(err)?;if bytes.len()>65536{return Err("CI report too large".into())}
  storage::atomic(&host.data.join("ci-smoke-report.json"),&bytes)?;
  startup_log(&host.data,if payload["ok"].as_bool()==Some(true){"ci-smoke-passed"}else{"ci-smoke-failed"});Ok(Value::Null)
 }
 "set_dirty"=>Ok(Value::Null),
 "close_response"=>{if payload.as_bool()==Some(true){host.close_allowed.store(true,Ordering::SeqCst);window.close().map_err(err)?;}Ok(Value::Null)}
 "set_fullscreen"=>{let value=payload.as_bool().unwrap_or(false);window.set_fullscreen(value).map_err(err)?;let _=window.emit("qy-fullscreen",value);Ok(Value::Null)}
 "get_fullscreen"=>Ok(json!(window.is_fullscreen().map_err(err)?)),
 "export_pdf"=>print_pdf(app,host,payload).await,
 _=>tauri::async_runtime::spawn_blocking(move||sync_command(&host,&op,payload)).await.map_err(err)?
 }
}
async fn print_pdf(app:tauri::AppHandle,host:Shared,p:Value)->Result<Value>{
 use tauri::webview::PageLoadEvent;
 let destination=allowed_write(&host,field(&p,"path")?)?;
 if storage::ext(&destination)!="pdf"{return Err("PDF 目标扩展名无效".into())}let html=field(&p,"html")?;if html.len()>64*MIB{return Err("导出内容过大".into())}
 let token=format!("{}-{}",storage::stamp(),std::process::id());let label=format!("print-{token}");
 let temporary=host.data.join(format!("print-{token}.pdf"));
 host.prints.lock().map_err(err)?.insert(token.clone(),html.replace("loading=\"lazy\"","loading=\"eager\""));
 let url=if cfg!(target_os="macos"){format!("qy-print://localhost/{token}")}else{format!("https://qy-print.localhost/{token}")};
 let (tx,rx)=tokio::sync::oneshot::channel::<Result<()>>();let tx=Arc::new(Mutex::new(Some(tx)));let callback_tx=tx.clone();let output=temporary.clone();
 let print_window=WebviewWindowBuilder::new(&app,&label,WebviewUrl::External(url.parse().map_err(err)?))
  .visible(false).title("QingYue PDF export").use_https_scheme(true).data_directory(host.data.join("WebView2"))
  .on_navigation(move|u|u.as_str()==url)
  .on_page_load(move|w,event|{
   if event.event()!=PageLoadEvent::Finished{return}
   let Ok(mut slot)=callback_tx.lock()else{return};let Some(tx)=slot.take()else{return};drop(slot);
   let tx=Arc::new(Mutex::new(Some(tx)));let out=output.clone();
   let scheduled=dispatch_pdf(&w,&out,tx.clone());
   if let Err(e)=scheduled{eprintln!("PDF dispatch failed: {e}");pdf_done(&tx,Err(e));}
  }).build().map_err(err)?;
 let result=tokio::time::timeout(Duration::from_secs(45),rx).await.map_err(|_|"PDF 导出超时".to_owned()).and_then(|r|r.map_err(err)).and_then(|r|r);
 let _=print_window.destroy();host.prints.lock().map_err(err)?.remove(&token);
 let result=result.and_then(|_|{let bytes=storage::read_limit(&temporary,128*MIB)?;if !bytes.starts_with(b"%PDF"){return Err("PDF 内容无效".into())}storage::atomic(&destination,&bytes)?;storage::metadata(&destination)});
 let _=fs::remove_file(temporary);result
}
type PdfTx=Arc<Mutex<Option<tokio::sync::oneshot::Sender<Result<()>>>>>;
fn pdf_done(tx:&PdfTx,r:Result<()>){if let Ok(mut slot)=tx.lock(){if let Some(t)=slot.take(){let _=t.send(r);}}}
#[cfg(windows)]
fn dispatch_pdf(w:&WebviewWindow,out:&Path,tx:PdfTx)->std::result::Result<(),String>{
 use webview2_com::{Microsoft::Web::WebView2::Win32::{ICoreWebView2_7,ICoreWebView2Environment6},PrintToPdfCompletedHandler};
 use windows_core::{Interface,PCWSTR};
 let out=out.to_path_buf();
 w.with_webview(move|platform|{
  let run=||->std::result::Result<(),windows_core::Error>{unsafe{
   let view:ICoreWebView2_7=platform.controller().CoreWebView2()?.cast()?;
   let env:ICoreWebView2Environment6=platform.environment().cast()?;
   let settings=env.CreatePrintSettings()?;
   settings.SetShouldPrintBackgrounds(true)?;
   settings.SetShouldPrintHeaderAndFooter(false)?;
   settings.SetPageWidth(8.2677)?;settings.SetPageHeight(11.6929)?;
   let wide:Vec<u16>=out.to_string_lossy().encode_utf16().chain(std::iter::once(0)).collect();
   let callback_tx=tx.clone();let callback=PrintToPdfCompletedHandler::create(Box::new(move|error,success|{
    pdf_done(&callback_tx,error.map_err(err).and_then(|_|if success{Ok(())}else{Err("WebView2 PDF 打印失败".into())}));Ok(())
   }));
   view.PrintToPdf(PCWSTR(wide.as_ptr()),&settings,&callback)?;
   Ok(())
  }};
  if let Err(e)=run(){pdf_done(&tx,Err(err(e)));}
 }).map_err(|e|e.to_string())
}
#[cfg(target_os="macos")]
fn dispatch_pdf(w:&WebviewWindow,out:&Path,tx:PdfTx)->std::result::Result<(),String>{
 use objc2_foundation::{NSData,NSError};
 use objc2_web_kit::WKWebView;
 let out=out.to_path_buf();
 w.with_webview(move|platform|{
  unsafe{
   let view=&*(platform.inner() as *mut WKWebView);
   let block=block2::RcBlock::new(move|data:*mut NSData,error:*mut NSError|{
    if !error.is_null(){
     let desc=(*error).localizedDescription();
     pdf_done(&tx,Err(format!("WKWebView PDF export failed: {desc}")));
    }else if data.is_null(){
     pdf_done(&tx,Err("WKWebView PDF export returned empty data".into()));
    }else{
     let bytes=(*data).to_vec();
     pdf_done(&tx,std::fs::write(&out,bytes).map_err(|e|format!("PDF write failed: {e}")));
    }
   });
   view.createPDFWithConfiguration_completionHandler(None,&block);
  }
 }).map_err(|e|e.to_string())
}
#[cfg(not(any(windows,target_os="macos")))]
fn dispatch_pdf(_w:&WebviewWindow,_out:&Path,_tx:PdfTx)->std::result::Result<(),String>{Err("当前平台暂不支持 PDF 导出".into())}
fn media_response(host:&Host,request:tauri::http::Request<Vec<u8>>)->tauri::http::Response<Vec<u8>>{
 use tauri::http::Response;
 let run=||->Result<tauri::http::Response<Vec<u8>>>{
  if !matches!(request.method().as_str(),"GET"|"HEAD"){return Err("Method".into())}
  let raw=percent_encoding::percent_decode_str(request.uri().path().trim_start_matches('/')).decode_utf8().map_err(err)?;
  let path=allowed_file(host,&raw,true)?;use std::io::{Read,Seek,SeekFrom};let mut file=fs::File::open(&path).map_err(err)?;let size=file.metadata().map_err(err)?.len() as usize;if size>128*MIB{return Err("Media too large".into())}let mime=mime_guess::from_path(&path).first_or_octet_stream().to_string();
  let origin=request.headers().get("origin").and_then(|h|h.to_str().ok()).filter(|o|o.starts_with("tauri://")||o.starts_with("http://")||o.starts_with("https://")).map(str::to_owned).unwrap_or_else(||"https://tauri.localhost".to_owned());
  let mut builder=Response::builder().header("Content-Type",mime).header("Access-Control-Allow-Origin",origin).header("X-Content-Type-Options","nosniff").header("Content-Security-Policy","default-src 'none'; style-src 'unsafe-inline'").header("Accept-Ranges","bytes");
  let body=if let Some(range)=request.headers().get("range").and_then(|x|x.to_str().ok()).and_then(|x|x.strip_prefix("bytes=")){
   let(a,b)=range.split_once('-').ok_or("Invalid range")?;let start=a.parse::<usize>().map_err(err)?;let end=if b.is_empty(){size.saturating_sub(1)}else{b.parse::<usize>().map_err(err)?.min(size.saturating_sub(1))};if start>=size||end<start{return Ok(Response::builder().status(416).header("Content-Range",format!("bytes */{size}")).body(vec![]).unwrap())}builder=builder.status(206).header("Content-Range",format!("bytes {start}-{end}/{size}")).header("Content-Length",end-start+1);
   if request.method().as_str()=="HEAD"{vec![]}else{file.seek(SeekFrom::Start(start as u64)).map_err(err)?;let mut chunk=vec![0;end-start+1];file.read_exact(&mut chunk).map_err(err)?;chunk}
  }else{builder=builder.header("Content-Length",size);if request.method().as_str()=="HEAD"{vec![]}else{let mut bytes=Vec::with_capacity(size);file.read_to_end(&mut bytes).map_err(err)?;bytes}};
  builder.body(if request.method().as_str()=="HEAD"{vec![]}else{body}).map_err(err)
 };
 run().unwrap_or_else(|_|Response::builder().status(404).body(vec![]).unwrap())
}
fn main(){
 let exe=std::env::current_exe().expect("executable path");
 let arg=std::env::args().nth(1).unwrap_or_default();
 // Headless, current-user-only installer operations; do not launch WebView or
 // touch document recovery, and do not change the user's protected UserChoice.
 if arg=="--qy-install-associations"||arg=="--qy-uninstall-associations"{
  let result=if arg=="--qy-install-associations"{registry::cleanup_stale().and_then(|_|registry::register(&exe))}else{registry::unregister(&exe).and_then(|_|registry::cleanup_stale())};
  std::process::exit(if result.is_ok(){0}else{1});
 }
 let cwd=std::env::current_dir().unwrap_or_default();
 let portable=exe.parent().is_some_and(|p|p.join("QingYue-Portable.txt").is_file());
 let data=if portable{exe.parent().unwrap().join("QingYueLite-Tauri-Data")}else if cfg!(windows){PathBuf::from(std::env::var_os("APPDATA").expect("APPDATA")).join("QingYueLite-Tauri-Data")}else{let home=PathBuf::from(std::env::var_os("HOME").expect("home directory"));if cfg!(target_os="macos"){home.join("Library/Application Support").join("QingYueLite-Tauri-Data")}else{home.join(".local/share").join("qingyue-lite-tauri")}};
 fs::create_dir_all(data.join("WebView2")).expect("create application data directory");
 let panic_data=data.clone();
 let previous_hook=std::panic::take_hook();
 std::panic::set_hook(Box::new(move|info|{startup_log(&panic_data,&format!("native-panic: {info}"));previous_hook(info);}));
 startup_log(&data,"native-start");
 if cfg!(windows){match tauri::webview_version(){Ok(v)=>startup_log(&data,&format!("webview2-version: {v}")),Err(e)=>startup_log(&data,&format!("webview2-version-unavailable: {e}"))}}
 let host=Arc::new(Host{data,portable,grants:Mutex::new(Grants::default()),pending:Mutex::new(vec![]),ready:AtomicBool::new(false),close_allowed:AtomicBool::new(false),store_lock:Mutex::new(()),prints:Mutex::new(HashMap::new())});
 restore_grants(&host);
 *host.pending.lock().unwrap()=queue_args(&host,std::env::args().skip(1),&cwd);remember_grants(&host);
 let initial=host.clone();let media=host.clone();let print=host.clone();
 let result=tauri::Builder::default()
  .plugin(tauri_plugin_single_instance::init(|app,args,cwd|{
   let host=app.state::<Shared>();let files=queue_args(&host,args.into_iter().skip(1),Path::new(&cwd));
   if let Some(window)=app.get_webview_window("main"){let _=window.show();let _=window.unminimize();let _=window.set_focus();let mut pending=host.pending.lock().unwrap();if host.ready.load(Ordering::SeqCst){let _=window.emit("qy-open-files",files);}else{pending.extend(files);}}
  }))
  .manage(host.clone())
  .register_uri_scheme_protocol("qy-media",move|_,request|media_response(&media,request))
  .register_uri_scheme_protocol("qy-print",move|_,request|{
   let token=request.uri().path().trim_start_matches('/');let html=print.prints.lock().ok().and_then(|p|p.get(token).cloned());
   tauri::http::Response::builder().status(if html.is_some(){200}else{404}).header("Content-Type","text/html; charset=utf-8").header("Content-Security-Policy","default-src 'none'; img-src data: https: http:; media-src data:; style-src 'unsafe-inline'; font-src data:; script-src 'none'; form-action 'none'; object-src 'none'; base-uri 'none'").body(html.unwrap_or_default().into_bytes()).unwrap()
  })
  .invoke_handler(tauri::generate_handler![qingyue_command])
  .setup(move|app|{
   let geometry=storage::read_limit(&initial.data.join("window-state.json"),65536).ok().and_then(|b|serde_json::from_slice::<Value>(&b).ok()).unwrap_or(Value::Null);
   let width=geometry["width"].as_f64().unwrap_or(1440.0).clamp(900.0,3840.0);
   let height=geometry["height"].as_f64().unwrap_or(900.0).clamp(600.0,2160.0);
   startup_log(&initial.data,"window-creating");
   let log_data=initial.data.clone();
   let load_data=initial.data.clone();
   WebviewWindowBuilder::new(app,"main",WebviewUrl::App("index.html".into()))
    .title("轻阅 Lite").inner_size(width,height).min_inner_size(900.0,600.0).maximized(geometry["maximized"].as_bool().unwrap_or(false)).use_https_scheme(true).data_directory(initial.data.join("WebView2"))
    .on_navigation(move|url|{
      let allowed=(url.scheme()=="tauri"&&url.host_str()==Some("localhost"))||(url.scheme()=="https"&&url.host_str()==Some("tauri.localhost"))||(cfg!(debug_assertions)&&url.scheme()=="http"&&url.host_str()==Some("127.0.0.1")&&url.port()==Some(5173));
      if !allowed{startup_log(&log_data,&format!("blocked-navigation: {}://{}",url.scheme(),url.host_str().unwrap_or("")));}
      allowed
    })
    .on_page_load(move|window,event|{
      if event.event()==tauri::webview::PageLoadEvent::Finished{
        startup_log(&load_data,"webview-page-finished");
        #[cfg(feature="ci-smoke")]
        if smoke_enabled(&window.state::<Shared>()){
          if let Err(e)=window.eval(include_str!("../../scripts/tauri-native-smoke.js")){startup_log(&load_data,&format!("ci-smoke-injection-failed: {e}"));}
        }
      }else{startup_log(&load_data,"webview-page-started");}
    })
    .on_new_window(|url,_|{let _=open_url(url.as_str());tauri::webview::NewWindowResponse::Deny})
    .build()?;
   startup_log(&initial.data,"window-created");
   Ok(())
  })
  .on_window_event(|window,event|{if window.label()!="main"{return}let host=window.state::<Shared>();if let WindowEvent::CloseRequested{api,..}=event{if let (Ok(size),Ok(scale))=(window.inner_size(),window.scale_factor()){let geometry=json!({"width":size.width as f64/scale,"height":size.height as f64/scale,"maximized":window.is_maximized().unwrap_or(false)});if let Ok(bytes)=serde_json::to_vec(&geometry){let _=storage::atomic(&host.data.join("window-state.json"),&bytes);}}if host.ready.load(Ordering::SeqCst)&&!host.close_allowed.load(Ordering::SeqCst){api.prevent_close();let _=window.emit("qy-close-request",());}}})
  .on_webview_event(|webview,event|{if webview.label()!="main"{return}if let WebviewEvent::DragDrop(DragDropEvent::Drop{paths,position})=event{
   let host=webview.state::<Shared>();let paths=paths.iter().filter_map(|p|allow_file(&host,p).ok()).collect::<Vec<_>>();let scale=webview.window().scale_factor().unwrap_or(1.0);let _=webview.emit("qy-drop",json!({"paths":paths,"x":position.x/scale,"y":position.y/scale}));
  }})
  .build(tauri::generate_context!());
 match result{
  Err(e)=>{startup_log(&host.data,&format!("native-startup-failed: {e}"));std::process::exit(1);}
  Ok(app)=>app.run(|app,event|{
   // macOS LaunchServices opens documents via Apple Events, not argv (mirrors the single-instance callback).
   #[cfg(target_os="macos")]
   if let tauri::RunEvent::Opened{urls}=event{
    let host=app.state::<Shared>();
    let files:Vec<String>=urls.iter().filter_map(|u|u.to_file_path().ok()).filter_map(|p|allow_file(&host,&p).ok().map(|x|x.to_string_lossy().into_owned())).collect();
    if !files.is_empty(){if let Some(window)=app.get_webview_window("main"){let _=window.show();let _=window.unminimize();let _=window.set_focus();let mut pending=host.pending.lock().unwrap();if host.ready.load(Ordering::SeqCst){let _=window.emit("qy-open-files",files);}else{pending.extend(files);}}else{host.pending.lock().unwrap().extend(files);}}
   }
   #[cfg(not(target_os="macos"))]
   {let _=(&app,&event);}
  }),
 }
 startup_log(&host.data,"native-exit");
}

#[cfg(test)]mod permission_tests{
 use super::*;
 #[test]fn file_access_requires_explicit_grant_and_media_type(){
  let temp=tempfile::tempdir().unwrap();let docs=temp.path().join("docs");let other=temp.path().join("other");fs::create_dir_all(&docs).unwrap();fs::create_dir_all(&other).unwrap();
  let doc=docs.join("a.md");let image=docs.join("a.png");let secret=other.join("secret.png");for p in [&doc,&image,&secret]{fs::write(p,b"test").unwrap();}
  let host=Host{data:temp.path().to_owned(),portable:true,grants:Mutex::new(Grants::default()),pending:Mutex::new(vec![]),ready:AtomicBool::new(false),close_allowed:AtomicBool::new(false),store_lock:Mutex::new(()),prints:Mutex::new(HashMap::new())};
  assert!(allowed_file(&host,image.to_str().unwrap(),true).is_err());allow_file(&host,&doc).unwrap();
  assert!(allowed_file(&host,image.to_str().unwrap(),true).is_ok());assert!(allowed_file(&host,doc.to_str().unwrap(),true).is_err());assert!(allowed_file(&host,secret.to_str().unwrap(),true).is_err());assert!(allowed_write(&host,secret.to_str().unwrap()).is_err());
  let secret_doc=other.join("secret.md");fs::write(&secret_doc,b"secret").unwrap();
  let mut session=json!({"projectRoot":other,"tabs":[{"path":secret_doc,"content":"unsaved draft","dirty":true}]});
  filter_session_grants(&host,&mut session);assert!(session["projectRoot"].is_null());assert!(session["tabs"][0]["path"].is_null());assert_eq!(session["tabs"][0]["content"],"unsaved draft");
  assert!(allowed_file(&host,secret_doc.to_str().unwrap(),false).is_err());
 }
}
