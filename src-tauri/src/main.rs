#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

pub mod core;

use crate::core::{
    analyze_plan, encode_cp1252, export_diet_epl, parse_bls, parse_diet_epl, parse_gruppen,
    parse_rcd, parse_sprache, DietItem, FoodRecord, FoodSummary, NutrientMeta, PlanAnalysis,
    RecGroup, KCAL_FACTOR,
};
use std::collections::HashMap;
use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::State;

struct AppState {
    data_dir: Option<PathBuf>,
    meta: Vec<NutrientMeta>,
    foods: Vec<FoodRecord>,
    by_code: HashMap<String, usize>,
    groups: Vec<(String, String)>,
    rec_files: HashMap<String, Vec<RecGroup>>,
}

#[derive(serde::Serialize)]
struct LoadedDatasetInfo {
    data_dir: String,
    food_count: usize,
    groups: Vec<(String, String)>,
    rec_files: HashMap<String, Vec<String>>,
}

#[tauri::command]
fn load_dataset(dir: String, state: State<Mutex<AppState>>) -> Result<LoadedDatasetInfo, String> {
    let path = PathBuf::from(&dir);
    let (meta, units) = parse_sprache(&path.join("sprache.dat"))?;
    let foods = parse_bls(&path.join("bls.dat"), &units)?;
    let by_code: HashMap<String, usize> = foods
        .iter()
        .enumerate()
        .map(|(i, f)| (f.code.clone(), i))
        .collect();
    let groups = parse_gruppen(&path.join("gruppen.dat")).unwrap_or_default();

    let mut rec_files = HashMap::new();
    let mut rec_labels = HashMap::new();
    if let Ok(entries) = fs::read_dir(&path) {
        for e in entries.flatten() {
            let p = e.path();
            if p.extension()
                .and_then(|s| s.to_str())
                .map(|s| s.eq_ignore_ascii_case("rcd"))
                .unwrap_or(false)
            {
                if let Ok(recs) = parse_rcd(&p) {
                    let fname = e.file_name().to_string_lossy().to_string();
                    rec_labels.insert(fname.clone(), recs.iter().map(|r| r.label.clone()).collect());
                    rec_files.insert(fname, recs);
                }
            }
        }
    }

    let food_count = foods.len();
    let mut st = state.lock().map_err(|_| "State lock failed")?;
    st.data_dir = Some(path);
    st.meta = meta;
    st.foods = foods;
    st.by_code = by_code;
    st.groups = groups.clone();
    st.rec_files = rec_files;

    Ok(LoadedDatasetInfo {
        data_dir: dir,
        food_count,
        groups,
        rec_files: rec_labels,
    })
}

#[tauri::command]
fn search_foods(
    query: String,
    group_prefix: String,
    limit: usize,
    state: State<Mutex<AppState>>,
) -> Result<Vec<FoodSummary>, String> {
    let st = state.lock().map_err(|_| "State lock failed")?;
    let q = query.trim().to_lowercase();
    let gp = group_prefix.trim().to_uppercase();
    let cap = limit.clamp(1, 200);
    let mut out = Vec::new();
    for f in &st.foods {
        if !gp.is_empty() && !f.code.to_uppercase().starts_with(&gp) {
            continue;
        }
        if !q.is_empty() && !f.name.to_lowercase().contains(&q) && !f.code.to_lowercase().contains(&q) {
            continue;
        }
        out.push(FoodSummary {
            code: f.code.clone(),
            name: f.name.clone(),
            energy_kcal: (f.nutrients[0].max(0.0)) / KCAL_FACTOR,
            protein_g: f.nutrients[2].max(0.0),
            fat_g: f.nutrients[3].max(0.0),
            carb_g: f.nutrients[4].max(0.0),
            default_portion_g: f.default_portion_g,
            portions: f.portions.clone(),
        });
        if out.len() >= cap {
            break;
        }
    }
    Ok(out)
}

#[tauri::command]
fn import_epl(path: String, state: State<Mutex<AppState>>) -> Result<Vec<DietItem>, String> {
    let st = state.lock().map_err(|_| "State lock failed")?;
    parse_diet_epl(&PathBuf::from(path), &st.by_code, &st.foods)
}

#[tauri::command]
fn save_epl(path: String, items: Vec<DietItem>) -> Result<(), String> {
    let content = export_diet_epl(&items);
    fs::write(path, encode_cp1252(&content)).map_err(|e| format!("Failed saving .epl: {e}"))
}

#[tauri::command]
fn save_csv(path: String, items: Vec<DietItem>, analysis: PlanAnalysis) -> Result<(), String> {
    let mut csv = String::from("Meal,Code,Food,Grams\n");
    for it in &items {
        csv.push_str(&format!(
            "\"{}\",\"{}\",\"{}\",{}\n",
            it.meal,
            it.code,
            it.name.replace('"', "\"\""),
            it.grams
        ));
    }
    csv.push_str("\nNutrient,Amount,Unit,Recommended,%Rec\n");
    for r in &analysis.rows {
        let rec = r.recommended.map(|v| format!("{v:.1}")).unwrap_or_default();
        let pct = r.pct_of_rec.map(|v| format!("{v:.0}%")).unwrap_or_default();
        csv.push_str(&format!(
            "\"{}\",{:.1},\"{}\",{},{}\n",
            r.name, r.amount, r.unit, rec, pct
        ));
    }
    fs::write(path, csv.as_bytes()).map_err(|e| format!("Failed saving .csv: {e}"))
}

#[tauri::command]
fn compute_plan(
    items: Vec<DietItem>,
    rec_file: String,
    rec_group_index: usize,
    kcal: bool,
    days: u32,
    use_12_30_58: bool,
    target_energy_kcal: Option<f32>,
    state: State<Mutex<AppState>>,
) -> Result<PlanAnalysis, String> {
    let st = state.lock().map_err(|_| "State lock failed")?;
    if st.meta.is_empty() {
        return Err("Dataset not loaded".into());
    }
    let rec_group = st
        .rec_files
        .get(&rec_file)
        .and_then(|v| v.get(rec_group_index));
    Ok(analyze_plan(
        &items,
        &st.by_code,
        &st.foods,
        &st.meta,
        rec_group,
        kcal,
        days,
        use_12_30_58,
        target_energy_kcal,
    ))
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(Mutex::new(AppState {
            data_dir: None,
            meta: Vec::new(),
            foods: Vec::new(),
            by_code: HashMap::new(),
            groups: Vec::new(),
            rec_files: HashMap::new(),
        }))
        .invoke_handler(tauri::generate_handler![
            load_dataset,
            search_foods,
            import_epl,
            save_epl,
            save_csv,
            compute_plan
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
