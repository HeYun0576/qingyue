// Non-Windows stand-in for the Windows registry association manager.
// On macOS file associations are declared by the app bundle (CFBundleDocumentTypes
// generated from tauri.conf.json bundle.fileAssociations) and default apps are a
// Launch Services user decision; there is nothing to register or clean up here.
use crate::storage::Result;
use serde_json::{json,Value};
use std::path::Path;

fn platform()->&'static str{if cfg!(target_os="macos"){"macos"}else{"linux"}}
pub fn cleanup_stale()->Result<Value>{Ok(json!({"removed":0,"platform":platform()}))}
pub fn status(exe:&Path)->Value{json!({"registered":false,"executablePath":exe,"platform":platform()})}
pub fn register(exe:&Path)->Result<Value>{Ok(status(exe))}
pub fn unregister(exe:&Path)->Result<Value>{Ok(status(exe))}
