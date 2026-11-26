#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

pub mod core;

use crate::core::{
    analyze_meal, analyze_plan_with_indices, analyze_single_food, compute_anthro_metrics,
    compute_energy_requirement, compute_food_group_distribution, compute_nutrient_stats,
    compute_recipe_nutrients, compute_row_values, encode_cp1252, export_diet_epl_grid,
    export_foods_txt, import_foods_txt, nutrient_presets, parse_ant_new, parse_anthro_children,
    parse_bls, parse_deckung, parse_diet_epl, parse_diet_epl_grid, parse_epl_days, parse_gruppen,
    parse_interview, parse_rcd, parse_retention_schemes, parse_rezepte, parse_sprache,
    parse_sprache_extras, parse_sprache_main_groups, rows_to_diet_items, save_anthro_children,
    save_bls, save_rcd, save_rezepte, save_sprache_full, search_foods_advanced,
    simulate_weight_curve, AnthroChild, AnthroResult, DietItem, EnergyInput, EnergyOutput,
    FoodGroupDistRow, FoodRecord, FoodSearchHit, GridRow, InterviewNode, LmsRow,
    NutrientCriterion, NutrientMeta, PlanAnalysis, PortionOption, RecGroup, RecipeEntry,
    RetentionScheme, RowDisplayValues, WeightCurveInput, WeightCurveOutput, KCAL_FACTOR,
};
use std::collections::HashMap;
use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::State;

struct AppState {
    data_dir: Option<PathBuf>,
    meta: Vec<NutrientMeta>,
    units: HashMap<u8, String>,
    foods: Vec<FoodRecord>,
    by_code: HashMap<String, usize>,
    groups: Vec<(String, String)>,
    rec_files: HashMap<String, Vec<RecGroup>>,
    headings: Vec<String>,
    activities: Vec<(u32, String)>,
    deckung: Vec<(String, Vec<String>)>,
    recipes: HashMap<String, RecipeEntry>,
    retention: Vec<RetentionScheme>,
    lms: Vec<LmsRow>,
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
    nutrient_stats: Vec<[f32; 4]>,
    presets: Vec<PresetInfo>,
    headings: Vec<String>,
    activities: Vec<(u32, String)>,
    portion_units: Vec<String>,
    retention: Vec<RetentionScheme>,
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
    kitchen_waste: u8,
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
    let main_groups = parse_sprache_main_groups(&path.join("sprache.dat")).unwrap_or_default();
    let groups = if !main_groups.is_empty() {
        main_groups
    } else {
        parse_gruppen(&path.join("gruppen.dat")).unwrap_or_default()
    };
    let deckung = parse_deckung(&path.join("DECKUNG.DAT")).unwrap_or_default();
    let recipes = parse_rezepte(&path.join("rezepte.dat")).unwrap_or_default();
    let retention = parse_retention_schemes(&path.join("Naehrstoff_Erhaltung.dat")).unwrap_or_default();
    let lms = parse_ant_new(&path.join("ant_new.dat")).unwrap_or_default();
    let nutrient_stats = compute_nutrient_stats(&foods);
    let mut unit_pairs: Vec<(u8, String)> = units.iter().map(|(&k, v)| (k, v.clone())).collect();
    unit_pairs.sort_by_key(|x| x.0);
    let portion_units: Vec<String> = unit_pairs.into_iter().map(|x| x.1).collect();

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
    st.units = units;
    st.foods = foods;
    st.by_code = by_code;
    st.groups = groups.clone();
    st.rec_files = rec_files;
    st.headings = headings.clone();
    st.activities = activities.clone();
    st.deckung = deckung;
    st.recipes = recipes;
    st.retention = retention.clone();
    st.lms = lms;

    Ok(LoadedDatasetInfo {
        data_dir: dir,
        food_count,
        groups,
        rec_files: rec_labels,
        meta,
        nutrient_stats,
        presets,
        headings,
        activities,
        portion_units,
        retention,
    })
}

#[tauri::command]
fn search_foods_advanced_cmd(
    query: String,
    group_prefixes: Vec<String>,
    criteria: Vec<NutrientCriterion>,
    use_normal_portion: bool,
    kcal: Option<bool>,
    tolerance_pct: Option<f32>,
    sort_by_group: Option<bool>,
    display_indices: Option<Vec<usize>>,
    sort_mode: Option<String>,
    limit: usize,
    state: State<Mutex<AppState>>,
) -> Result<Vec<FoodSearchHit>, String> {
    let st = state.lock().map_err(|_| "State lock failed")?;
    let indices = display_indices.unwrap_or_default();
    let tol = tolerance_pct.unwrap_or(10.0);
    Ok(search_foods_advanced(
        &st.foods,
        &query,
        &group_prefixes,
        &criteria,
        use_normal_portion,
        kcal.unwrap_or(true),
        if tol <= 0.0 { 10.0 } else { tol },
        sort_by_group.unwrap_or(false),
        &indices,
        sort_mode.as_deref().unwrap_or("none"),
        limit,
    ))
}

#[tauri::command]
fn import_epl_grid(path: String, state: State<Mutex<AppState>>) -> Result<LoadedGridPlan, String> {
    let st = state.lock().map_err(|_| "State lock failed")?;
    let (rows, footer_lines) = parse_diet_epl_grid(&PathBuf::from(path), &st.by_code, &st.foods)?;
    Ok(LoadedGridPlan { rows, footer_lines })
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
            days,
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
                    kitchen_waste: f.kitchen_waste,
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
fn simulate_weight_curve_cmd(input: WeightCurveInput) -> WeightCurveOutput {
    simulate_weight_curve(&input)
}

#[tauri::command]
fn get_recipe_composition(
    code: String,
    state: State<Mutex<AppState>>,
) -> Result<Option<RecipeEntry>, String> {
    let st = state.lock().map_err(|_| "State lock failed")?;
    Ok(st.recipes.get(code.trim()).cloned())
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct NutrientSortBar {
    label: String,
    sublabel: String,
    amount: f32,
    pct_of_total: f32,
}

#[tauri::command]
fn compute_nutrient_sorting_cmd(
    rows: Vec<GridRow>,
    epl_paths: Vec<String>,
    nutrient_index: usize,
    by_group: bool,
    kcal: bool,
    days: u32,
    state: State<Mutex<AppState>>,
) -> Result<(Vec<NutrientSortBar>, String, String), String> {
    let st = state.lock().map_err(|_| "State lock failed")?;
    let unit = if nutrient_index == 0 && kcal {
        "kcal".to_string()
    } else {
        st.meta.get(nutrient_index).map(|m| m.unit.clone()).unwrap_or_default()
    };
    let name = st.meta.get(nutrient_index).map(|m| m.name.clone()).unwrap_or_default();
    let d = days.max(1) as f32;

    let item_val = |code: &str, grams: f32| -> f32 {
        let Some(&idx) = st.by_code.get(code) else { return 0.0; };
        let raw = *st.foods[idx].nutrients.get(nutrient_index).unwrap_or(&-1.0);
        if raw < 0.0 {
            return 0.0;
        }
        let v = if nutrient_index == 0 && kcal { raw / KCAL_FACTOR } else { raw };
        (v / 100.0) * grams / d
    };

    let mut bars: Vec<NutrientSortBar> = if !epl_paths.is_empty() {
        let mut out = Vec::new();
        for p in &epl_paths {
            let pb = PathBuf::from(p);
            if let Ok((_, footers)) = parse_diet_epl_grid(&pb, &st.by_code, &st.foods) {
                let ext_days = parse_epl_days(&footers) as f32;
                if let Ok(items) = parse_diet_epl(&pb, &st.by_code, &st.foods) {
                    let sum: f32 = items.iter().map(|it| item_val(&it.code, it.grams) * d / ext_days).sum();
                    let fname = pb.file_name().and_then(|s| s.to_str()).unwrap_or(p).to_string();
                    out.push(NutrientSortBar { label: fname, sublabel: String::new(), amount: sum, pct_of_total: 0.0 });
                }
            }
        }
        out
    } else if by_group {
        let mut map: HashMap<String, f32> = HashMap::new();
        for it in rows_to_diet_items(&rows) {
            let pfx: String = it.code.chars().take(1).collect::<String>().to_uppercase();
            if !pfx.is_empty() {
                *map.entry(pfx).or_insert(0.0) += item_val(&it.code, it.grams);
            }
        }
        map.into_iter()
            .filter(|(_, v)| *v > 0.0)
            .map(|(code, amount)| {
                let lbl = st.groups.iter().find(|(k, _)| k.starts_with(&code)).map(|(_, l)| format!("({code}) {l}")).unwrap_or(code);
                NutrientSortBar { label: lbl, sublabel: String::new(), amount, pct_of_total: 0.0 }
            })
            .collect()
    } else {
        let mut map: HashMap<String, (String, f32)> = HashMap::new();
        for it in rows_to_diet_items(&rows) {
            let v = item_val(&it.code, it.grams);
            let e = map.entry(it.code.clone()).or_insert_with(|| (it.name.clone(), 0.0));
            e.1 += v;
        }
        map.into_iter()
            .filter(|(_, (_, v))| *v > 0.0)
            .map(|(code, (nm, amount))| NutrientSortBar { label: nm, sublabel: code, amount, pct_of_total: 0.0 })
            .collect()
    };

    bars.sort_by(|a, b| b.amount.partial_cmp(&a.amount).unwrap_or(std::cmp::Ordering::Equal));
    let total: f32 = bars.iter().map(|b| b.amount).sum();
    if total > 0.0 {
        for b in &mut bars {
            b.pct_of_total = b.amount / total * 100.0;
        }
    }
    Ok((bars, name, unit))
}

#[tauri::command]
fn write_and_open_rtf(
    path: Option<String>,
    content: String,
    state: State<Mutex<AppState>>,
) -> Result<String, String> {
    let base_dir = {
        let st = state.lock().map_err(|_| "State lock failed")?;
        st.data_dir.clone().unwrap_or_else(std::env::temp_dir)
    };
    let raw_name = path
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "noname.rtf".to_string());
    let req_path = PathBuf::from(&raw_name);
    let mut target = if req_path.is_absolute() { req_path } else { base_dir.join(&req_path) };
    if target.extension().is_none() {
        target.set_extension("rtf");
    }
    let bytes = encode_cp1252(&content);
    if fs::write(&target, &bytes).is_err() {
        let stem = target.file_stem().and_then(|s| s.to_str()).unwrap_or("noname");
        target = std::env::temp_dir().join(format!("{stem}_{}.rtf", std::process::id()));
        fs::write(&target, &bytes).map_err(|e| format!("Failed saving RTF: {e}"))?;
    }
    let out_str = target.to_string_lossy().to_string();
    // Avoid cmd.exe shell parsing of user-supplied filenames; explorer/open launch directly.
    #[cfg(target_os = "windows")]
    {
        let _ = std::process::Command::new("explorer").arg(&out_str).spawn();
    }
    #[cfg(target_os = "macos")]
    {
        let _ = std::process::Command::new("open").arg(&out_str).spawn();
    }
    #[cfg(target_os = "linux")]
    {
        let _ = std::process::Command::new("xdg-open").arg(&out_str).spawn();
    }
    Ok(out_str)
}

#[tauri::command]
fn list_template_dots(state: State<Mutex<AppState>>) -> Result<Vec<String>, String> {
    let st = state.lock().map_err(|_| "State lock failed")?;
    let Some(dir) = st.data_dir.as_ref() else {
        return Ok(vec!["template.dot".into()]);
    };
    let mut out = Vec::new();
    if let Ok(rd) = fs::read_dir(dir) {
        for ent in rd.flatten() {
            let p = ent.path();
            if p.extension().and_then(|e| e.to_str()).is_some_and(|e| e.eq_ignore_ascii_case("dot")) {
                if let Some(nm) = p.file_name().and_then(|s| s.to_str()) {
                    out.push(nm.to_string());
                }
            }
        }
    }
    out.sort();
    if out.is_empty() {
        out.push("template.dot".into());
    }
    Ok(out)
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
            .find(|(title, _)| title == &m_lower || title == &s_lower)
            .or_else(|| {
                st.deckung
                    .iter()
                    .find(|(title, _)| m_lower.contains(title) || s_lower.contains(title))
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

#[tauri::command]
fn reset_recommendations_table(
    rec_file: String,
    state: State<Mutex<AppState>>,
) -> Result<Vec<RecGroup>, String> {
    let mut st = state.lock().map_err(|_| "State lock failed")?;
    let dir = st.data_dir.clone().ok_or("Dataset not loaded")?;
    let org = dir.join(format!("{rec_file}.org"));
    let src = if org.exists() { org } else { dir.join(&rec_file) };
    let groups = parse_rcd(&src)?;
    st.rec_files.insert(rec_file, groups.clone());
    Ok(groups)
}

#[tauri::command]
fn get_all_foods_cmd(state: State<Mutex<AppState>>) -> Result<Vec<FoodRecord>, String> {
    let st = state.lock().map_err(|_| "State lock failed")?;
    Ok(st.foods.clone())
}

#[tauri::command]
fn save_bls_foods_cmd(foods: Vec<FoodRecord>, state: State<Mutex<AppState>>) -> Result<(), String> {
    let mut st = state.lock().map_err(|_| "State lock failed")?;
    let dir = st.data_dir.clone().ok_or("Dataset not loaded")?;
    save_bls(&dir.join("bls.dat"), &st.units, &foods)?;
    st.by_code = foods.iter().enumerate().map(|(i, f)| (f.code.clone(), i)).collect();
    st.foods = foods;
    Ok(())
}

#[tauri::command]
fn export_foods_txt_cmd(path: Option<String>, state: State<Mutex<AppState>>) -> Result<String, String> {
    let st = state.lock().map_err(|_| "State lock failed")?;
    let dir = st.data_dir.clone().ok_or("Dataset not loaded")?;
    let target = path.filter(|s| !s.trim().is_empty()).map(PathBuf::from).unwrap_or_else(|| dir.join("lebensmittel.txt"));
    export_foods_txt(&target, &st.foods)?;
    Ok(target.to_string_lossy().to_string())
}

#[tauri::command]
fn import_foods_txt_cmd(path: Option<String>, state: State<Mutex<AppState>>) -> Result<usize, String> {
    let mut st = state.lock().map_err(|_| "State lock failed")?;
    let dir = st.data_dir.clone().ok_or("Dataset not loaded")?;
    let src = path.filter(|s| !s.trim().is_empty()).map(PathBuf::from).unwrap_or_else(|| dir.join("lebensmittel.txt"));
    let imported = import_foods_txt(&src)?;
    let count = imported.len();
    for f in imported {
        if let Some(&idx) = st.by_code.get(&f.code) {
            st.foods[idx] = f;
        } else {
            let new_idx = st.foods.len();
            st.by_code.insert(f.code.clone(), new_idx);
            st.foods.push(f);
        }
    }
    save_bls(&dir.join("bls.dat"), &st.units, &st.foods)?;
    Ok(count)
}

#[tauri::command]
fn list_fta_files_cmd(state: State<Mutex<AppState>>) -> Result<Vec<String>, String> {
    let st = state.lock().map_err(|_| "State lock failed")?;
    let dir = st.data_dir.clone().ok_or("Dataset not loaded")?;
    let mut out = Vec::new();
    if let Ok(rd) = fs::read_dir(dir) {
        for ent in rd.flatten() {
            let p = ent.path();
            if p.extension().and_then(|e| e.to_str()).is_some_and(|e| e.eq_ignore_ascii_case("fta")) {
                if let Some(nm) = p.file_name().and_then(|s| s.to_str()) {
                    out.push(nm.to_string());
                }
            }
        }
    }
    out.sort();
    Ok(out)
}

#[tauri::command]
fn load_fta_foods_cmd(file_name: String, state: State<Mutex<AppState>>) -> Result<Vec<FoodRecord>, String> {
    let st = state.lock().map_err(|_| "State lock failed")?;
    let dir = st.data_dir.clone().ok_or("Dataset not loaded")?;
    let path = dir.join(&file_name);
    parse_bls(&path, &st.units).or_else(|_| import_foods_txt(&path))
}

#[tauri::command]
fn get_recipes_cmd(state: State<Mutex<AppState>>) -> Result<Vec<RecipeEntry>, String> {
    let st = state.lock().map_err(|_| "State lock failed")?;
    let mut list: Vec<RecipeEntry> = st.recipes.values().cloned().collect();
    list.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    Ok(list)
}

#[tauri::command]
fn save_recipe_cmd(
    recipe: RecipeEntry,
    yield_ratio: f32,
    retention_factors: Vec<f32>,
    state: State<Mutex<AppState>>,
) -> Result<FoodRecord, String> {
    let mut st = state.lock().map_err(|_| "State lock failed")?;
    let dir = st.data_dir.clone().ok_or("Dataset not loaded")?;
    let nutrients = compute_recipe_nutrients(&recipe.ingredients, &st.by_code, &st.foods, yield_ratio, &retention_factors);
    let total_raw: f32 = recipe.ingredients.iter().map(|i| i.grams.max(0.0)).sum();
    let rec_food = FoodRecord {
        code: recipe.code.clone(),
        name: recipe.name.clone(),
        nutrients,
        default_portion_g: if total_raw > 0.0 { total_raw * yield_ratio.max(0.01) } else { 100.0 },
        portions: Vec::new(),
        kitchen_waste: 0,
    };
    st.recipes.insert(recipe.code.clone(), recipe);
    let all_recipes: Vec<RecipeEntry> = st.recipes.values().cloned().collect();
    save_rezepte(&dir.join("rezepte.dat"), &all_recipes)?;
    if let Some(&idx) = st.by_code.get(&rec_food.code) {
        st.foods[idx] = rec_food.clone();
    } else {
        let new_idx = st.foods.len();
        st.by_code.insert(rec_food.code.clone(), new_idx);
        st.foods.push(rec_food.clone());
    }
    save_bls(&dir.join("bls.dat"), &st.units, &st.foods)?;
    Ok(rec_food)
}

#[tauri::command]
fn save_sprache_cmd(
    meta: Vec<NutrientMeta>,
    headings: Vec<String>,
    activities: Vec<(u32, String)>,
    state: State<Mutex<AppState>>,
) -> Result<(), String> {
    let mut st = state.lock().map_err(|_| "State lock failed")?;
    let dir = st.data_dir.clone().ok_or("Dataset not loaded")?;
    save_sprache_full(&dir.join("sprache.dat"), &meta, &headings, &activities)?;
    st.meta = meta;
    st.headings = headings;
    st.activities = activities;
    Ok(())
}

#[tauri::command]
fn run_multi_analysis_cmd(
    paths: Vec<String>,
    display_indices: Vec<usize>,
    rec_file: String,
    rec_group_index: usize,
    kcal: bool,
    use_12_30_58: bool,
    state: State<Mutex<AppState>>,
) -> Result<Vec<(String, u32, Vec<(String, f32, Option<f32>)>)>, String> {
    let st = state.lock().map_err(|_| "State lock failed")?;
    let rec_group = st.rec_files.get(&rec_file).and_then(|v| v.get(rec_group_index));
    let mut out = Vec::new();
    for p in &paths {
        let pb = PathBuf::from(p);
        let (rows, footers) = parse_diet_epl_grid(&pb, &st.by_code, &st.foods)?;
        let days = parse_epl_days(&footers);
        let items = rows_to_diet_items(&rows);
        let plan = analyze_plan_with_indices(&items, &st.by_code, &st.foods, &st.meta, rec_group, &display_indices, kcal, days, use_12_30_58, None);
        let fname = pb.file_name().and_then(|s| s.to_str()).unwrap_or(p).to_string();
        let vals = plan.rows.into_iter().map(|r| (r.name, r.amount, r.pct_of_rec)).collect();
        out.push((fname, days, vals));
    }
    Ok(out)
}

#[tauri::command]
fn build_shopping_list_cmd(paths: Vec<String>, factor: f32, state: State<Mutex<AppState>>) -> Result<Vec<DietItem>, String> {
    let st = state.lock().map_err(|_| "State lock failed")?;
    let mut sums: HashMap<String, (String, f32)> = HashMap::new();
    let mul = if factor > 0.0 { factor } else { 1.0 };
    for p in &paths {
        for it in parse_diet_epl(&PathBuf::from(p), &st.by_code, &st.foods)? {
            let e = sums.entry(it.code).or_insert_with(|| (it.name, 0.0));
            e.1 += it.grams * mul;
        }
    }
    let mut out: Vec<DietItem> = sums.into_iter().map(|(code, (name, grams))| DietItem { meal: String::new(), grams, code, name }).collect();
    out.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    Ok(out)
}

#[tauri::command]
fn load_foodfreq_cmd(state: State<Mutex<AppState>>) -> Result<LoadedGridPlan, String> {
    let st = state.lock().map_err(|_| "State lock failed")?;
    let dir = st.data_dir.clone().ok_or("Dataset not loaded")?;
    let (rows, footer_lines) = parse_diet_epl_grid(&dir.join("foodfreq.dat"), &st.by_code, &st.foods)?;
    Ok(LoadedGridPlan { rows, footer_lines })
}

#[tauri::command]
fn load_interview_cmd(state: State<Mutex<AppState>>) -> Result<Vec<InterviewNode>, String> {
    let st = state.lock().map_err(|_| "State lock failed")?;
    let dir = st.data_dir.clone().ok_or("Dataset not loaded")?;
    parse_interview(&dir.join("intervie.dat"))
}

#[tauri::command]
fn import_previous_version_cmd(
    src_dir: String,
    import_foods: bool,
    import_def: Option<bool>,
    import_rcd: bool,
    import_ffq: bool,
    state: State<Mutex<AppState>>,
) -> Result<Vec<String>, String> {
    let st = state.lock().map_err(|_| "State lock failed")?;
    let dst_dir = st.data_dir.clone().ok_or("Dataset not loaded")?;
    let src = PathBuf::from(src_dir);
    let mut copied = Vec::new();
    let mut try_cp = |name: &str| {
        let s = src.join(name);
        if s.exists() && fs::copy(&s, dst_dir.join(name)).is_ok() {
            copied.push(name.to_string());
        }
    };
    if import_foods {
        try_cp("bls.dat");
        try_cp("rezepte.dat");
    }
    if import_def.unwrap_or(false) {
        try_cp("deckung.dat");
    }
    if import_rcd {
        for rcd in ["dge2000.rcd", "dge.rcd", "fao-who.rcd", "rda.rcd"] {
            try_cp(rcd);
        }
    }
    if import_ffq {
        try_cp("foodfreq.dat");
    }
    Ok(copied)
}

#[tauri::command]
fn load_anthro_children_cmd(state: State<Mutex<AppState>>) -> Result<Vec<AnthroChild>, String> {
    let st = state.lock().map_err(|_| "State lock failed")?;
    let dir = st.data_dir.clone().ok_or("Dataset not loaded")?;
    parse_anthro_children(&dir.join("anthro_data.dat"))
}

#[tauri::command]
fn save_anthro_children_cmd(children: Vec<AnthroChild>, state: State<Mutex<AppState>>) -> Result<(), String> {
    let st = state.lock().map_err(|_| "State lock failed")?;
    let dir = st.data_dir.clone().ok_or("Dataset not loaded")?;
    save_anthro_children(&dir.join("anthro_data.dat"), &children)
}

#[tauri::command]
fn compute_anthro_cmd(sex: String, age_days: f32, weight_kg: f32, height_cm: f32, state: State<Mutex<AppState>>) -> Result<AnthroResult, String> {
    let st = state.lock().map_err(|_| "State lock failed")?;
    if st.lms.len() < 1604 {
        return Err("ant_new.dat LMS reference table not loaded".into());
    }
    Ok(compute_anthro_metrics(&st.lms, &sex, age_days, weight_kg, height_cm))
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(Mutex::new(AppState {
            data_dir: None,
            meta: Vec::new(),
            units: HashMap::new(),
            foods: Vec::new(),
            by_code: HashMap::new(),
            groups: Vec::new(),
            rec_files: HashMap::new(),
            headings: Vec::new(),
            activities: Vec::new(),
            deckung: Vec::new(),
            recipes: HashMap::new(),
            retention: Vec::new(),
            lms: Vec::new(),
        }))
        .invoke_handler(tauri::generate_handler![
            load_dataset,
            search_foods_advanced_cmd,
            import_epl_grid,
            save_epl_grid,
            save_csv,
            write_and_open_rtf,
            list_template_dots,
            compute_workspace,
            compute_energy_req,
            simulate_weight_curve_cmd,
            get_recipe_composition,
            compute_nutrient_sorting_cmd,
            get_deficit_foods,
            get_food_group_distribution,
            get_recommendations_table,
            save_recommendations_table,
            reset_recommendations_table,
            get_all_foods_cmd,
            save_bls_foods_cmd,
            export_foods_txt_cmd,
            import_foods_txt_cmd,
            list_fta_files_cmd,
            load_fta_foods_cmd,
            get_recipes_cmd,
            save_recipe_cmd,
            save_sprache_cmd,
            run_multi_analysis_cmd,
            build_shopping_list_cmd,
            load_foodfreq_cmd,
            load_interview_cmd,
            import_previous_version_cmd,
            load_anthro_children_cmd,
            save_anthro_children_cmd,
            compute_anthro_cmd
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
