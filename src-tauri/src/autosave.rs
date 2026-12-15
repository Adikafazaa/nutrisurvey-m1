use serde::{Deserialize, Serialize};
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

pub const MAX_AUTOSAVE_SNAPSHOTS: usize = 10;

static AUTOSAVE_SEQ: AtomicU64 = AtomicU64::new(1);

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct AutosaveSnapshotMeta {
    pub id: String,
    pub source_name: String,
    pub source_path: Option<String>,
    pub saved_at_ms: u64,
    pub item_count: usize,
    #[serde(default)]
    pub food_count: usize,
    pub days: u32,
    pub rec_file: String,
    pub rec_group_index: usize,
    pub content_sig: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AutosaveSnapshotRecord {
    #[serde(flatten)]
    pub meta: AutosaveSnapshotMeta,
    pub payload: serde_json::Value,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveAutosaveInput {
    pub source_name: String,
    pub source_path: Option<String>,
    pub saved_at_ms: Option<u64>,
    pub item_count: usize,
    #[serde(default)]
    pub food_count: usize,
    pub days: u32,
    pub rec_file: String,
    pub rec_group_index: usize,
    pub content_sig: String,
    pub payload: serde_json::Value,
    #[serde(default)]
    pub overwrite_id: Option<String>,
}

fn now_epoch_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| u64::try_from(d.as_millis()).unwrap_or(u64::MAX))
        .unwrap_or(0)
}

/// Rejects empty, oversized, or non-[A-Za-z0-9_-] IDs to block path traversal.
pub fn validate_snapshot_id(id: &str) -> Result<(), String> {
    if id.is_empty() || id.len() > 80 {
        return Err("Invalid snapshot id length".to_string());
    }
    if !id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-') {
        return Err("Invalid characters in snapshot id".to_string());
    }
    Ok(())
}

fn snapshot_path(dir: &Path, id: &str) -> Result<PathBuf, String> {
    validate_snapshot_id(id)?;
    Ok(dir.join(format!("{id}.json")))
}

fn write_atomic_json(target: &Path, bytes: &[u8]) -> Result<(), String> {
    let parent = target.parent().ok_or_else(|| "Missing autosave parent directory".to_string())?;
    let seq = AUTOSAVE_SEQ.fetch_add(1, Ordering::Relaxed);
    let pid = std::process::id();
    let stem = target.file_name().and_then(|s| s.to_str()).unwrap_or("snapshot.json");
    let tmp_path = parent.join(format!("{stem}.tmp.{pid}.{seq}"));

    let write_res = (|| -> std::io::Result<()> {
        let mut f = OpenOptions::new().write(true).create_new(true).open(&tmp_path)?;
        f.write_all(bytes)?;
        f.sync_all()?;
        Ok(())
    })();

    if let Err(e) = write_res {
        let _ = fs::remove_file(&tmp_path);
        return Err(format!("Failed writing temp autosave file: {e}"));
    }

    if let Err(err) = fs::rename(&tmp_path, target) {
        #[cfg(target_os = "windows")]
        {
            if target.exists() {
                let _ = fs::remove_file(target);
                if fs::rename(&tmp_path, target).is_ok() {
                    return Ok(());
                }
            }
        }
        let _ = fs::remove_file(&tmp_path);
        return Err(format!("Failed finalizing autosave file: {err}"));
    }

    Ok(())
}

fn is_snapshot_json(path: &Path) -> bool {
    path.is_file() && path.extension().and_then(|e| e.to_str()) == Some("json")
}

fn list_entries_with_paths(dir: &Path) -> Result<Vec<(AutosaveSnapshotMeta, PathBuf)>, String> {
    if !dir.exists() {
        return Ok(Vec::new());
    }
    let read_dir = fs::read_dir(dir).map_err(|e| format!("Failed reading autosave directory: {e}"))?;
    let mut entries = Vec::new();

    for entry in read_dir {
        let Ok(entry) = entry else { continue };
        let path = entry.path();
        if !is_snapshot_json(&path) {
            continue;
        }
        let Ok(bytes) = fs::read(&path) else { continue };
        let Ok(meta) = serde_json::from_slice::<AutosaveSnapshotMeta>(&bytes) else { continue };
        if validate_snapshot_id(&meta.id).is_err() {
            continue;
        }
        entries.push((meta, path));
    }

    entries.sort_by(|a, b| {
        b.0.saved_at_ms
            .cmp(&a.0.saved_at_ms)
            .then_with(|| b.0.id.cmp(&a.0.id))
    });
    Ok(entries)
}

pub fn save_snapshot_in_dir(dir: &Path, input: SaveAutosaveInput) -> Result<AutosaveSnapshotMeta, String> {
    fs::create_dir_all(dir).map_err(|e| format!("Failed creating autosave directory: {e}"))?;

    let source_path = input.source_path.filter(|p| !p.trim().is_empty());
    let saved_at_ms = input.saved_at_ms.unwrap_or_else(now_epoch_ms);
    let reuse_id = if source_path.is_none() {
        input
            .overwrite_id
            .as_deref()
            .map(str::trim)
            .filter(|id| validate_snapshot_id(id).is_ok())
            .map(String::from)
    } else {
        None
    };
    let id = match reuse_id {
        Some(existing) => existing,
        None => {
            let seq = AUTOSAVE_SEQ.fetch_add(1, Ordering::Relaxed);
            format!("as_{saved_at_ms}_{seq:04}")
        }
    };
    let target = snapshot_path(dir, &id)?;

    let clean_name = input.source_name.trim();
    let source_name = if clean_name.is_empty() {
        "Untitled".to_string()
    } else {
        clean_name.to_string()
    };

    let meta = AutosaveSnapshotMeta {
        id,
        source_name,
        source_path,
        saved_at_ms,
        item_count: input.item_count,
        food_count: input.food_count,
        days: input.days.max(1),
        rec_file: input.rec_file,
        rec_group_index: input.rec_group_index,
        content_sig: input.content_sig,
    };

    let record = AutosaveSnapshotRecord {
        meta: meta.clone(),
        payload: input.payload,
    };
    let bytes = serde_json::to_vec(&record).map_err(|e| format!("Failed serializing autosave snapshot: {e}"))?;
    write_atomic_json(&target, &bytes)?;

    if let Ok(entries) = list_entries_with_paths(dir) {
        for (_, old_path) in entries.into_iter().skip(MAX_AUTOSAVE_SNAPSHOTS) {
            let _ = fs::remove_file(old_path);
        }
    }

    Ok(meta)
}

pub fn list_snapshots_in_dir(dir: &Path) -> Result<Vec<AutosaveSnapshotMeta>, String> {
    Ok(list_entries_with_paths(dir)?
        .into_iter()
        .map(|(meta, _)| meta)
        .collect())
}

pub fn load_snapshot_in_dir(dir: &Path, id: &str) -> Result<AutosaveSnapshotRecord, String> {
    let path = snapshot_path(dir, id)?;
    let bytes = fs::read(&path).map_err(|e| format!("Failed reading autosave snapshot '{id}': {e}"))?;
    serde_json::from_slice::<AutosaveSnapshotRecord>(&bytes)
        .map_err(|e| format!("Failed parsing autosave snapshot '{id}': {e}"))
}

pub fn delete_snapshot_in_dir(dir: &Path, id: &str) -> Result<bool, String> {
    let path = snapshot_path(dir, id)?;
    match fs::remove_file(path) {
        Ok(()) => Ok(true),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(false),
        Err(e) => Err(format!("Failed deleting autosave snapshot '{id}': {e}")),
    }
}

pub fn clear_snapshots_in_dir(dir: &Path) -> Result<usize, String> {
    if !dir.exists() {
        return Ok(0);
    }
    let read_dir = fs::read_dir(dir).map_err(|e| format!("Failed reading autosave directory: {e}"))?;
    let mut removed = 0usize;
    for entry in read_dir {
        let Ok(entry) = entry else { continue };
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let name = path.file_name().and_then(|s| s.to_str()).unwrap_or("");
        if name.ends_with(".json") {
            fs::remove_file(&path).map_err(|e| format!("Failed removing autosave file: {e}"))?;
            removed += 1;
        } else if name.contains(".json.tmp") {
            let _ = fs::remove_file(&path);
        }
    }
    Ok(removed)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn make_temp_dir(label: &str) -> PathBuf {
        let seq = AUTOSAVE_SEQ.fetch_add(1, Ordering::Relaxed);
        let dir = std::env::temp_dir().join(format!(
            "nutrisurvey_autosave_test_{label}_{}_{}",
            std::process::id(),
            seq
        ));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).expect("create temp test dir");
        dir
    }

    fn sample_input(name: &str, saved_at_ms: u64, rows: usize) -> SaveAutosaveInput {
        SaveAutosaveInput {
            source_name: name.to_string(),
            source_path: Some(format!("/tmp/{name}.epl")),
            saved_at_ms: Some(saved_at_ms),
            item_count: rows,
            food_count: rows,
            days: 2,
            rec_file: "dge2000.rcd".to_string(),
            rec_group_index: 3,
            content_sig: format!("sig_{name}_{saved_at_ms}"),
            payload: json!({
                "rows": [{"kind": "food", "code": "F100", "name": "Apple", "grams": 120.0}],
                "days": 2,
                "footerLines": [],
                "recFile": "dge2000.rcd",
                "recGroupIndex": 3,
            }),
            overwrite_id: None,
        }
    }

    #[test]
    fn roundtrip_save_list_load_delete_clear() {
        let dir = make_temp_dir("roundtrip");
        assert!(list_snapshots_in_dir(&dir).unwrap().is_empty());

        let m1 = save_snapshot_in_dir(&dir, sample_input("", 1_700_000_001_000, 1)).unwrap();
        assert_eq!(m1.source_name, "Untitled");
        let m2 = save_snapshot_in_dir(&dir, sample_input("menu_a.epl", 1_700_000_002_000, 4)).unwrap();

        let list = list_snapshots_in_dir(&dir).unwrap();
        assert_eq!(list.len(), 2);
        assert_eq!(list[0].id, m2.id);
        assert_eq!(list[1].id, m1.id);

        let rec = load_snapshot_in_dir(&dir, &m2.id).unwrap();
        assert_eq!(rec.meta.source_name, "menu_a.epl");
        assert_eq!(rec.meta.days, 2);
        assert_eq!(rec.payload["rows"][0]["code"], "F100");

        assert!(delete_snapshot_in_dir(&dir, &m1.id).unwrap());
        assert!(!delete_snapshot_in_dir(&dir, &m1.id).unwrap());
        assert_eq!(list_snapshots_in_dir(&dir).unwrap().len(), 1);

        assert_eq!(clear_snapshots_in_dir(&dir).unwrap(), 1);
        assert!(list_snapshots_in_dir(&dir).unwrap().is_empty());

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn rotates_to_max_10_newest_snapshots() {
        let dir = make_temp_dir("rotate");
        let mut ids = Vec::new();
        for i in 1..=12u64 {
            let meta = save_snapshot_in_dir(
                &dir,
                sample_input(&format!("plan_{i}.epl"), 1_700_000_000_000 + i * 1000, i as usize),
            )
            .unwrap();
            ids.push(meta.id);
        }

        let list = list_snapshots_in_dir(&dir).unwrap();
        assert_eq!(list.len(), MAX_AUTOSAVE_SNAPSHOTS);
        assert_eq!(list[0].source_name, "plan_12.epl");
        assert_eq!(list[9].source_name, "plan_3.epl");
        assert!(load_snapshot_in_dir(&dir, &ids[0]).is_err());
        assert!(load_snapshot_in_dir(&dir, &ids[1]).is_err());
        assert!(load_snapshot_in_dir(&dir, &ids[2]).is_ok());

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn rejects_path_traversal_and_bad_ids() {
        let dir = make_temp_dir("traversal");
        for bad in ["", "../evil", "..\\evil", "a/b", "a\\b", "as_1.json", "bad:id", "bad id"] {
            assert!(validate_snapshot_id(bad).is_err(), "should reject {bad:?}");
            assert!(load_snapshot_in_dir(&dir, bad).is_err());
            assert!(delete_snapshot_in_dir(&dir, bad).is_err());
        }
        assert!(validate_snapshot_id("as_1700000000_0001").is_ok());
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn skips_corrupt_json_and_tmp_files_in_listing() {
        let dir = make_temp_dir("corrupt");
        fs::write(dir.join("broken.json"), b"{not valid json").unwrap();
        fs::write(dir.join("as_999.json.tmp.123.1"), b"{}").unwrap();
        let ok = save_snapshot_in_dir(&dir, sample_input("healthy.epl", 1_700_000_005_000, 3)).unwrap();

        let list = list_snapshots_in_dir(&dir).unwrap();
        assert_eq!(list.len(), 1);
        assert_eq!(list[0].id, ok.id);

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn overwrites_untitled_snapshot_when_overwrite_id_is_set() {
        let dir = make_temp_dir("overwrite_untitled");

        let mut u1 = sample_input("", 1_700_000_001_000, 2);
        u1.source_path = None;
        let m1 = save_snapshot_in_dir(&dir, u1).unwrap();

        let mut u2 = sample_input("", 1_700_000_061_000, 5);
        u2.source_path = None;
        u2.overwrite_id = Some(m1.id.clone());
        let m2 = save_snapshot_in_dir(&dir, u2).unwrap();

        assert_eq!(m2.id, m1.id);
        assert_eq!(m2.item_count, 5);
        assert_eq!(m2.saved_at_ms, 1_700_000_061_000);

        // Saving without overwrite_id simulates a new File -> New session
        let mut u3 = sample_input("", 1_700_000_121_000, 1);
        u3.source_path = None;
        let m3 = save_snapshot_in_dir(&dir, u3).unwrap();
        assert_ne!(m3.id, m1.id);

        let list = list_snapshots_in_dir(&dir).unwrap();
        assert_eq!(list.len(), 2);
        assert_eq!(list[0].id, m3.id);
        assert_eq!(list[1].id, m1.id);
        assert_eq!(list[1].item_count, 5);

        let _ = fs::remove_dir_all(&dir);
    }
}
