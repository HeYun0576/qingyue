use encoding_rs::GB18030;
use regex::Regex;
use serde_json::{json, Value};
use sha1::Sha1;
use sha2::{Digest, Sha256};
use std::{collections::HashSet, fs, io::Write, path::{Path,PathBuf}, time::{SystemTime,UNIX_EPOCH}};
pub type Result<T> = std::result::Result<T,String>;
pub const MIB:usize=1024*1024;
pub fn err(e:impl std::fmt::Display)->String{e.to_string()}
pub fn stamp()->u64{SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_millis() as u64}
pub fn canonical(p:&Path)->Result<PathBuf>{dunce::canonicalize(p).map_err(err)}
pub fn name(p:&Path)->String{p.file_name().unwrap_or_default().to_string_lossy().into_owned()}
pub fn ext(p:&Path)->String{p.extension().unwrap_or_default().to_string_lossy().to_ascii_lowercase()}
pub fn is_md(p:&Path)->bool{matches!(ext(p).as_str(),"md"|"markdown"|"mdown"|"mkd"|"mdx")}
pub const TEXT_EXTS:&[&str]=&["md","markdown","mdown","mkd","mdx","txt","log","json","jsonc","js","jsx","mjs","cjs","ts","tsx","css","scss","less","html","htm","xml","svg","yaml","yml","toml","ini","cfg","conf","env","py","java","c","h","cpp","hpp","cs","go","rs","php","rb","swift","kt","kts","sql","sh","bash","zsh","ps1","bat","cmd","dockerfile","gitignore","editorconfig","properties","csv","tsv"];
pub fn supported(p:&Path)->bool{TEXT_EXTS.contains(&ext(p).as_str())||matches!(name(p).to_lowercase().as_str(),"dockerfile"|"makefile"|"license"|"readme"|".env"|".gitignore"|".editorconfig")}
pub fn media(p:&Path)->bool{matches!(ext(p).as_str(),"png"|"jpg"|"jpeg"|"webp"|"gif"|"bmp"|"svg"|"ico"|"avif"|"mp3"|"wav"|"m4a"|"ogg"|"flac"|"mp4"|"webm")}
pub fn read_limit(p:&Path,max:usize)->Result<Vec<u8>>{use std::io::Read;let f=fs::File::open(p).map_err(err)?;if !f.metadata().map_err(err)?.is_file(){return Err("不是文件".into())}let mut b=vec![];f.take(max as u64+1).read_to_end(&mut b).map_err(err)?;if b.len()>max{return Err(format!("文件超过 {} MiB",max/MIB))}Ok(b)}
pub fn revision(b:&[u8])->String{format!("{:x}",Sha256::digest(b))}
pub fn atomic(p:&Path,b:&[u8])->Result<()>{atomic_checked(p,b,None)}
pub fn atomic_checked(p:&Path,b:&[u8],expected:Option<&str>)->Result<()>{
 let parent=p.parent().ok_or("缺少父目录")?;fs::create_dir_all(parent).map_err(err)?;
 let mut f=tempfile::NamedTempFile::new_in(parent).map_err(err)?;f.write_all(b).map_err(err)?;f.as_file().sync_all().map_err(err)?;
 if let Some(expected)=expected {
  let conflict=||"QY_FILE_CONFLICT：磁盘文件已变化或不可读取，未覆盖原文件".to_string();
  if expected.len()!=64||!expected.bytes().all(|c|c.is_ascii_digit()||(b'a'..=b'f').contains(&c)){return Err(conflict())}
  let m=fs::symlink_metadata(p).map_err(|_|conflict())?;
  if !m.is_file()||m.file_type().is_symlink(){return Err(conflict())}
  if revision(&read_limit(p,64*MIB).map_err(|_|conflict())?)!=expected{return Err(conflict())}
 }
 f.persist(p).map_err(err)?;Ok(())
}
pub fn decode(b:&[u8])->Result<(String,&'static str)>{
 if b.starts_with(&[0xff,0xfe]){if b.len()%2!=0{return Err("UTF-16 文件长度无效".into())}let units=b[2..].chunks_exact(2).map(|x|u16::from_le_bytes([x[0],x[1]])).collect::<Vec<_>>();return Ok((String::from_utf16_lossy(&units),"utf16-le"))}
 if b.contains(&0){return Err("二进制文件不支持文本阅读".into())}
 if b.starts_with(&[0xef,0xbb,0xbf]){return Ok((String::from_utf8_lossy(&b[3..]).into_owned(),"utf8-bom"))}
 if let Ok(s)=std::str::from_utf8(b){return Ok((s.to_owned(),"utf8"))}
 let (s,_,_)=GB18030.decode(b);Ok((s.into_owned(),"gb18030"))
}
pub fn encode(s:&str,enc:&str)->Vec<u8>{
 match enc{"utf8-bom"=>[&[0xef,0xbb,0xbf],s.as_bytes()].concat(),"utf16-le"=>{let mut b=vec![0xff,0xfe];for c in s.encode_utf16(){b.extend(c.to_le_bytes())}b},"gb18030"=>GB18030.encode(s).0.into_owned(),_=>s.as_bytes().to_vec()}
}
pub fn metadata(p:&Path)->Result<Value>{let m=fs::metadata(p).map_err(err)?;Ok(json!({"path":p,"name":name(p),"size":m.len(),"modifiedAt":m.modified().ok().and_then(|x|x.duration_since(UNIX_EPOCH).ok()).map(|x|x.as_millis() as u64).unwrap_or(0),"isFile":m.is_file()}))}
fn valid_id(id:&str)->bool{id.len()==73&&id.starts_with("qy-image-")&&id[9..].bytes().all(|b|b.is_ascii_digit()||(b'a'..=b'f').contains(&b))}
fn valid_uri(uri:&str)->bool{
 let Some((header,data))=uri.split_once(',') else{return false};
 if !matches!(header,"data:image/png;base64"|"data:image/jpeg;base64"|"data:image/webp;base64"|"data:image/gif;base64"|"data:image/bmp;base64"|"data:image/svg+xml;base64"){return false}
 let base=data.trim_end_matches('=');let padding=data.len()-base.len();
 !base.is_empty()&&padding<=2&&data.len()%4==0&&data.len()/4*3-padding<=6*MIB&&base.bytes().all(|b|b.is_ascii_alphanumeric()||b==b'+'||b==b'/')
}
// Preserve malformed or unmanaged trailers verbatim; same terminal resource format as Electron.
pub fn split_assets(content:&str)->(&str,Vec<(&str,&str)>){
 let empty=||(content,vec![]);
 let Some(pos)=content.rfind("<!-- qingyue:assets:v1 -->") else{return empty()};
 let prefix=&content[..pos];
 let Some(body)=prefix.strip_suffix("\r\n\r\n").or_else(||prefix.strip_suffix("\n\n")) else{return empty()};
 let rest=&content[pos+"<!-- qingyue:assets:v1 -->".len()..];
 let Some(rest)=rest.strip_prefix("\r\n").or_else(||rest.strip_prefix('\n')) else{return empty()};
 let rest=rest.strip_prefix("\r\n").or_else(||rest.strip_prefix('\n')).unwrap_or(rest);
 let rest=rest.strip_suffix("\r\n").or_else(||rest.strip_suffix('\n')).unwrap_or(rest);
 let Some(rest)=rest.strip_suffix("<!-- /qingyue:assets -->") else{return empty()};
 let Some(rest)=rest.strip_suffix("\r\n").or_else(||rest.strip_suffix('\n')) else{return empty()};
 let rest=rest.strip_suffix("\r\n").or_else(||rest.strip_suffix('\n')).unwrap_or(rest);
 if rest.len()>16*MIB+65536{return empty()}
 let(mut seen,mut values,mut total)=(HashSet::new(),vec![],0);
 for line in rest.lines(){let Some((id,uri))=line.strip_prefix('[').and_then(|x|x.split_once("]: ")) else{return empty()};total+=uri.len();if !valid_id(id)||!valid_uri(uri)||!seen.insert(id)||total>16*MIB||values.len()>=256{return empty()}values.push((id,uri));}
 if values.is_empty(){empty()}else{(body,values)}
}
fn hash(s:&str)->String{format!("{:x}",Sha256::digest(s.as_bytes()))}
fn read_json(p:&Path,max:usize)->Result<Value>{serde_json::from_slice(&read_limit(p,max)?).map_err(err)}
fn write_json(p:&Path,v:&Value)->Result<()>{atomic(p,&serde_json::to_vec(v).map_err(err)?)}
fn compact(record:&mut Value,dir:&Path)->Result<()>{
 let Some(content)=record.get("content").and_then(Value::as_str) else{return Ok(())};
 let(body,assets)=split_assets(content);if assets.is_empty(){return Ok(())}
 fs::create_dir_all(dir).map_err(err)?;let mut refs=vec![];
 for(id,uri)in assets{let n=format!("{}.uri",hash(uri));let p=dir.join(&n);if !p.exists(){atomic(&p,uri.as_bytes())?}else if read_limit(&p,8*MIB+128)?!=uri.as_bytes(){return Err("资源缓存校验失败".into())}refs.push(json!({"id":id,"name":n}));}
 let body=body.to_owned();record["content"]=json!(body);record["qyAssetRefs"]=json!(refs);Ok(())
}
fn valid_resource(s:&str)->bool{s.strip_suffix(".uri").is_some_and(|n|n.len()==64&&n.bytes().all(|b|b.is_ascii_digit()||(b'a'..=b'f').contains(&b)))}
fn hydrate(record:&mut Value,dir:&Path)->Result<()>{
 let Some(refs)=record.get("qyAssetRefs").and_then(Value::as_array) else{return Ok(())};
 if refs.len()>256{return Err("恢复图片数量超限".into())}
 let mut output=record.get("content").and_then(Value::as_str).unwrap_or("").to_owned();let mut total=0;let mut seen=HashSet::new();
 if refs.is_empty(){return Ok(())}
 output.push_str("\n\n<!-- qingyue:assets:v1 -->\n\n");
 for (i,r) in refs.iter().enumerate(){let id=r["id"].as_str().ok_or("资源 ID 无效")?;let n=r["name"].as_str().ok_or("资源名无效")?;if !valid_id(id)||!valid_resource(n)||!seen.insert(id){return Err("资源引用无效".into())}
 let uri=String::from_utf8(read_limit(&dir.join(n),8*MIB+128)?).map_err(err)?;total+=uri.len();if !valid_uri(&uri)||format!("{}.uri",hash(&uri))!=n||total>16*MIB{return Err("资源缓存损坏".into())}
 if i>0{output.push('\n')}output.push_str(&format!("[{id}]: {uri}"));}
 output.push_str("\n\n<!-- /qingyue:assets -->\n");record["content"]=json!(output);record.as_object_mut().ok_or("恢复记录错误")?.remove("qyAssetRefs");Ok(())
}
fn referenced(records:impl Iterator<Item=Value>)->HashSet<String>{let mut names=HashSet::new();for r in records{if let Some(refs)=r["qyAssetRefs"].as_array(){for x in refs{if let Some(n)=x["name"].as_str().filter(|s|valid_resource(s)){names.insert(n.to_owned());}}}}names}
fn tab_records(v:&Value)->Vec<Value>{v["tabs"].as_array().cloned().unwrap_or_default()}
fn prune(dir:&Path,keep:&HashSet<String>){if let Ok(entries)=fs::read_dir(dir){for entry in entries.flatten(){let n=entry.file_name().to_string_lossy().into_owned();if valid_resource(&n)&&!keep.contains(&n){let _=fs::remove_file(entry.path());}}}}
fn resource_size(dir:&Path,keep:&HashSet<String>)->u64{keep.iter().filter_map(|n|fs::metadata(dir.join(n)).ok()).map(|m|m.len()).sum()}
pub fn save_session(root:&Path,mut v:Value)->Result<Value>{
 let dir=root.join("recovery");let assets=dir.join("assets");let current=dir.join("session.json");let archived=read_json(&dir.join("previous-session.json"),20*MIB).unwrap_or(Value::Null);
 let old=read_json(&current,20*MIB).unwrap_or(Value::Null);
 let result=(||{let tabs=v["tabs"].as_array_mut().ok_or("会话格式无效")?;if tabs.len()>200{return Err("标签数量超过 200".into())}for t in tabs{compact(t,&assets)?;}
 let keep=referenced(tab_records(&v).into_iter().chain(tab_records(&archived)));if serde_json::to_vec(&v).map_err(err)?.len()>20*MIB||resource_size(&assets,&keep)>128*MIB as u64{return Err("恢复数据超过容量限制，请保存文档".into())}
 write_json(&current,&v)?;prune(&assets,&keep);Ok(json!(true))})();
 if result.is_err(){prune(&assets,&referenced(tab_records(&old).into_iter().chain(tab_records(&archived))))}result
}
pub fn load_session(root:&Path,archived:bool)->Result<Value>{
 let dir=root.join("recovery");let file=dir.join(if archived{"previous-session.json"}else{"session.json"});
 if !file.exists(){return Ok(Value::Null)}let mut v=read_json(&file,20*MIB)?;
 if let Some(tabs)=v["tabs"].as_array_mut(){for t in tabs{if hydrate(t,&dir.join("assets")).is_err(){t["assetRecoveryWarning"]=json!(true);}}}Ok(v)
}
pub fn archive_session(root:&Path)->Result<Value>{let p=root.join("recovery/session.json");if !p.exists(){return Ok(json!(false))}let v=read_json(&p,20*MIB)?;if !v["tabs"].as_array().is_some_and(|a|a.iter().any(|t|t["path"].is_string()||t["dirty"].as_bool()==Some(true)||t["content"].as_str().is_some_and(|s|!s.is_empty()))){return Ok(json!(false))}write_json(&root.join("recovery/previous-session.json"),&v)?;Ok(json!(true))}
fn history_dir(root:&Path,identity:&str)->PathBuf{root.join("history").join(format!("{:x}",Sha1::digest(identity.as_bytes())))}
fn history_files(dir:&Path)->Vec<PathBuf>{let mut v=fs::read_dir(dir).into_iter().flatten().flatten().filter_map(|e|{let p=e.path();let n=name(&p);if n.strip_suffix(".json").is_some_and(|s|!s.is_empty()&&s.bytes().all(|b|b.is_ascii_digit())){Some(p)}else{None}}).collect::<Vec<_>>();v.sort_by(|a,b|b.cmp(a));v}
pub fn save_history(root:&Path,mut v:Value)->Result<Value>{
 let identity=v["identity"].as_str().ok_or("历史版本缺少标识")?.to_owned();let content=v["content"].as_str().ok_or("历史版本缺少正文")?;if split_assets(content).0.len()>5*MIB{return Ok(json!(false))}
 let dir=history_dir(root,&identity);let assets=dir.join("assets");compact(&mut v,&assets)?;let mut time=stamp();while dir.join(format!("{time}.json")).exists(){time+=1}v["timestamp"]=json!(time);write_json(&dir.join(format!("{time}.json")),&v)?;
 let mut files=history_files(&dir);for p in files.iter().skip(30){fs::remove_file(p).map_err(err)?}files.truncate(30);
 loop{let keep=referenced(files.iter().filter_map(|p|read_json(p,5*MIB+65536).ok()));if files.len()<=1||resource_size(&assets,&keep)<=96*MIB as u64{prune(&assets,&keep);break}if let Some(p)=files.pop(){fs::remove_file(p).map_err(err)?}}
 Ok(json!(true))
}
pub fn list_history(root:&Path,identity:&str)->Value{json!(history_files(&history_dir(root,identity)).into_iter().filter_map(|p|read_json(&p,5*MIB+65536).ok().map(|v|json!({"timestamp":v["timestamp"],"name":v["name"],"file":name(&p)}))).collect::<Vec<_>>())}
pub fn read_history(root:&Path,identity:&str,file:&str)->Result<Value>{if !file.strip_suffix(".json").is_some_and(|s|!s.is_empty()&&s.bytes().all(|b|b.is_ascii_digit())){return Err("历史版本标识无效".into())}let dir=history_dir(root,identity);let mut v=read_json(&dir.join(file),5*MIB+65536)?;hydrate(&mut v,&dir.join("assets"))?;Ok(v)}
pub fn walk(root:&Path,max:usize)->Result<Vec<Value>>{
 fn visit(root:&Path,dir:&Path,depth:usize,max:usize,out:&mut Vec<Value>)->Result<()>{
 if depth>20||out.len()>=max{return Ok(())}let mut entries=fs::read_dir(dir).map_err(err)?.filter_map(std::result::Result::ok).filter(|e|!matches!(e.file_name().to_string_lossy().as_ref(),".git"|"node_modules"|".qingyue-backup")).collect::<Vec<_>>();
 entries.sort_by_key(|e|(!e.file_type().map(|t|t.is_dir()).unwrap_or(false),e.file_name().to_string_lossy().to_lowercase()));
 for e in entries{if out.len()>=max{break}let ty=e.file_type().map_err(err)?;if ty.is_symlink(){continue}let p=e.path();if !ty.is_dir()&&!(ty.is_file()&&supported(&p)){continue}let actual=match canonical(&p){Ok(p)if p.starts_with(root)=>p,_=>continue};out.push(json!({"type":if ty.is_dir(){"directory"}else{"file"},"name":name(&p),"path":actual,"relative":p.strip_prefix(root).unwrap_or(&p),"depth":depth}));if ty.is_dir(){let _=visit(root,&actual,depth+1,max,out);}}
 Ok(())}
 let mut out=vec![];visit(root,root,0,max,&mut out)?;Ok(out)
}
pub fn literal(query:&str,case:bool)->Result<Regex>{if query.is_empty()||query.chars().count()>512{return Err("搜索词长度须为 1–512".into())}regex::RegexBuilder::new(&regex::escape(query)).case_insensitive(!case).build().map_err(err)}
fn searchable(p:&Path)->Result<(String,&'static str)>{let max=if is_md(p){32*MIB}else{2*MIB};let(b,enc)=decode(&read_limit(p,max)?)?;if split_assets(&b).0.len()>2*MIB{return Err("搜索正文超限".into())}Ok((b,enc))}
fn snippet(line:&str,start:usize,end:usize)->String{let l=line[..start].chars().count().saturating_sub(75);let r=line[..end].chars().count()+105;let s=line.chars().skip(l).take(r-l).collect::<String>();format!("{}{}{}",if l>0{"…"}else{""},s,if line.chars().count()>r{"…"}else{""})}
pub fn search(root:&Path,query:&str,case:bool)->Result<Value>{
 let re=literal(query,case)?;let mut out=vec![];
 for item in walk(root,10000)?{if out.len()>=500{break}if item["type"]!="file"{continue}let p=PathBuf::from(item["path"].as_str().unwrap_or_default());
 let n=name(&p);if let Some(m)=re.find(&n){out.push(json!({"path":p,"relative":item["relative"],"line":1,"column":n[..m.start()].encode_utf16().count()+1,"preview":"文件名匹配","matchKind":"filename"}))}
 if let Ok((content,_))=searchable(&p){for(i,line)in split_assets(&content).0.lines().enumerate(){for m in re.find_iter(line){if out.len()>=500{break}out.push(json!({"path":p,"relative":item["relative"],"line":i+1,"column":line[..m.start()].encode_utf16().count()+1,"preview":snippet(line,m.start(),m.end()),"matchKind":"text"}));}if out.len()>=500{break}}}
 }Ok(json!(out))
}
pub fn replace(root:&Path,query:&str,replacement:&str,case:bool)->Result<Value>{
 let re=literal(query,case)?;if replacement.len()>65536{return Err("替换内容过长".into())}
 let root=canonical(root)?;let base=root.join(".qingyue-backup");let mut backup:Option<PathBuf>=None;let mut changed=vec![];let mut skipped=vec![];
 for item in walk(&root,10000)?{
  if item["type"]!="file"{continue}
  let p=PathBuf::from(item["path"].as_str().unwrap_or_default());
  let result=(||->Result<bool>{
   if canonical(&p)?!=p||!p.starts_with(&root)||fs::symlink_metadata(&p).map_err(err)?.file_type().is_symlink(){return Err("链接文件不参与批量替换".into())}
   let original=read_limit(&p,if is_md(&p){32*MIB}else{2*MIB})?;
   let(s,enc)=decode(&original)?;let body=if is_md(&p){split_assets(&s).0}else{&s};
   if body.len()>2*MIB{return Err("正文超过批量替换容量限制".into())}
   if is_md(&p)&&body.lines().any(|l|l.starts_with("[qy-studio-scene-")){return Err("可编辑创作场景须在原文中编辑".into())}
   if encode(&s,enc)!=original{return Err("文件编码不能无损往返".into())}
   let next=re.replace_all(body,regex::NoExpand(replacement));if next==body{return Ok(false)}
   let bytes=encode(&format!("{next}{}",&s[body.len()..]),enc);if bytes.len()>32*MIB{return Err("替换后文件超过容量限制".into())}
   if backup.is_none(){
    match fs::create_dir(&base){Ok(())=>{},Err(e)if e.kind()==std::io::ErrorKind::AlreadyExists=>{},Err(e)=>return Err(err(e))}
    let m=fs::symlink_metadata(&base).map_err(err)?;
    if !m.is_dir()||m.file_type().is_symlink()||canonical(&base)?!=base{return Err("备份目录不安全".into())}
    let dir=tempfile::Builder::new().prefix("replace-").tempdir_in(&base).map_err(err)?;
    backup=Some(dir.keep());
   }
   let backup_root=backup.as_ref().ok_or("备份目录无效")?;
   let save=backup_root.join(p.strip_prefix(&root).map_err(err)?);
   let parent=save.parent().ok_or("备份路径无效")?;fs::create_dir_all(parent).map_err(err)?;
   if !canonical(parent)?.starts_with(backup_root){return Err("备份路径不安全".into())}
   let mut output=fs::OpenOptions::new().write(true).create_new(true).open(&save).map_err(err)?;
   output.write_all(&original).map_err(err)?;output.sync_all().map_err(err)?;drop(output);
   atomic_checked(&p,&bytes,Some(&revision(&original)))?;Ok(true)
  })();
  match result{Ok(true)=>changed.push(p),Ok(false)=>{},Err(e)=>skipped.push(json!({"path":p,"reason":e.chars().take(240).collect::<String>()}))}
 }
 Ok(json!({"changed":changed,"backupRoot":backup,"skipped":skipped}))
}
#[cfg(test)] mod tests{
 use super::*;
 #[test]fn embedded_roundtrip(){let id=format!("qy-image-{}","a".repeat(64));let uri="data:image/png;base64,YWJj";let content=format!("# 文本\n\n<!-- qingyue:assets:v1 -->\n\n[{id}]: {uri}\n\n<!-- /qingyue:assets -->\n");assert_eq!(split_assets(&content).0,"# 文本");let d=tempfile::tempdir().unwrap();let v=json!({"tabs":[{"content":content}]});save_session(d.path(),v.clone()).unwrap();assert_eq!(load_session(d.path(),false).unwrap(),v);assert_eq!(decode(&encode("中文😀","utf16-le")).unwrap().0,"中文😀");}
 #[test]fn guarded_write(){let d=tempfile::tempdir().unwrap();let p=d.path().join("file.md");atomic(&p,b"old").unwrap();let old=revision(b"old");atomic(&p,b"new").unwrap();assert!(atomic_checked(&p,b"bad",Some(&old)).unwrap_err().contains("QY_FILE_CONFLICT"));assert_eq!(fs::read(&p).unwrap(),b"new");let new=revision(b"new");atomic_checked(&p,b"safe",Some(&new)).unwrap();assert_eq!(fs::read(&p).unwrap(),b"safe");fs::remove_file(&p).unwrap();assert!(atomic_checked(&p,b"bad",Some(&new)).is_err());assert!(!p.exists());}
 #[test]fn batch_skips_scene(){let d=tempfile::tempdir().unwrap();let root=canonical(d.path()).unwrap();let a=root.join("a.md");let scene=root.join("scene.md");fs::write(&a,b"old").unwrap();let source=format!("old\n\n[qy-studio-scene-{}]: #qy-studio-scene-v1-YWJj","a".repeat(32));fs::write(&scene,&source).unwrap();let r=replace(&root,"old","new",false).unwrap();assert_eq!(r["changed"].as_array().unwrap().len(),1);assert_eq!(r["skipped"].as_array().unwrap().len(),1);assert_eq!(fs::read_to_string(&scene).unwrap(),source);assert_eq!(fs::read_to_string(&a).unwrap(),"new");}
 #[test]fn search_replace(){let d=tempfile::tempdir().unwrap();let root=canonical(d.path()).unwrap();let p=root.join("a.md");atomic(&p,"😀 Alpha alpha A+B".as_bytes()).unwrap();let hits=search(&root,"alpha",false).unwrap();assert_eq!(hits.as_array().unwrap().len(),2);assert_eq!(hits[0]["column"],4);replace(&root,"alpha","$&",false).unwrap();assert!(fs::read_to_string(p).unwrap().contains("$& $&"));}
}
