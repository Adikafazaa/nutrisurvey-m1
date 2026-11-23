#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

pub mod core;

use crate::core::{
    analyze_meal, analyze_plan, analyze_plan_with_indices, analyze_single_food,
    compute_energy_requirement, compute_food_group_distribution, compute_row_values,
    encode_cp1252, export_diet_epl, export_diet_epl_grid, nutrient_presets, parse_bls,
    parse_deckung, parse_diet_epl, parse_diet_epl_grid, parse_gruppen, parse_rcd, parse_sprache,
    parse_sprache_extras, rows_to_diet_items, save_rcd, search_foods_advanced, DietItem,
    EnergyInput, EnergyOutput, FoodGroupDistRow, FoodRecord, FoodSearchHit, FoodSummary, GridRow,
    NutrientCriterion, NutrientMeta, PlanAnalysis, PortionOption, RecGroup, RowDisplayValues,
    KCAL_FACTOR,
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
    headings: Vec<String>,
    activities: Vec<(u32, String)>,
    deckung: Vec<(String, Vec<String>)>,
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct PresetInfo {
    name: String,
    indices: Vec<usize>,
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct LoadedDatasetInfo {
    data_dir: String,
    food_count: usize,
    groups: Vec<(String, String)>,
    rec_files: HashMap<String, Vec<String>>,
    meta: Vec<NutrientMeta>,
    presets: Vec<PresetInfo>,
    headings: Vec<String>,
    activities: Vec<(u32, String)>,
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct LoadedGridPlan {
    rows: Vec<GridRow>,
    footer_lines: Vec<String>,
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct SelectedFoodMeta {
    row_no: Option<usize>,
    code: String,
    name: String,
    default_portion_g: f32,
    portions: Vec<PortionOption>,
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct WorkspaceAnalysis {
    grid_values: Vec<RowDisplayValues>,
    analysis: PlanAnalysis,
    selected_food: Option<SelectedFoodMeta>,
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct DeficitFood {
    code: String,
    name: String,
    amount_per_100g: f32,
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct DeficitGroup {
    nutrient_name: String,
    unit: String,
    pct_of_rec: f32,
    foods: Vec<DeficitFood>,
}

#[tauri::command]
fn load_dataset(dir: String, state: State<Mutex<AppState>>) -> Result<LoadedDatasetInfo, String> {
    let path = PathBuf::from(&dir);
    let (meta, units) = parse_sprache(&path.join("sprache.dat"))?;
    let (headings, activities) = parse_sprache_extras(&path.join("sprache.dat")).unwrap_or_default();
    let foods = parse_bls(&path.join("bls.dat"), &units)?;
    let by_code: HashMap<String, usize> = foods
        .iter()
        .enumerate()
        .map(|(i, f)| (f.code.clone(), i))
        .collect();
    let groups = parse_gruppen(&path.join("gruppen.dat")).unwrap_or_default();
    let deckung = parse_deckung(&path.join("DECKUNG.DAT")).unwrap_or_default();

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
    let presets = nutrient_presets()
        .into_iter()
        .map(|(name, indices)| PresetInfo {
            name: name.to_string(),
            indices,
        })
        .collect();

    let mut st = state.lock().map_err(|_| "State lock failed")?;
    st.data_dir = Some(path);
    st.meta = meta.clone();
    st.foods = foods;
    st.by_code = by_code;
    st.groups = groups.clone();
    st.rec_files = rec_files;
    st.headings = headings.clone();
    st.activities = activities.clone();
    st.deckung = deckung;

    Ok(LoadedDatasetInfo {
        data_dir: dir,
        food_count,
        groups,
        rec_files: rec_labels,
        meta,
        presets,
        headings,
        activities,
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
fn search_foods_advanced_cmd(
    query: String,
    group_prefixes: Vec<String>,
    criteria: Vec<NutrientCriterion>,
    use_normal_portion: bool,
    limit: usize,
    state: State<Mutex<AppState>>,
) -> Result<Vec<FoodSearchHit>, String> {
    let st = state.lock().map_err(|_| "State lock failed")?;
    Ok(search_foods_advanced(
        &st.foods,
        &query,
        &group_prefixes,
        &criteria,
        use_normal_portion,
        limit,
    ))
}

#[tauri::command]
fn import_epl(path: String, state: State<Mutex<AppState>>) -> Result<Vec<DietItem>, String> {
    let st = state.lock().map_err(|_| "State lock failed")?;
    parse_diet_epl(&PathBuf::from(path), &st.by_code, &st.foods)
}

#[tauri::command]
fn import_epl_grid(path: String, state: State<Mutex<AppState>>) -> Result<LoadedGridPlan, String> {
    let st = state.lock().map_err(|_| "State lock failed")?;
    let (rows, footer_lines) = parse_diet_epl_grid(&PathBuf::from(path), &st.by_code, &st.foods)?;
    Ok(LoadedGridPlan { rows, footer_lines })
}

#[tauri::command]
fn save_epl(path: String, items: Vec<DietItem>) -> Result<(), String> {
    let content = export_diet_epl(&items);
    fs::write(path, encode_cp1252(&content)).map_err(|e| format!("Failed saving .epl: {e}"))
}

#[tauri::command]
fn save_epl_grid(path: String, rows: Vec<GridRow>, footer_lines: Vec<String>) -> Result<(), String> {
    let content = export_diet_epl_grid(&rows, &footer_lines);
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

#[tauri::command]
fn compute_workspace(
    rows: Vec<GridRow>,
    active_row: usize,
    display_indices: Vec<usize>,
    rec_file: String,
    rec_group_index: usize,
    kcal: bool,
    days: u32,
    use_12_30_58: bool,
    target_energy_kcal: Option<f32>,
    display_mode: String,
    state: State<Mutex<AppState>>,
) -> Result<WorkspaceAnalysis, String> {
    let st = state.lock().map_err(|_| "State lock failed")?;
    if st.meta.is_empty() {
        return Err("Dataset not loaded".into());
    }
    let rec_group = st
        .rec_files
        .get(&rec_file)
        .and_then(|v| v.get(rec_group_index));
    let grid_values = compute_row_values(&rows, &display_indices, &st.by_code, &st.foods, kcal);
    let analysis = match display_mode.as_str() {
        "FA" => analyze_single_food(
            &rows,
            active_row,
            &st.by_code,
            &st.foods,
            &st.meta,
            rec_group,
            &display_indices,
            kcal,
            use_12_30_58,
            target_energy_kcal,
        ),
        "MA" => analyze_meal(
            &rows,
            active_row,
            &st.by_code,
            &st.foods,
            &st.meta,
            rec_group,
            &display_indices,
            kcal,
            use_12_30_58,
            target_energy_kcal,
        ),
        _ => {
            let items = rows_to_diet_items(&rows);
            analyze_plan_with_indices(
                &items,
                &st.by_code,
                &st.foods,
                &st.meta,
                rec_group,
                &display_indices,
                kcal,
                days,
                use_12_30_58,
                target_energy_kcal,
            )
        }
    };
    let selected_food = rows
        .get(active_row)
        .filter(|r| r.kind == crate::core::GridRowKind::Food)
        .and_then(|r| {
            st.by_code.get(&r.code).map(|&idx| {
                let f = &st.foods[idx];
                SelectedFoodMeta {
                    row_no: Some(idx + 1),
                    code: f.code.clone(),
                    name: f.name.clone(),
                    default_portion_g: f.default_portion_g,
                    portions: f.portions.clone(),
                }
            })
        });
    Ok(WorkspaceAnalysis {
        grid_values,
        analysis,
        selected_food,
    })
}

#[tauri::command]
fn compute_energy_req(input: EnergyInput) -> EnergyOutput {
    compute_energy_requirement(&input)
}

#[tauri::command]
fn get_deficit_foods(
    rows: Vec<GridRow>,
    display_indices: Vec<usize>,
    rec_file: String,
    rec_group_index: usize,
    kcal: bool,
    days: u32,
    use_12_30_58: bool,
    target_energy_kcal: Option<f32>,
    state: State<Mutex<AppState>>,
) -> Result<Vec<DeficitGroup>, String> {
    let st = state.lock().map_err(|_| "State lock failed")?;
    let items = rows_to_diet_items(&rows);
    let rec_group = st
        .rec_files
        .get(&rec_file)
        .and_then(|v| v.get(rec_group_index));
    let analysis = analyze_plan_with_indices(
        &items,
        &st.by_code,
        &st.foods,
        &st.meta,
        rec_group,
        &display_indices,
        kcal,
        days,
        use_12_30_58,
        target_energy_kcal,
    );
    let mut out = Vec::new();
    for nr in &analysis.rows {
        let Some(pct) = nr.pct_of_rec else { continue };
        if pct >= 100.0 {
            continue;
        }
        let m_lower = st.meta[nr.index].name.to_lowercase();
        let s_lower = st.meta[nr.index].short_name.to_lowercase();
        let codes = st
            .deckung
            .iter()
            .find(|(title, _)| {
                m_lower.contains(title) || title.contains(&s_lower) || s_lower.contains(title)
            })
            .map(|(_, c)| c.clone())
            .unwrap_or_default();
        if codes.is_empty() {
            continue;
        }
        let foods = codes
            .into_iter()
            .filter_map(|c| {
                st.by_code.get(&c).map(|&idx| {
                    let f = &st.foods[idx];
                    let raw = f.nutrients[nr.index].max(0.0);
                    let v = if nr.index == 0 && kcal {
                        raw / KCAL_FACTOR
                    } else {
                        raw
                    };
                    DeficitFood {
                        code: f.code.clone(),
                        name: f.name.clone(),
                        amount_per_100g: v,
                    }
                })
            })
            .collect();
        out.push(DeficitGroup {
            nutrient_name: st.meta[nr.index].name.clone(),
            unit: nr.unit.clone(),
            pct_of_rec: pct,
            foods,
        });
    }
    Ok(out)
}

#[tauri::command]
fn get_food_group_distribution(
    rows: Vec<GridRow>,
    display_indices: Vec<usize>,
    kcal: bool,
    state: State<Mutex<AppState>>,
) -> Result<Vec<FoodGroupDistRow>, String> {
    let st = state.lock().map_err(|_| "State lock failed")?;
    let items = rows_to_diet_items(&rows);
    Ok(compute_food_group_distribution(
        &items,
        &st.by_code,
        &st.foods,
        &st.groups,
        &display_indices,
        kcal,
    ))
}

#[tauri::command]
fn get_recommendations_table(
    rec_file: String,
    state: State<Mutex<AppState>>,
) -> Result<Vec<RecGroup>, String> {
    let st = state.lock().map_err(|_| "State lock failed")?;
    Ok(st.rec_files.get(&rec_file).cloned().unwrap_or_default())
}

#[tauri::command]
fn save_recommendations_table(
    rec_file: String,
    groups: Vec<RecGroup>,
    state: State<Mutex<AppState>>,
) -> Result<(), String> {
    let mut st = state.lock().map_err(|_| "State lock failed")?;
    let dir = st.data_dir.clone().ok_or("Dataset not loaded")?;
    save_rcd(&dir.join(&rec_file), &groups)?;
    st.rec_files.insert(rec_file, groups);
    Ok(())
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
            headings: Vec::new(),
            activities: Vec::new(),
            deckung: Vec::new(),
        }))
        .invoke_handler(tauri::generate_handler![
            load_dataset,
            search_foods,
            search_foods_advanced_cmd,
            import_epl,
            import_epl_grid,
            save_epl,
            save_epl_grid,
            save_csv,
            compute_plan,
            compute_workspace,
            compute_energy_req,
            get_deficit_foods,
            get_food_group_distribution,
            get_recommendations_table,
            save_recommendations_table
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
