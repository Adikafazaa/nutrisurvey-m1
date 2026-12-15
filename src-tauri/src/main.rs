#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

pub mod ai;
pub mod ai_tools;
pub mod autosave;
pub mod core;

use crate::core::{
    analyze_meal, analyze_plan_with_indices, analyze_single_food, build_recipe_workspace, calculate_totals,
    compute_anthro_curve_series, compute_anthro_metrics_with_opts, compute_energy_requirement,
    compute_food_group_distribution, compute_food_group_distribution_detailed, compute_nutrient_sorting,
    compute_nutrient_stats, compute_nutrient_stats_for_groups, compute_row_values,
    compute_single_nutrients_report, encode_cp1252, export_diet_epl_grid,
    export_foodfreq_grid, export_foods_txt, export_interview, find_food_picture_data_url, import_foods_txt,
    import_fta_records, import_previous_version, is_food_code_used_in_rezepte, load_fta_items_with_flags, macro_energy_pct, nutrient_presets,
    parse_ant_new, parse_anthro_children, parse_anthro_who2005, parse_bls, parse_deckung,
    parse_diet_epl, parse_diet_epl_grid, parse_diet_epl_grid_opts, parse_epl_days,
    parse_epl_rec_and_profile, parse_foodfreq_print_lines, parse_gruppen,
    parse_gruppen_tree, parse_interview, parse_rcd, parse_retention_schemes, parse_rezepte,
    parse_sprache, parse_sprache_extras, parse_sprache_main_groups, parse_winebis_defaults,
    prune_rezepte_against_foods,
    read_lm_info_entry, recalculate_all_recipes_to_disk, reset_rcd_from_org, reset_sprache_from_org,
    resolve_data_file, resolve_deckung_path, rows_to_diet_items,
    sanitize_display_indices, save_anthro_children, save_bls, save_changed_recipe_to_disk,
    save_deckung, save_rcd_file, save_record_as_recipe_to_disk, save_sprache_full,
    search_foods_advanced, search_foods_nutrients_native, simulate_weight_curve, unroll_recipe_items,
    validate_external_url, validate_fta_filename, write_lm_info_entry, AnthroChild,
    AnthroCurvePoint, AnthroResult, DietItem, EnergyInput, EnergyOutput, FfqPrintLine,
    FoodGroupDistRow, FoodGroupDistributionReport, FoodGroupTree, FoodRecord, FoodSearchHit, FtaLoadItem,
    GridRow, GridRowKind, ImportPrevOpts, InterviewNode, LmsRow, MacroPct, NativeNutrientSearchRow, NutrientCriterion, NutrientMeta,
    NutrientSortBar, NutrientSummaryRow, PlanAnalysis, PortionOption, RecGroup, RecalculateRecipesResult,
    RecipeEntry, RecipeIngredient, RecipeWorkspaceData,
    RetentionScheme, RowDisplayValues, WeightCurveInput, WeightCurveOutput, WhoLmsRow, KCAL_FACTOR,
};
use std::collections::HashMap;
use std::fs;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use tauri::{Emitter, Manager, State};

struct AppState {
    data_dir: Option<PathBuf>,
    meta: Vec<NutrientMeta>,
    units: HashMap<u8, String>,
    foods: Vec<FoodRecord>,
    by_code: HashMap<String, usize>,
    groups: Vec<(String, String)>,
    gruppen_tree: Vec<FoodGroupTree>,
    rec_files: HashMap<String, Vec<RecGroup>>,
    headings: Vec<String>,
    occupation_count: usize,
    activities: Vec<(u32, String)>,
    deckung: Vec<(String, Vec<String>)>,
    recipes: HashMap<String, RecipeEntry>,
    retention: Vec<RetentionScheme>,
    lms: Vec<LmsRow>,
    who2005: Vec<WhoLmsRow>,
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
    available_group_prefixes: Vec<String>,
    picture_codes: Vec<String>,
    rec_files: HashMap<String, Vec<String>>,
    meta: Vec<NutrientMeta>,
    nutrient_stats: Vec<[f32; 4]>,
    presets: Vec<PresetInfo>,
    headings: Vec<String>,
    occupation_count: usize,
    activities: Vec<(u32, String)>,
    deckung: Vec<(String, Vec<String>)>,
    portion_units: Vec<String>,
    retention: Vec<RetentionScheme>,
    default_rec_file: Option<String>,
    default_use_12_30_58: Option<bool>,
    default_kcal: Option<bool>,
    default_show_portion_col: Option<bool>,
    default_print_with_diagram: Option<bool>,
    default_printout_template: Option<String>,
    default_print_indices: Option<[i32; 2]>,
    default_display_indices: Option<Vec<usize>>,
    default_presets: Option<Vec<PresetInfo>>,
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct MissingFoodLine {
    row_index: usize,
    line: String,
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct LoadedGridPlan {
    rows: Vec<GridRow>,
    footer_lines: Vec<String>,
    missing_foods: Vec<MissingFoodLine>,
    #[serde(default)]
    print_lines: Vec<FfqPrintLine>,
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct SelectedFoodMeta {
    row_no: Option<usize>,
    code: String,
    name: String,
    default_portion_g: f32,
    portions: Vec<PortionOption>,
    kitchen_waste: f32,
    #[serde(default)]
    pub has_picture: bool,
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
    energy_per_100g: f32,
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct DeficitGroup {
    nutrient_name: String,
    unit: String,
    deficit: f32,
    recommended: f32,
    pct_of_rec: f32,
    foods: Vec<DeficitFood>,
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct DeficitReport {
    has_deckung: bool,
    groups: Vec<DeficitGroup>,
}

/// Collects distinct uppercase leading food-code prefixes present in `foods` (Native `CM_Exist @ 0x5573e4`).
fn collect_available_group_prefixes(foods: &[FoodRecord]) -> Vec<String> {
    foods
        .iter()
        .filter_map(|f| {
            f.code
                .trim()
                .chars()
                .next()
                .map(|c| c.to_ascii_uppercase().to_string())
        })
        .collect::<std::collections::BTreeSet<String>>()
        .into_iter()
        .collect()
}

/// Collects food codes flagged with an associated picture in `bls.dat` (`has_picture`).
fn collect_picture_codes(foods: &[FoodRecord]) -> Vec<String> {
    foods
        .iter()
        .filter(|f| f.has_picture)
        .map(|f| f.code.clone())
        .collect()
}

#[tauri::command]
fn load_dataset(dir: String, state: State<Mutex<AppState>>) -> Result<LoadedDatasetInfo, String> {
    let path = PathBuf::from(&dir);
    let sprache_path = resolve_data_file(&path, "sprache.dat");
    let gruppen_path = resolve_data_file(&path, "gruppen.dat");
    let (meta, units) = parse_sprache(&sprache_path)?;
    let (headings, occupations, sports) = parse_sprache_extras(&sprache_path).unwrap_or_default();
    let occupation_count = occupations.len();
    let mut activities = occupations;
    activities.extend(sports);
    let foods = parse_bls(&resolve_data_file(&path, "bls.dat"), &units)?;
    let by_code: HashMap<String, usize> = foods
        .iter()
        .enumerate()
        .map(|(i, f)| (f.code.clone(), i))
        .collect();
    let main_groups = parse_sprache_main_groups(&sprache_path).unwrap_or_default();
    let groups = if !main_groups.is_empty() {
        main_groups
    } else {
        parse_gruppen(&gruppen_path).unwrap_or_default()
    };
    let gruppen_tree = parse_gruppen_tree(&gruppen_path).unwrap_or_default();
    let deckung = parse_deckung(&resolve_deckung_path(&path)).unwrap_or_default();
    let recipes = parse_rezepte(&resolve_data_file(&path, "rezepte.dat")).unwrap_or_default();
    let retention = parse_retention_schemes(&resolve_data_file(&path, "Naehrstoff_Erhaltung.dat")).unwrap_or_default();
    let lms = parse_ant_new(&resolve_data_file(&path, "ant_new.dat")).unwrap_or_default();
    let who2005 = parse_anthro_who2005(&resolve_data_file(&path, "anthro_who2005.dat")).unwrap_or_default();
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
    let available_group_prefixes = collect_available_group_prefixes(&foods);
    let picture_codes = collect_picture_codes(&foods);
    let presets: Vec<PresetInfo> = nutrient_presets()
        .into_iter()
        .map(|(name, indices)| PresetInfo {
            name: name.to_string(),
            indices: sanitize_display_indices(&indices, &meta),
        })
        .collect();

    let wb_defaults = fs::read(resolve_data_file(&path, "winebis.ini"))
        .map(|wb| parse_winebis_defaults(&wb))
        .unwrap_or_default();
    let default_rec_file = wb_defaults
        .rec_file_hint
        .and_then(|s| rec_labels.keys().find(|k| k.eq_ignore_ascii_case(&s)).cloned());
    let default_display_indices = wb_defaults
        .default_display_indices
        .map(|v| sanitize_display_indices(&v, &meta))
        .filter(|v| !v.is_empty());
    let default_presets = wb_defaults.default_presets.map(|list| {
        list.into_iter()
            .map(|(name, indices)| PresetInfo {
                name,
                indices: sanitize_display_indices(&indices, &meta),
            })
            .collect()
    });

    let mut st = state.lock().map_err(|_| "State lock failed")?;
    st.data_dir = Some(path);
    st.meta = meta.clone();
    st.units = units;
    st.foods = foods;
    st.by_code = by_code;
    st.groups = groups.clone();
    st.gruppen_tree = gruppen_tree;
    st.rec_files = rec_files;
    st.headings = headings.clone();
    st.occupation_count = occupation_count;
    st.activities = activities.clone();
    st.deckung = deckung.clone();
    st.recipes = recipes;
    st.retention = retention.clone();
    st.lms = lms;
    st.who2005 = who2005;

    Ok(LoadedDatasetInfo {
        data_dir: dir,
        food_count,
        groups,
        available_group_prefixes,
        picture_codes,
        rec_files: rec_labels,
        meta,
        nutrient_stats,
        presets,
        headings,
        occupation_count,
        activities,
        deckung,
        portion_units,
        retention,
        default_rec_file,
        default_use_12_30_58: wb_defaults.use_12_30_58,
        default_kcal: wb_defaults.kcal,
        default_show_portion_col: wb_defaults.show_portion_col,
        default_print_with_diagram: wb_defaults.print_with_diagram,
        default_printout_template: wb_defaults.printout_template,
        default_print_indices: wb_defaults.print_indices,
        default_display_indices,
        default_presets,
    })
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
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
fn compute_nutrient_stats_for_groups_cmd(
    group_prefixes: Vec<String>,
    state: State<Mutex<AppState>>,
) -> Result<Vec<[f32; 2]>, String> {
    let st = state.lock().map_err(|_| "State lock failed")?;
    Ok(compute_nutrient_stats_for_groups(&st.foods, &group_prefixes))
}

#[tauri::command]
fn search_foods_nutrients_cmd(
    mode: String,
    group_prefixes: Vec<String>,
    criteria: Vec<NutrientCriterion>,
    use_normal_portion: bool,
    kcal: bool,
    state: State<Mutex<AppState>>,
) -> Result<Vec<NativeNutrientSearchRow>, String> {
    let st = state.lock().map_err(|_| "State lock failed")?;
    Ok(search_foods_nutrients_native(
        &st.foods,
        &mode,
        &group_prefixes,
        &criteria,
        use_normal_portion,
        kcal,
    ))
}

#[tauri::command]
fn import_epl_grid(path: String, state: State<Mutex<AppState>>) -> Result<LoadedGridPlan, String> {
    let st = state.lock().map_err(|_| "State lock failed")?;
    let (rows, footer_lines) = parse_diet_epl_grid(&PathBuf::from(path), &st.by_code, &st.foods)?;
    let missing_foods = rows
        .iter()
        .enumerate()
        .filter(|(_, r)| r.kind == GridRowKind::Food && !st.by_code.contains_key(&r.code))
        .map(|(row_index, r)| {
            let g_str = if (r.grams - r.grams.round()).abs() < 1e-4 {
                format!("{}", r.grams.round() as i64)
            } else {
                format!("{}", r.grams)
            };
            MissingFoodLine {
                row_index,
                line: format!("{g_str}\t{}\t{}\t{}", r.code, r.name, r.portion)
                    .trim_end()
                    .to_string(),
            }
        })
        .collect();
    Ok(LoadedGridPlan {
        rows,
        footer_lines,
        missing_foods,
        print_lines: Vec::new(),
    })
}

#[tauri::command]
fn save_epl_grid(path: String, rows: Vec<GridRow>, footer_lines: Vec<String>) -> Result<(), String> {
    let is_ffq = PathBuf::from(&path)
        .file_name()
        .and_then(|s| s.to_str())
        .is_some_and(|n| n.eq_ignore_ascii_case("foodfreq.dat"));
    let content = if is_ffq {
        export_foodfreq_grid(&rows)
    } else {
        export_diet_epl_grid(&rows, &footer_lines)
    };
    fs::write(path, encode_cp1252(&content)).map_err(|e| format!("Failed saving .epl: {e}"))
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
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
                    has_picture: f.has_picture,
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

fn lookup_recipe_composition(recipes: &HashMap<String, RecipeEntry>, code: &str) -> Option<RecipeEntry> {
    let c = code.trim();
    recipes
        .get(c)
        .cloned()
        .or_else(|| recipes.iter().find(|(k, _)| k.eq_ignore_ascii_case(c)).map(|(_, v)| v.clone()))
}

#[tauri::command]
fn get_recipe_composition(
    code: String,
    state: State<Mutex<AppState>>,
) -> Result<Option<RecipeEntry>, String> {
    let st = state.lock().map_err(|_| "State lock failed")?;
    Ok(lookup_recipe_composition(&st.recipes, &code))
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
    let bars = if epl_paths.is_empty() {
        compute_nutrient_sorting(
            &st.foods,
            &st.by_code,
            &st.recipes,
            &st.groups,
            &rows,
            nutrient_index,
            by_group,
            kcal,
            days,
        )
    } else {
        Vec::new()
    };
    Ok((bars, name, unit))
}

#[cfg(target_os = "windows")]
fn find_spreadsheet_exe() -> Option<String> {
    const REG_KEYS: [&str; 3] = [
        r"HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\excel.exe",
        r"HKLM\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\App Paths\excel.exe",
        r"HKCU\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\excel.exe",
    ];
    for key in REG_KEYS {
        let Ok(out) = std::process::Command::new("reg").args(["query", key, "/ve"]).output() else {
            continue;
        };
        if !out.status.success() {
            continue;
        }
        let text = String::from_utf8_lossy(&out.stdout);
        for line in text.lines() {
            let Some((_, value)) = line.split_once("REG_SZ") else {
                continue;
            };
            let p = value.trim().trim_matches('"');
            if p.to_ascii_lowercase().ends_with(".exe") && std::path::Path::new(p).is_file() {
                return Some(p.to_string());
            }
        }
    }
    const CANDIDATES: [&str; 5] = [
        r"C:\Program Files\Microsoft Office\root\Office16\EXCEL.EXE",
        r"C:\Program Files\Microsoft Office\Office16\EXCEL.EXE",
        r"C:\Program Files (x86)\Microsoft Office\root\Office16\EXCEL.EXE",
        r"C:\Program Files\LibreOffice\program\scalc.exe",
        r"C:\Program Files (x86)\LibreOffice\program\scalc.exe",
    ];
    CANDIDATES
        .iter()
        .find(|p| std::path::Path::new(p).is_file())
        .map(|p| p.to_string())
}

fn sanitize_temp_component(raw: &str, fallback: &str) -> String {
    let clean: String = raw
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '_' || *c == '-')
        .take(48)
        .collect();
    if clean.is_empty() {
        fallback.to_string()
    } else {
        clean
    }
}

fn write_unique_temp_output(stem: &str, ext: &str, bytes: &[u8]) -> Result<PathBuf, String> {
    use std::io::Write;
    use std::sync::atomic::{AtomicU64, Ordering};

    static TEMP_OUT_SEQ: AtomicU64 = AtomicU64::new(1);

    let clean_stem = sanitize_temp_component(stem, "noname");
    let clean_ext = sanitize_temp_component(ext, "tmp");
    let temp_root = std::env::temp_dir();
    let pid = std::process::id();

    for _ in 0..16 {
        let seq = TEMP_OUT_SEQ.fetch_add(1, Ordering::Relaxed);
        let mut rand_bytes = [0u8; 8];
        let suffix = if getrandom::fill(&mut rand_bytes).is_ok() {
            hex::encode(rand_bytes)
        } else {
            format!("{pid}_{seq}")
        };
        let cand = temp_root.join(format!("{clean_stem}_{pid}_{seq}_{suffix}.{clean_ext}"));
        let mut opts = fs::OpenOptions::new();
        opts.write(true).create_new(true);
        #[cfg(unix)]
        {
            use std::os::unix::fs::OpenOptionsExt;
            opts.mode(0o600);
        }
        match opts.open(&cand) {
            Ok(mut f) => {
                f.write_all(bytes)
                    .map_err(|e| format!("Failed saving output: {e}"))?;
                return Ok(cand);
            }
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(e) => return Err(format!("Failed saving output: {e}")),
        }
    }
    Err("Failed allocating unique temporary output file.".to_string())
}

fn write_cp1252_and_open(
    path: Option<String>,
    default_name: &str,
    default_ext: &str,
    content: &str,
    open_file: bool,
    state: &State<Mutex<AppState>>,
) -> Result<String, String> {
    let base_dir = {
        let st = state.lock().map_err(|_| "State lock failed")?;
        st.data_dir.clone().unwrap_or_else(std::env::temp_dir)
    };
    let raw_name = path
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| default_name.to_string());
    let req_path = PathBuf::from(&raw_name);
    let mut target = if req_path.is_absolute() { req_path } else { base_dir.join(&req_path) };
    if target.extension().is_none() {
        target.set_extension(default_ext);
    }
    let bytes = encode_cp1252(content);
    if fs::write(&target, &bytes).is_err() {
        let stem = target.file_stem().and_then(|s| s.to_str()).unwrap_or("noname");
        target = write_unique_temp_output(stem, default_ext, &bytes)?;
    }
    let out_str = target.to_string_lossy().to_string();
    if open_file {
        #[cfg(target_os = "windows")]
        {
            let mut launched = false;
            if default_ext == "txt" {
                if let Some(exe) = find_spreadsheet_exe() {
                    launched = std::process::Command::new(exe)
                        .arg(&out_str)
                        .spawn()
                        .is_ok();
                }
            }
            if !launched {
                let _ = std::process::Command::new("explorer").arg(&out_str).spawn();
            }
        }
        #[cfg(target_os = "macos")]
        {
            let launched = if default_ext.eq_ignore_ascii_case("rtf") {
                std::process::Command::new("open")
                    .args(["-a", "Microsoft Word", &out_str])
                    .stdout(std::process::Stdio::null())
                    .stderr(std::process::Stdio::null())
                    .status()
                    .is_ok_and(|s| s.success())
            } else {
                false
            };
            if !launched {
                let _ = std::process::Command::new("open").arg(&out_str).spawn();
            }
        }
        #[cfg(target_os = "linux")]
        {
            let _ = std::process::Command::new("xdg-open").arg(&out_str).spawn();
        }
    }
    Ok(out_str)
}

#[tauri::command]
fn write_and_open_rtf(
    path: Option<String>,
    content: String,
    state: State<Mutex<AppState>>,
) -> Result<String, String> {
    write_cp1252_and_open(path, "noname.rtf", "rtf", &content, true, &state)
}

#[tauri::command]
fn write_and_open_tsv(
    path: Option<String>,
    content: String,
    open_file: Option<bool>,
    state: State<Mutex<AppState>>,
) -> Result<String, String> {
    write_cp1252_and_open(path, "excel.txt", "txt", &content, open_file.unwrap_or(true), &state)
}

#[tauri::command]
fn save_cp1252_file(path: String, content: String) -> Result<String, String> {
    fs::write(&path, encode_cp1252(&content)).map_err(|e| format!("Failed saving file: {e}"))?;
    Ok(path)
}

#[tauri::command]
fn copy_rtf_to_clipboard(rtf: String, plain: String) -> Result<bool, String> {
    #[cfg(target_os = "macos")]
    {
        use std::io::Write;
        use std::process::{Command, Stdio};

        const JXA_SCRIPT: &str = "\
ObjC.import('AppKit');\n\
ObjC.import('Foundation');\n\
var stdinData = $.NSFileHandle.fileHandleWithStandardInput.readDataToEndOfFile;\n\
var raw = ObjC.unwrap($.NSString.alloc.initWithDataEncoding(stdinData, $.NSUTF8StringEncoding));\n\
var payload = JSON.parse(raw);\n\
var pb = $.NSPasteboard.generalPasteboard;\n\
pb.clearContents;\n\
var item = $.NSPasteboardItem.alloc.init;\n\
var rtfData = $(payload.rtf).dataUsingEncoding($.NSUTF8StringEncoding);\n\
item.setDataForType(rtfData, $.NSPasteboardTypeRTF);\n\
item.setStringForType($(payload.plain), $.NSPasteboardTypeString);\n\
var ok = pb.writeObjects($([item]));\n\
if (!ok) { throw new Error('NSPasteboard writeObjects failed'); }\n";

        let payload = serde_json::json!({ "rtf": rtf, "plain": plain }).to_string();
        let mut child = Command::new("osascript")
            .args(["-l", "JavaScript", "-e", JXA_SCRIPT])
            .stdin(Stdio::piped())
            .stdout(Stdio::null())
            .stderr(Stdio::piped())
            .spawn()
            .map_err(|e| format!("Failed launching osascript: {e}"))?;

        if let Some(mut stdin) = child.stdin.take() {
            stdin
                .write_all(payload.as_bytes())
                .map_err(|e| format!("Failed writing clipboard payload: {e}"))?;
        }

        let output = child
            .wait_with_output()
            .map_err(|e| format!("Failed waiting for osascript: {e}"))?;

        if output.status.success() {
            Ok(true)
        } else {
            let err = String::from_utf8_lossy(&output.stderr).trim().to_string();
            Err(if err.is_empty() {
                format!("osascript exited with {}", output.status)
            } else {
                err
            })
        }
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (rtf, plain);
        Ok(false)
    }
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
#[allow(clippy::too_many_arguments)]
fn get_deficit_foods(
    rows: Vec<GridRow>,
    display_indices: Vec<usize>,
    rec_file: String,
    rec_group_index: usize,
    kcal: bool,
    days: u32,
    use_12_30_58: bool,
    target_energy_kcal: Option<f32>,
    custom_deficit_map: Option<HashMap<String, Vec<String>>>,
    state: State<Mutex<AppState>>,
) -> Result<DeficitReport, String> {
    let st = state.lock().map_err(|_| "State lock failed")?;
    let has_deckung = st
        .data_dir
        .as_ref()
        .is_some_and(|d| resolve_deckung_path(d).is_file())
        || custom_deficit_map
            .as_ref()
            .is_some_and(|m| m.values().any(|v| !v.is_empty()));
    if !has_deckung {
        return Ok(DeficitReport {
            has_deckung: false,
            groups: Vec::new(),
        });
    }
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
    let build_foods = |codes: &[String], ni: usize| -> Vec<DeficitFood> {
        let mut seen = Vec::new();
        codes
            .iter()
            .filter_map(|c| {
                if seen.contains(c) {
                    return None;
                }
                seen.push(c.clone());
                st.by_code.get(c).and_then(|&idx| {
                    let f = &st.foods[idx];
                    let raw = f.nutrients[ni];
                    if raw <= 0.0 {
                        return None;
                    }
                    let amount_per_100g = if ni == 0 && kcal {
                        raw / KCAL_FACTOR
                    } else {
                        raw
                    };
                    let raw_e = f.nutrients[0].max(0.0);
                    let energy_per_100g = if kcal {
                        raw_e / KCAL_FACTOR
                    } else {
                        raw_e
                    };
                    Some(DeficitFood {
                        code: f.code.clone(),
                        name: f.name.clone(),
                        amount_per_100g,
                        energy_per_100g,
                    })
                })
            })
            .collect()
    };
    let mut sections: Vec<(String, &NutrientSummaryRow, Vec<String>)> = Vec::new();
    let mut matched_indices = Vec::new();
    // Iterate DECKUNG.DAT sections in native file order (TMain__Defizitdeckung1Click)
    for (title, deck_codes) in &st.deckung {
        let t_lc = title.to_lowercase();
        let find_tier = |tier: u8| {
            analysis.rows.iter().find(|nr| {
                if matched_indices.contains(&nr.index) {
                    return false;
                }
                let m_lower = st.meta[nr.index].name.to_lowercase();
                let s_lower = st.meta[nr.index].short_name.to_lowercase();
                match tier {
                    0 => m_lower == t_lc || s_lower == t_lc,
                    1 => m_lower.starts_with(&t_lc),
                    _ => m_lower.contains(&t_lc) || s_lower.contains(&t_lc),
                }
            })
        };
        let Some(nr) = find_tier(0).or_else(|| find_tier(1)).or_else(|| find_tier(2)) else {
            continue;
        };
        matched_indices.push(nr.index);
        let mut codes = deck_codes.clone();
        if let Some(extra) = custom_deficit_map
            .as_ref()
            .and_then(|m| m.get(&nr.index.to_string()))
        {
            codes.extend(extra.iter().cloned());
        }
        sections.push((title.clone(), nr, codes));
    }
    if let Some(ref cmap) = custom_deficit_map {
        for nr in &analysis.rows {
            if matched_indices.contains(&nr.index) {
                continue;
            }
            if let Some(ccodes) = cmap.get(&nr.index.to_string()) {
                if !ccodes.is_empty() {
                    sections.push((st.meta[nr.index].name.clone(), nr, ccodes.clone()));
                }
            }
        }
    }
    let mut out = Vec::new();
    for (label, nr, codes) in sections {
        let Some(rec) = nr.recommended else { continue };
        let deficit = rec - nr.amount;
        if !(rec > 0.0 && deficit > 0.0) {
            continue;
        }
        let foods = build_foods(&codes, nr.index);
        if foods.is_empty() {
            continue;
        }
        out.push(DeficitGroup {
            nutrient_name: label,
            unit: nr.unit.clone(),
            deficit,
            recommended: rec,
            pct_of_rec: nr.pct_of_rec.unwrap_or(0.0),
            foods,
        });
    }
    Ok(DeficitReport {
        has_deckung: true,
        groups: out,
    })
}

#[tauri::command]
fn get_food_group_distribution(
    rows: Vec<GridRow>,
    display_indices: Vec<usize>,
    kcal: bool,
    days: Option<u32>,
    state: State<Mutex<AppState>>,
) -> Result<FoodGroupDistributionReport, String> {
    let st = state.lock().map_err(|_| "State lock failed")?;
    let items = unroll_recipe_items(&rows_to_diet_items(&rows), &st.recipes);
    let mut report = compute_food_group_distribution_detailed(
        &items,
        &st.by_code,
        &st.foods,
        &st.gruppen_tree,
        &display_indices,
        kcal,
    );
    let (meal_blocks, total_daily) = compute_single_nutrients_report(
        &rows,
        &st.by_code,
        &st.foods,
        &display_indices,
        kcal,
        days.unwrap_or(1),
    );
    report.meal_blocks = meal_blocks;
    report.total_daily = total_daily;
    Ok(report)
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
    save_rcd_file(&dir, &rec_file, &groups)?;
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
    let groups = reset_rcd_from_org(&dir, &rec_file)?;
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
    save_bls(&resolve_data_file(&dir, "bls.dat"), &st.units, &foods)?;
    st.by_code = foods.iter().enumerate().map(|(i, f)| (f.code.clone(), i)).collect();
    st.foods = foods;
    Ok(())
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
struct FoodPortionItem {
    code: String,
    name: String,
    default_portion_g: f32,
    portions: Vec<PortionOption>,
}

#[derive(Debug, Clone, serde::Deserialize)]
struct FoodPortionUpdate {
    code: String,
    default_portion_g: f32,
    portions: Vec<PortionOption>,
}

fn apply_food_portion_updates(
    foods: &mut [FoodRecord],
    by_code: &HashMap<String, usize>,
    updates: &[FoodPortionUpdate],
) -> usize {
    let mut updated = 0;
    for upd in updates {
        let idx_opt = by_code
            .get(&upd.code)
            .copied()
            .or_else(|| foods.iter().position(|f| f.code == upd.code));
        if let Some(idx) = idx_opt {
            if let Some(food) = foods.get_mut(idx) {
                food.default_portion_g = upd.default_portion_g;
                food.portions = upd.portions.clone();
                updated += 1;
            }
        }
    }
    updated
}

#[tauri::command]
fn get_foods_portions_cmd(state: State<Mutex<AppState>>) -> Result<Vec<FoodPortionItem>, String> {
    let st = state.lock().map_err(|_| "State lock failed")?;
    Ok(st
        .foods
        .iter()
        .map(|f| FoodPortionItem {
            code: f.code.clone(),
            name: f.name.clone(),
            default_portion_g: f.default_portion_g,
            portions: f.portions.clone(),
        })
        .collect())
}

#[tauri::command]
fn save_food_portions_cmd(
    updates: Vec<FoodPortionUpdate>,
    state: State<Mutex<AppState>>,
) -> Result<usize, String> {
    let mut st = state.lock().map_err(|_| "State lock failed")?;
    let dir = st.data_dir.clone().ok_or("Dataset not loaded")?;
    if updates.is_empty() {
        return Ok(0);
    }
    let mut next_foods = st.foods.clone();
    let updated = apply_food_portion_updates(&mut next_foods, &st.by_code, &updates);
    save_bls(&resolve_data_file(&dir, "bls.dat"), &st.units, &next_foods)?;
    st.foods = next_foods;
    Ok(updated)
}

#[tauri::command]
fn save_modified_foods_cmd(mut foods: Vec<FoodRecord>, state: State<Mutex<AppState>>) -> Result<(), String> {
    let mut st = state.lock().map_err(|_| "State lock failed")?;
    let dir = st.data_dir.clone().ok_or("Dataset not loaded")?;
    foods.sort_by(|a, b| a.code.as_bytes().cmp(b.code.as_bytes()));
    save_bls(&resolve_data_file(&dir, "bls.dat"), &st.units, &foods)?;
    let rez_path = resolve_data_file(&dir, "rezepte.dat");
    if prune_rezepte_against_foods(&rez_path, &foods)? {
        st.recipes = parse_rezepte(&rez_path).unwrap_or_default();
    }
    st.by_code = foods.iter().enumerate().map(|(i, f)| (f.code.clone(), i)).collect();
    st.foods = foods;
    Ok(())
}

#[tauri::command]
fn read_lm_info_cmd(code: String, state: State<Mutex<AppState>>) -> Result<String, String> {
    let st = state.lock().map_err(|_| "State lock failed")?;
    let dir = st.data_dir.clone().ok_or("Dataset not loaded")?;
    read_lm_info_entry(&resolve_data_file(&dir, "lm_info.dat"), &code)
}

#[tauri::command]
fn write_lm_info_cmd(code: String, name: String, text: String, state: State<Mutex<AppState>>) -> Result<(), String> {
    let st = state.lock().map_err(|_| "State lock failed")?;
    let dir = st.data_dir.clone().ok_or("Dataset not loaded")?;
    write_lm_info_entry(&resolve_data_file(&dir, "lm_info.dat"), &code, &name, &text)
}

#[tauri::command]
fn is_food_used_in_recipes_cmd(code: String, state: State<Mutex<AppState>>) -> Result<bool, String> {
    let st = state.lock().map_err(|_| "State lock failed")?;
    let dir = st.data_dir.clone().ok_or("Dataset not loaded")?;
    is_food_code_used_in_rezepte(&resolve_data_file(&dir, "rezepte.dat"), &code)
}

#[tauri::command]
fn find_food_picture_cmd(code: String, state: State<Mutex<AppState>>) -> Result<Option<(String, String)>, String> {
    let st = state.lock().map_err(|_| "State lock failed")?;
    let dir = st.data_dir.clone().ok_or("Dataset not loaded")?;
    find_food_picture_data_url(&dir, &code)
}

#[tauri::command]
fn export_foods_txt_cmd(path: Option<String>, state: State<Mutex<AppState>>) -> Result<String, String> {
    let st = state.lock().map_err(|_| "State lock failed")?;
    let dir = st.data_dir.clone().ok_or("Dataset not loaded")?;
    let target = path.filter(|s| !s.trim().is_empty()).map(PathBuf::from).unwrap_or_else(|| resolve_data_file(&dir, "lebensmittel.txt"));
    export_foods_txt(&target, &st.foods, &st.meta, &st.units, Some(&resolve_data_file(&dir, "sprache.dat")))?;
    Ok(target.to_string_lossy().to_string())
}

#[tauri::command]
fn import_foods_txt_cmd(path: Option<String>, state: State<Mutex<AppState>>) -> Result<usize, String> {
    let mut st = state.lock().map_err(|_| "State lock failed")?;
    let dir = st.data_dir.clone().ok_or("Dataset not loaded")?;
    let src = path.filter(|s| !s.trim().is_empty()).map(PathBuf::from).unwrap_or_else(|| resolve_data_file(&dir, "lebensmittel.txt"));
    let imported = import_foods_txt(&src, &st.units, Some(&st.meta))?;
    let count = imported.len();
    save_bls(&resolve_data_file(&dir, "bls.dat"), &st.units, &imported)?;
    st.by_code = imported.iter().enumerate().map(|(i, f)| (f.code.clone(), i)).collect();
    st.foods = imported;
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
    validate_fta_filename(&file_name)?;
    let st = state.lock().map_err(|_| "State lock failed")?;
    let dir = st.data_dir.clone().ok_or("Dataset not loaded")?;
    let path = resolve_data_file(&dir, &file_name);
    parse_bls(&path, &st.units).or_else(|_| import_foods_txt(&path, &st.units, None))
}

#[tauri::command]
fn load_fta_with_flags_cmd(file_name: String, state: State<Mutex<AppState>>) -> Result<Vec<FtaLoadItem>, String> {
    validate_fta_filename(&file_name)?;
    let st = state.lock().map_err(|_| "State lock failed")?;
    let dir = st.data_dir.clone().ok_or("Dataset not loaded")?;
    let path = resolve_data_file(&dir, &file_name);
    load_fta_items_with_flags(&dir, &path, &st.units, &st.foods)
}

#[tauri::command]
fn import_fta_foods_cmd(
    file_name: String,
    marked_indices: Vec<usize>,
    state: State<Mutex<AppState>>,
) -> Result<usize, String> {
    validate_fta_filename(&file_name)?;
    let mut st = state.lock().map_err(|_| "State lock failed")?;
    let dir = st.data_dir.clone().ok_or("Dataset not loaded")?;
    let path = resolve_data_file(&dir, &file_name);
    let units = st.units.clone();
    let (count, recipes_updated) = import_fta_records(&dir, &path, &units, &mut st.foods, &marked_indices)?;
    if recipes_updated {
        st.recipes = parse_rezepte(&resolve_data_file(&dir, "rezepte.dat")).unwrap_or_default();
    }
    st.by_code = st.foods.iter().enumerate().map(|(i, f)| (f.code.clone(), i)).collect();
    Ok(count)
}

#[tauri::command]
fn get_recipes_cmd(state: State<Mutex<AppState>>) -> Result<Vec<RecipeEntry>, String> {
    let st = state.lock().map_err(|_| "State lock failed")?;
    let mut list: Vec<RecipeEntry> = st.recipes.values().cloned().collect();
    list.sort_by_key(|a| a.name.to_lowercase());
    Ok(list)
}

#[tauri::command]
fn get_recipes_workspace_cmd(state: State<Mutex<AppState>>) -> Result<RecipeWorkspaceData, String> {
    let st = state.lock().map_err(|_| "State lock failed")?;
    let dir = st.data_dir.clone().ok_or("Dataset not loaded")?;
    build_recipe_workspace(&dir, &st.foods, &st.recipes)
}

#[tauri::command]
fn save_recipe_cmd(
    recipe: RecipeEntry,
    yield_text: String,
    factor_texts: Vec<String>,
    state: State<Mutex<AppState>>,
) -> Result<Option<FoodRecord>, String> {
    let mut st = state.lock().map_err(|_| "State lock failed")?;
    let dir = st.data_dir.clone().ok_or("Dataset not loaded")?;
    let AppState {
        ref units,
        ref mut foods,
        ref mut by_code,
        ref mut recipes,
        ..
    } = *st;
    save_changed_recipe_to_disk(&dir, units, foods, by_code, recipes, recipe, &yield_text, &factor_texts)
}

#[tauri::command]
fn recalculate_all_recipes_cmd(
    display_indices: Vec<usize>,
    state: State<Mutex<AppState>>,
) -> Result<RecalculateRecipesResult, String> {
    let mut st = state.lock().map_err(|_| "State lock failed")?;
    let dir = st.data_dir.clone().ok_or("Dataset not loaded")?;
    let AppState {
        ref units,
        ref meta,
        ref mut foods,
        ref by_code,
        ..
    } = *st;
    recalculate_all_recipes_to_disk(&dir, units, meta, foods, by_code, &display_indices)
}

#[tauri::command]
fn save_record_as_recipe_cmd(
    name: String,
    ingredients: Vec<RecipeIngredient>,
    state: State<Mutex<AppState>>,
) -> Result<FoodRecord, String> {
    let mut st = state.lock().map_err(|_| "State lock failed")?;
    let dir = st.data_dir.clone().ok_or("Dataset not loaded")?;
    let AppState {
        ref units,
        ref mut foods,
        ref mut by_code,
        ref mut recipes,
        ..
    } = *st;
    save_record_as_recipe_to_disk(&dir, units, foods, by_code, recipes, &name, &ingredients)
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct DeckungRowItem {
    code: String,
    name: String,
    energy_per_100g: f32,
    nutrient_per_100g: f32,
}

#[tauri::command]
fn get_deckung_details_cmd(
    codes: Vec<String>,
    nutrient_index: usize,
    kcal: bool,
    state: State<Mutex<AppState>>,
) -> Result<Vec<DeckungRowItem>, String> {
    let st = state.lock().map_err(|_| "State lock failed")?;
    let factor = if kcal { KCAL_FACTOR } else { 1.0 };
    Ok(codes
        .into_iter()
        .map(|code| {
            if let Some(&idx) = st.by_code.get(&code) {
                let f = &st.foods[idx];
                let raw_e = f.nutrients[0].max(0.0);
                let nutrient_per_100g = *f.nutrients.get(nutrient_index).unwrap_or(&-1.0);
                DeckungRowItem {
                    code,
                    name: f.name.clone(),
                    energy_per_100g: raw_e / factor,
                    nutrient_per_100g,
                }
            } else {
                DeckungRowItem {
                    name: code.clone(),
                    code,
                    energy_per_100g: 0.0,
                    nutrient_per_100g: -1.0,
                }
            }
        })
        .collect())
}

#[tauri::command]
fn save_descriptions_cmd(
    meta: Vec<NutrientMeta>,
    headings: Vec<String>,
    occupations: Vec<(u32, String)>,
    sports: Vec<(u32, String)>,
    deckung: Vec<(String, Vec<String>)>,
    state: State<Mutex<AppState>>,
) -> Result<(), String> {
    let mut st = state.lock().map_err(|_| "State lock failed")?;
    let dir = st.data_dir.clone().ok_or("Dataset not loaded")?;
    let spr_path = resolve_data_file(&dir, "sprache.dat");
    save_sprache_full(&spr_path, &meta, &headings, &occupations, &sports)?;
    save_deckung(&resolve_deckung_path(&dir), &deckung)?;
    let (re_meta, _) = parse_sprache(&spr_path)?;
    let (re_headings, re_occ, re_spr) = parse_sprache_extras(&spr_path)?;
    let occ_count = re_occ.len();
    let mut merged = re_occ;
    merged.extend(re_spr);
    let re_deckung = parse_deckung(&resolve_deckung_path(&dir)).unwrap_or_default();
    st.meta = re_meta;
    st.headings = re_headings;
    st.occupation_count = occ_count;
    st.activities = merged;
    st.deckung = re_deckung;
    Ok(())
}

#[tauri::command]
fn save_headings_cmd(
    headings: Vec<String>,
    state: State<Mutex<AppState>>,
) -> Result<Vec<String>, String> {
    let mut clean_headings: Vec<String> = Vec::new();
    let mut seen: std::collections::HashSet<String> = std::collections::HashSet::new();
    for raw in headings {
        let cleaned: String = raw
            .replace(['\r', '\n', '\t'], " ")
            .split_whitespace()
            .collect::<Vec<_>>()
            .join(" ");
        if cleaned.is_empty() {
            continue;
        }
        let clipped: String = cleaned.chars().take(60).collect();
        let key = clipped.to_lowercase();
        if seen.insert(key) {
            clean_headings.push(clipped);
            if clean_headings.len() >= 30 {
                break;
            }
        }
    }
    if clean_headings.is_empty() {
        return Err("Daftar headings tidak boleh kosong.".to_string());
    }

    let mut st = state.lock().map_err(|_| "State lock failed")?;
    let dir = st.data_dir.clone().ok_or("Dataset not loaded")?;
    let spr_path = resolve_data_file(&dir, "sprache.dat");
    let occ_count = st.occupation_count.min(st.activities.len());
    let occ = st.activities[..occ_count].to_vec();
    let spr = st.activities[occ_count..].to_vec();
    save_sprache_full(&spr_path, &st.meta, &clean_headings, &occ, &spr)?;
    let (re_headings, _, _) = parse_sprache_extras(&spr_path)?;
    st.headings = re_headings.clone();
    Ok(re_headings)
}

#[tauri::command]
fn reset_sprache_cmd(state: State<Mutex<AppState>>) -> Result<(), String> {
    let mut st = state.lock().map_err(|_| "State lock failed")?;
    let dir = st.data_dir.clone().ok_or("Dataset not loaded")?;
    reset_sprache_from_org(&dir)?;
    let spr_path = resolve_data_file(&dir, "sprache.dat");
    let (re_meta, re_units) = parse_sprache(&spr_path)?;
    let (re_headings, re_occ, re_spr) = parse_sprache_extras(&spr_path)?;
    let occ_count = re_occ.len();
    let mut merged = re_occ;
    merged.extend(re_spr);
    st.meta = re_meta;
    st.units = re_units;
    st.headings = re_headings;
    st.occupation_count = occ_count;
    st.activities = merged;
    Ok(())
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct MultiRecordMeal {
    meal: String,
    amounts: Vec<f32>,
    macro_pct: MacroPct,
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct MultiRecordProfile {
    name: String,
    age: u32,
    height_cm: f32,
    weight_kg: f32,
    sex: String,
    bmr_kj: f32,
    activity_kj: f32,
    total_kj: f32,
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct MultiRecordItem {
    meal: String,
    grams: f32,
    code: String,
    name: String,
    missing: bool,
    amounts: Vec<f32>,
    macro_pct: MacroPct,
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct MultiAnalysisRecord {
    file_name: String,
    days: u32,
    energy_consumption: Option<f32>,
    rows: Vec<NutrientSummaryRow>,
    macro_pct: MacroPct,
    missing_pcts: Vec<f32>,
    missing_foods: Vec<String>,
    meals: Vec<MultiRecordMeal>,
    items_raw: Vec<MultiRecordItem>,
    items_unrolled: Vec<MultiRecordItem>,
    group_rows: Vec<FoodGroupDistRow>,
    profile: Option<MultiRecordProfile>,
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
) -> Result<Vec<MultiAnalysisRecord>, String> {
    let st = state.lock().map_err(|_| "State lock failed")?;
    let rec_list = st.rec_files.get(&rec_file);
    let eval_items = |src: &[DietItem]| -> Vec<MultiRecordItem> {
        src.iter()
            .map(|it| {
                let in_foods = st.by_code.contains_key(&it.code);
                let unrolled;
                let calc_src = if in_foods {
                    std::slice::from_ref(it)
                } else if st.recipes.contains_key(&it.code) {
                    unrolled = unroll_recipe_items(std::slice::from_ref(it), &st.recipes);
                    unrolled.as_slice()
                } else {
                    std::slice::from_ref(it)
                };
                let totals = calculate_totals(calc_src, &st.by_code, &st.foods, kcal, 1);
                let amounts = display_indices.iter().map(|&ni| totals.get(ni).copied().unwrap_or(0.0)).collect();
                MultiRecordItem {
                    meal: it.meal.clone(),
                    grams: it.grams,
                    code: it.code.clone(),
                    name: it.name.clone(),
                    missing: !in_foods && !st.recipes.contains_key(&it.code),
                    amounts,
                    macro_pct: macro_energy_pct(&totals),
                }
            })
            .collect()
    };
    let mut out = Vec::new();
    for p in &paths {
        let pb = PathBuf::from(p);
        let (grid_rows, footers) = parse_diet_epl_grid(&pb, &st.by_code, &st.foods)?;
        let days = parse_epl_days(&footers);
        let prof = parse_epl_rec_and_profile(&footers);
        let eff_rg_idx = prof.rec_group_index.unwrap_or(rec_group_index);
        let rec_group = rec_list.and_then(|v| v.get(eff_rg_idx).or_else(|| v.get(rec_group_index)));
        let (target_energy_kcal, energy_consumption, profile) = if let Some(ref ei) = prof.energy_input {
            let eo = compute_energy_requirement(ei);
            // Native FUN_0048d6ec('B') uses Sum (kJ) of the record's actual profile, not BMI ideal weight.
            let tk = (eo.total_kj > 0.0).then_some(eo.total_kj / KCAL_FACTOR);
            let ec = (eo.total_kj > 0.0).then_some(if kcal { eo.total_kj / KCAL_FACTOR } else { eo.total_kj });
            let pmeta = MultiRecordProfile {
                name: prof.name.clone(),
                age: ei.age,
                height_cm: ei.height_cm,
                weight_kg: ei.weight_kg,
                sex: ei.sex.clone(),
                bmr_kj: eo.bmr_kj,
                activity_kj: eo.activity_kj,
                total_kj: eo.total_kj,
            };
            (tk, ec, Some(pmeta))
        } else {
            (None, None, None)
        };

        let raw_diet = rows_to_diet_items(&grid_rows);
        let unrolled_diet = unroll_recipe_items(&raw_diet, &st.recipes);
        let plan = analyze_plan_with_indices(
            &raw_diet,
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

        let mut missing_foods = Vec::new();
        for it in &raw_diet {
            if it.grams.abs() > f32::EPSILON
                && !st.by_code.contains_key(&it.code)
                && !st.recipes.contains_key(&it.code)
                && !missing_foods.contains(&it.name)
            {
                missing_foods.push(it.name.clone());
            }
        }

        // Native TManalys Nicht_Berechenbar: sum((100/total_kj) * food_kj * grams / 100) where food[u] < 0
        let total_kj: f32 = raw_diet
            .iter()
            .filter_map(|it| st.by_code.get(&it.code).map(|&i| st.foods[i].nutrients[0].max(0.0) * it.grams / 100.0))
            .sum();
        let missing_pcts: Vec<f32> = plan
            .rows
            .iter()
            .map(|r| {
                let ni = r.index;
                if total_kj <= 0.0 {
                    return 0.0;
                }
                raw_diet
                    .iter()
                    .filter_map(|it| st.by_code.get(&it.code).map(|&i| (it, &st.foods[i])))
                    .filter(|(_, f)| *f.nutrients.get(ni).unwrap_or(&-1.0) < 0.0)
                    .map(|(it, f)| (100.0 / total_kj) * f.nutrients[0].max(0.0) * it.grams / 100.0)
                    .sum()
            })
            .collect();

        // Per-meal blocks (preserving heading order, normalized per day like TManalys meals.txt)
        let mut meal_order: Vec<String> = Vec::new();
        let mut by_meal: HashMap<String, Vec<DietItem>> = HashMap::new();
        for it in &raw_diet {
            if !by_meal.contains_key(&it.meal) {
                meal_order.push(it.meal.clone());
            }
            by_meal.entry(it.meal.clone()).or_default().push(it.clone());
        }
        let meals: Vec<MultiRecordMeal> = meal_order
            .into_iter()
            .map(|m| {
                let mitems = by_meal.remove(&m).unwrap_or_default();
                let ma = analyze_plan_with_indices(
                    &mitems, &st.by_code, &st.foods, &st.meta, rec_group, &display_indices, kcal, days, use_12_30_58, target_energy_kcal,
                );
                MultiRecordMeal {
                    meal: m,
                    amounts: ma.rows.into_iter().map(|r| r.amount).collect(),
                    macro_pct: ma.macro_pct,
                }
            })
            .collect();

        let group_rows = compute_food_group_distribution(
            &unrolled_diet, &st.by_code, &st.foods, &st.groups, &display_indices, kcal,
        );
        let items_raw = eval_items(&raw_diet);
        let items_unrolled = eval_items(&unrolled_diet);
        let file_name = pb.file_name().and_then(|s| s.to_str()).unwrap_or(p).to_string();
        out.push(MultiAnalysisRecord {
            file_name,
            days,
            energy_consumption,
            rows: plan.rows,
            macro_pct: plan.macro_pct,
            missing_pcts,
            missing_foods,
            meals,
            items_raw,
            items_unrolled,
            group_rows,
            profile,
        });
    }
    Ok(out)
}

fn native_quicksort_shopping(arr: &mut [(String, String, String, f32)], l: isize, r: isize) {
    if l >= r {
        return;
    }
    let pivot = arr[((l + r) / 2) as usize].3;
    let mut i = l;
    let mut j = r;
    while i <= j {
        while arr[i as usize].3 < pivot {
            i += 1;
        }
        while pivot < arr[j as usize].3 {
            j -= 1;
        }
        if i <= j {
            arr.swap(i as usize, j as usize);
            i += 1;
            j -= 1;
        }
    }
    if l < j {
        native_quicksort_shopping(arr, l, j);
    }
    if i < r {
        native_quicksort_shopping(arr, i, r);
    }
}

#[tauri::command]
fn build_shopping_list_cmd(paths: Vec<String>, factor: f32, state: State<Mutex<AppState>>) -> Result<Vec<DietItem>, String> {
    let st = state.lock().map_err(|_| "State lock failed")?;
    let mut raw_out: Vec<(String, String, String, f32)> = Vec::new();
    let mut idx_by_code: HashMap<String, usize> = HashMap::new();
    // Native TEinkauf clamps Factor to [0, 10000] (falling back to 1.0) and unrolls recipes _/X/Y
    #[allow(clippy::manual_range_contains)]
    let mul = if factor.is_finite() && factor >= 0.0 && factor <= 10000.0 { factor } else { 1.0 };
    for p in &paths {
        let raw_items = parse_diet_epl(&PathBuf::from(p), &st.by_code, &st.foods)?;
        for it in unroll_recipe_items(&raw_items, &st.recipes) {
            let pfx = it.code.chars().next().unwrap_or_default().to_ascii_uppercase();
            // Q3=A: Native skips _/X/Y not found in rezepte.dat and requires code in bls.dat
            if matches!(pfx, '_' | 'X' | 'Y') {
                continue;
            }
            let Some(&idx) = st.by_code.get(&it.code) else {
                continue;
            };
            let g = if it.grams.is_finite() { it.grams } else { 0.0 };
            if let Some(&pos) = idx_by_code.get(&it.code) {
                // Q1=A: Accumulate raw f32 grams first; multiply by factor once at output
                raw_out[pos].3 += g;
            } else {
                let meal = it.code.chars().take(1).collect::<String>().to_ascii_uppercase();
                let entry_name = st.foods[idx].name.clone();
                idx_by_code.insert(it.code.clone(), raw_out.len());
                raw_out.push((meal, it.code, entry_name, g));
            }
        }
    }
    // Q1=A: Native FUN_0048c744 runs Hoare quicksort ascending by raw f32 grams then outputs downto 1 per food group
    if raw_out.len() > 1 {
        let hi = (raw_out.len() - 1) as isize;
        native_quicksort_shopping(&mut raw_out, 0, hi);
    }
    raw_out.reverse();
    raw_out.sort_by(|a, b| a.0.cmp(&b.0));
    let out: Vec<DietItem> = raw_out
        .into_iter()
        .map(|(meal, code, name, raw_grams)| DietItem {
            meal,
            grams: ((raw_grams as f64) * (mul as f64)).round() as f32,
            code,
            name,
        })
        .collect();
    Ok(out)
}

#[tauri::command]
fn load_foodfreq_cmd(state: State<Mutex<AppState>>) -> Result<LoadedGridPlan, String> {
    let st = state.lock().map_err(|_| "State lock failed")?;
    let dir = st.data_dir.clone().ok_or("Dataset not loaded")?;
    let ffq_path = resolve_data_file(&dir, "foodfreq.dat");
    let (rows, footer_lines) = parse_diet_epl_grid_opts(&ffq_path, &st.by_code, &st.foods, true)?;
    let print_lines = parse_foodfreq_print_lines(&ffq_path, &st.by_code, &st.foods)?;
    Ok(LoadedGridPlan {
        rows,
        footer_lines,
        missing_foods: Vec::new(),
        print_lines,
    })
}

#[tauri::command]
fn load_interview_cmd(state: State<Mutex<AppState>>) -> Result<Vec<InterviewNode>, String> {
    let st = state.lock().map_err(|_| "State lock failed")?;
    let dir = st.data_dir.clone().ok_or("Dataset not loaded")?;
    parse_interview(&resolve_data_file(&dir, "intervie.dat"), &st.by_code, &st.foods)
}

#[tauri::command]
fn open_interview_cmd(path: String, state: State<Mutex<AppState>>) -> Result<Vec<InterviewNode>, String> {
    let st = state.lock().map_err(|_| "State lock failed")?;
    parse_interview(&PathBuf::from(path), &st.by_code, &st.foods)
}

#[tauri::command]
fn save_interview_cmd(path: String, nodes: Vec<InterviewNode>) -> Result<(), String> {
    let content = export_interview(&nodes);
    fs::write(path, encode_cp1252(&content)).map_err(|e| format!("Failed saving .int: {e}"))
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
    let (dst_dir, meta) = {
        let st = state.lock().map_err(|_| "State lock failed")?;
        let dst = st.data_dir.clone().ok_or("Dataset not loaded")?;
        (dst, st.meta.clone())
    };
    import_previous_version(
        &PathBuf::from(src_dir),
        &dst_dir,
        &meta,
        ImportPrevOpts {
            import_foods,
            import_def: import_def.unwrap_or(false),
            import_rcd,
            import_ffq,
        },
    )
}

#[tauri::command]
fn load_anthro_children_cmd(state: State<Mutex<AppState>>) -> Result<Vec<AnthroChild>, String> {
    let st = state.lock().map_err(|_| "State lock failed")?;
    let dir = st.data_dir.clone().ok_or("Dataset not loaded")?;
    parse_anthro_children(&resolve_data_file(&dir, "anthro_data.dat"))
}

#[tauri::command]
fn save_anthro_children_cmd(children: Vec<AnthroChild>, state: State<Mutex<AppState>>) -> Result<(), String> {
    let st = state.lock().map_err(|_| "State lock failed")?;
    let dir = st.data_dir.clone().ok_or("Dataset not loaded")?;
    save_anthro_children(&resolve_data_file(&dir, "anthro_data.dat"), &children)
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
fn compute_anthro_cmd(
    sex: String,
    age_days: f32,
    weight_kg: f32,
    height_cm: f32,
    edema: Option<bool>,
    measured_as: Option<String>,
    use_nchs: Option<bool>,
    state: State<Mutex<AppState>>,
) -> Result<AnthroResult, String> {
    let st = state.lock().map_err(|_| "State lock failed")?;
    let nchs = use_nchs.unwrap_or(true);
    if !nchs && st.lms.len() < 1604 && st.who2005.len() < 13546 {
        return Err("ant_new.dat LMS reference table not loaded".into());
    }
    let who = if st.who2005.len() >= 13546 { Some(st.who2005.as_slice()) } else { None };
    Ok(compute_anthro_metrics_with_opts(
        &st.lms,
        who,
        &sex,
        age_days,
        weight_kg,
        height_cm,
        edema.unwrap_or(false),
        measured_as.as_deref(),
        nchs,
    ))
}

#[tauri::command]
fn get_anthro_curves_cmd(
    sex: String,
    metric: String,
    use_nchs: Option<bool>,
    state: State<Mutex<AppState>>,
) -> Result<Vec<AnthroCurvePoint>, String> {
    let st = state.lock().map_err(|_| "State lock failed")?;
    let who = if st.who2005.len() >= 13546 { Some(st.who2005.as_slice()) } else { None };
    Ok(compute_anthro_curve_series(&st.lms, who, &sex, &metric, use_nchs.unwrap_or(true)))
}

#[tauri::command]
fn open_external_url_cmd(url: String) -> Result<(), String> {
    let validated = validate_external_url(&url)?;
    #[cfg(target_os = "windows")]
    {
        #[link(name = "shell32")]
        extern "system" {
            fn ShellExecuteW(
                hwnd: *mut std::ffi::c_void,
                lp_operation: *const u16,
                lp_file: *const u16,
                lp_parameters: *const u16,
                lp_directory: *const u16,
                n_show_cmd: i32,
            ) -> isize;
        }
        let op: Vec<u16> = "open\0".encode_utf16().collect();
        let file: Vec<u16> = validated.encode_utf16().chain(std::iter::once(0)).collect();
        let ret = unsafe {
            ShellExecuteW(
                std::ptr::null_mut(),
                op.as_ptr(),
                file.as_ptr(),
                std::ptr::null(),
                std::ptr::null(),
                5, // SW_SHOW
            )
        };
        if ret <= 32 {
            return Err(format!("Failed to open external URL (ShellExecuteW code {ret})"));
        }
        Ok(())
    }
    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg(&validated)
            .spawn()
            .map_err(|e| format!("Failed to open external URL: {e}"))?;
        return Ok(());
    }
    #[cfg(all(not(target_os = "windows"), not(target_os = "macos")))]
    {
        std::process::Command::new("xdg-open")
            .arg(&validated)
            .spawn()
            .map_err(|e| format!("Failed to open external URL: {e}"))?;
        Ok(())
    }
}

fn clamp_ui_zoom(scale: f64) -> Result<f64, String> {
    if !scale.is_finite() {
        return Err("Invalid UI zoom scale".to_string());
    }
    let clamped = (scale.clamp(0.70, 1.50) * 100.0).round() / 100.0;
    Ok(clamped)
}

#[tauri::command]
fn set_ui_zoom_cmd(webview: tauri::WebviewWindow, scale: f64) -> Result<f64, String> {
    let clamped = clamp_ui_zoom(scale)?;
    webview
        .set_zoom(clamped)
        .map_err(|e| format!("Failed to set UI zoom: {e}"))?;
    Ok(clamped)
}

#[cfg(target_os = "windows")]
fn detect_windows_apps_theme() -> Option<&'static str> {
    use std::ffi::c_void;

    const HKEY_CURRENT_USER: isize = -2147483647_i32 as isize;
    const RRF_RT_REG_DWORD: u32 = 0x0000_0010;

    #[link(name = "advapi32")]
    extern "system" {
        fn RegGetValueW(
            hkey: isize,
            lp_sub_key: *const u16,
            lp_value: *const u16,
            dw_flags: u32,
            pdw_type: *mut u32,
            pv_data: *mut c_void,
            pcb_data: *mut u32,
        ) -> i32;
    }

    fn wide_z(s: &str) -> Vec<u16> {
        s.encode_utf16().chain(std::iter::once(0)).collect()
    }

    let sub_key = wide_z("Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize");
    let value_name = wide_z("AppsUseLightTheme");
    let mut val: u32 = 0;
    let mut size: u32 = std::mem::size_of::<u32>() as u32;
    // Safety: `sub_key` and `value_name` are null-terminated UTF-16 buffers valid for this call,
    // and `val`/`size` point to stack storage of matching size.
    let status = unsafe {
        RegGetValueW(
            HKEY_CURRENT_USER,
            sub_key.as_ptr(),
            value_name.as_ptr(),
            RRF_RT_REG_DWORD,
            std::ptr::null_mut(),
            (&mut val as *mut u32).cast::<c_void>(),
            &mut size,
        )
    };
    if status != 0 {
        return None;
    }
    Some(if val == 0 { "dark" } else { "light" })
}

#[cfg(target_os = "macos")]
fn detect_macos_system_theme(window: &tauri::WebviewWindow) -> &'static str {
    if let Ok(output) = std::process::Command::new("defaults")
        .args(["read", "-g", "AppleInterfaceStyle"])
        .output()
    {
        if output.status.success() {
            let style = String::from_utf8_lossy(&output.stdout);
            if style.trim().eq_ignore_ascii_case("dark") {
                return "dark";
            }
        } else {
            // macOS omits AppleInterfaceStyle when Appearance is Light.
            return "light";
        }
    }
    match window.theme() {
        Ok(tauri::Theme::Light) => "light",
        _ => "dark",
    }
}

fn detect_system_theme(window: &tauri::WebviewWindow) -> &'static str {
    #[cfg(target_os = "windows")]
    if let Some(theme) = detect_windows_apps_theme() {
        return theme;
    }
    #[cfg(target_os = "macos")]
    {
        return detect_macos_system_theme(window);
    }
    #[cfg(not(target_os = "macos"))]
    match window.theme() {
        Ok(tauri::Theme::Light) => "light",
        _ => "dark",
    }
}

#[tauri::command]
fn set_window_theme_cmd(mode: String, window: tauri::WebviewWindow) -> Result<String, String> {
    match mode.trim().to_ascii_lowercase().as_str() {
        "dark" => {
            let _ = window.set_theme(Some(tauri::Theme::Dark));
            Ok("dark".to_string())
        }
        "light" => {
            let _ = window.set_theme(Some(tauri::Theme::Light));
            Ok("light".to_string())
        }
        _ => {
            let _ = window.set_theme(None);
            Ok(detect_system_theme(&window).to_string())
        }
    }
}

fn resolve_autosave_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let base = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Failed resolving app_data_dir: {e}"))?;
    Ok(base.join("autosave"))
}

fn has_dataset_files(dir: &std::path::Path) -> bool {
    dir.is_dir()
        && resolve_data_file(dir, "bls.dat").is_file()
        && resolve_data_file(dir, "sprache.dat").is_file()
}

fn push_dataset_subcandidates(out: &mut Vec<PathBuf>, base: PathBuf, subdirs: &[&str]) {
    out.push(base.clone());
    for sub in subdirs {
        out.push(base.join(sub));
    }
}

fn ensure_owner_writable(path: &std::path::Path) {
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        if let Ok(meta) = fs::metadata(path) {
            let mut perms = meta.permissions();
            let mode = perms.mode();
            if (mode & 0o200) == 0 {
                perms.set_mode(mode | 0o200);
                let _ = fs::set_permissions(path, perms);
            }
        }
    }
    #[cfg(not(unix))]
    {
        #[allow(clippy::permissions_set_readonly_false)]
        if let Ok(meta) = fs::metadata(path) {
            let mut perms = meta.permissions();
            if perms.readonly() {
                perms.set_readonly(false);
                let _ = fs::set_permissions(path, perms);
            }
        }
    }
}

fn seed_dataset_dir_if_missing(src: &std::path::Path, dst: &std::path::Path) -> Result<bool, String> {
    if !has_dataset_files(src) {
        return Ok(false);
    }
    if has_dataset_files(dst) {
        return Ok(true);
    }
    fs::create_dir_all(dst)
        .map_err(|e| format!("Failed creating dataset directory {}: {e}", dst.display()))?;
    let entries = fs::read_dir(src)
        .map_err(|e| format!("Failed reading bundled dataset {}: {e}", src.display()))?;
    for entry in entries {
        let entry = entry
            .map_err(|e| format!("Failed iterating bundled dataset {}: {e}", src.display()))?;
        let file_name = entry.file_name();
        if file_name.to_str().is_some_and(|n| n.starts_with('.')) {
            continue;
        }
        let src_path = entry.path();
        if !src_path.is_file() {
            continue;
        }
        let target_file = dst.join(&file_name);
        if !target_file.exists() {
            fs::copy(&src_path, &target_file).map_err(|e| {
                format!(
                    "Failed copying dataset file {} -> {}: {e}",
                    src_path.display(),
                    target_file.display()
                )
            })?;
            ensure_owner_writable(&target_file);
        }
    }
    Ok(has_dataset_files(dst))
}

#[tauri::command]
fn detect_default_data_dir_cmd(app: tauri::AppHandle) -> Option<String> {
    let mut writable_candidates: Vec<PathBuf> = Vec::new();
    if let Ok(app_dir) = app.path().app_data_dir() {
        writable_candidates.push(app_dir.join("data"));
        push_dataset_subcandidates(&mut writable_candidates, app_dir, &["nutrisurvey", "NUTRISURVEY"]);
    }
    if let Ok(doc_dir) = app.path().document_dir() {
        writable_candidates.push(doc_dir.join("NutriSurvey"));
        writable_candidates.push(doc_dir.join("NUTRISURVEY"));
    }
    if let Ok(home_dir) = app.path().home_dir() {
        writable_candidates.push(home_dir.join("NutriSurvey"));
        writable_candidates.push(home_dir.join("NUTRISURVEY"));
    }
    if let Some(existing) = writable_candidates.into_iter().find(|cand| has_dataset_files(cand)) {
        return Some(existing.to_string_lossy().to_string());
    }

    let mut bundled_candidates: Vec<PathBuf> = Vec::new();
    if let Ok(res_dir) = app.path().resource_dir() {
        bundled_candidates.push(res_dir.join("data"));
        bundled_candidates.push(res_dir.clone());
        bundled_candidates.push(res_dir.join("resources").join("data"));
        bundled_candidates.push(res_dir.join("nutrisurvey"));
        bundled_candidates.push(res_dir.join("NUTRISURVEY"));
    }
    if let Some(exe_dir) = std::env::current_exe()
        .ok()
        .and_then(|p| p.parent().map(|d| d.to_path_buf()))
    {
        bundled_candidates.push(exe_dir.join("data"));
        bundled_candidates.push(exe_dir.clone());
        bundled_candidates.push(exe_dir.join("resources").join("data"));
        bundled_candidates.push(exe_dir.join("NUTRISURVEY"));
    }
    if let Some(bundled_dir) = bundled_candidates.into_iter().find(|cand| has_dataset_files(cand)) {
        if let Ok(app_dir) = app.path().app_data_dir() {
            let target = app_dir.join("data");
            if seed_dataset_dir_if_missing(&bundled_dir, &target).unwrap_or(false) {
                return Some(target.to_string_lossy().to_string());
            }
        }
        return Some(bundled_dir.to_string_lossy().to_string());
    }
    None
}

#[tauri::command]
fn save_autosave_snapshot_cmd(
    app: tauri::AppHandle,
    input: autosave::SaveAutosaveInput,
) -> Result<autosave::AutosaveSnapshotMeta, String> {
    let dir = resolve_autosave_dir(&app)?;
    autosave::save_snapshot_in_dir(&dir, input)
}

#[tauri::command]
fn list_autosave_snapshots_cmd(
    app: tauri::AppHandle,
) -> Result<Vec<autosave::AutosaveSnapshotMeta>, String> {
    let dir = resolve_autosave_dir(&app)?;
    autosave::list_snapshots_in_dir(&dir)
}

#[tauri::command]
fn load_autosave_snapshot_cmd(
    app: tauri::AppHandle,
    id: String,
) -> Result<autosave::AutosaveSnapshotRecord, String> {
    let dir = resolve_autosave_dir(&app)?;
    autosave::load_snapshot_in_dir(&dir, &id)
}

#[tauri::command]
fn delete_autosave_snapshot_cmd(app: tauri::AppHandle, id: String) -> Result<bool, String> {
    let dir = resolve_autosave_dir(&app)?;
    autosave::delete_snapshot_in_dir(&dir, &id)
}

#[tauri::command]
fn clear_autosave_snapshots_cmd(app: tauri::AppHandle) -> Result<usize, String> {
    let dir = resolve_autosave_dir(&app)?;
    autosave::clear_snapshots_in_dir(&dir)
}

fn resolve_ai_config_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_data_dir()
        .map_err(|e| format!("Failed resolving app data dir: {e}"))
}

#[tauri::command]
fn ai_get_status_cmd(app: tauri::AppHandle) -> Result<ai::AiStatus, String> {
    let dir = resolve_ai_config_dir(&app)?;
    Ok(ai::get_status_in_dir(&dir))
}

#[tauri::command]
fn ai_set_password_cmd(
    app: tauri::AppHandle,
    new_password: String,
    current_password: Option<String>,
) -> Result<ai::AiStatus, String> {
    let dir = resolve_ai_config_dir(&app)?;
    ai::set_password_in_dir(&dir, current_password.as_deref(), &new_password)
}

#[tauri::command]
fn ai_unlock_config_cmd(
    app: tauri::AppHandle,
    password: String,
) -> Result<ai::AiUnlockedConfig, String> {
    let dir = resolve_ai_config_dir(&app)?;
    ai::unlock_config_in_dir(&dir, &password)
}

#[tauri::command]
fn ai_save_config_cmd(
    app: tauri::AppHandle,
    password: String,
    api_key: String,
    model_id: String,
    base_url: Option<String>,
) -> Result<ai::AiStatus, String> {
    let dir = resolve_ai_config_dir(&app)?;
    ai::save_config_in_dir(&dir, &password, &api_key, &model_id, base_url.as_deref())
}

#[tauri::command]
fn ai_reset_config_cmd(app: tauri::AppHandle) -> Result<ai::AiStatus, String> {
    let dir = resolve_ai_config_dir(&app)?;
    ai::reset_config_in_dir(&dir)
}

#[tauri::command]
async fn ai_chat_cmd(
    app: tauri::AppHandle,
    messages: Vec<ai::AiChatMessage>,
    worksheet_snapshot: ai_tools::AiWorksheetSnapshot,
    state: State<'_, Mutex<AppState>>,
) -> Result<ai::AiChatReply, String> {
    let dir = resolve_ai_config_dir(&app)?;
    ai::chat_openrouter_in_dir_with_progress(
        &dir,
        messages,
        |tool_name, args, logs, pending| {
            let Ok(st) = state.lock() else {
                return serde_json::json!({
                    "status": "error",
                    "error": "Gagal mengunci AppState untuk eksekusi tool."
                })
                .to_string();
            };
            let data = ai_tools::AiAppDataRef {
                foods: &st.foods,
                by_code: &st.by_code,
                meta: &st.meta,
                rec_files: &st.rec_files,
                headings: &st.headings,
            };
            ai_tools::execute_tool(tool_name, args, &worksheet_snapshot, &data, logs, pending)
        },
        |ev| {
            let _ = app.emit("ai-progress", &ev);
        },
    )
    .await
}

#[tauri::command]
async fn ai_test_connection_cmd(
    app: tauri::AppHandle,
    password: String,
    api_key: Option<String>,
    model_id: Option<String>,
) -> Result<ai::AiTestResult, String> {
    let dir = resolve_ai_config_dir(&app)?;
    ai::test_connection_in_dir(&dir, &password, api_key, model_id).await
}

struct ExitGuard(AtomicBool);

#[tauri::command]
fn confirm_app_exit_cmd(app: tauri::AppHandle, guard: State<ExitGuard>) {
    guard.0.store(true, Ordering::SeqCst);
    app.exit(0);
}

fn main() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(ExitGuard(AtomicBool::new(false)))
        .manage(Mutex::new(AppState {
            data_dir: None,
            meta: Vec::new(),
            units: HashMap::new(),
            foods: Vec::new(),
            by_code: HashMap::new(),
            groups: Vec::new(),
            gruppen_tree: Vec::new(),
            rec_files: HashMap::new(),
            headings: Vec::new(),
            occupation_count: 31,
            activities: Vec::new(),
            deckung: Vec::new(),
            recipes: HashMap::new(),
            retention: Vec::new(),
            lms: Vec::new(),
            who2005: Vec::new(),
        }))
        .invoke_handler(tauri::generate_handler![
            load_dataset,
            detect_default_data_dir_cmd,
            search_foods_advanced_cmd,
            compute_nutrient_stats_for_groups_cmd,
            search_foods_nutrients_cmd,
            import_epl_grid,
            save_epl_grid,
            write_and_open_rtf,
            write_and_open_tsv,
            save_cp1252_file,
            copy_rtf_to_clipboard,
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
            get_foods_portions_cmd,
            save_food_portions_cmd,
            save_modified_foods_cmd,
            read_lm_info_cmd,
            write_lm_info_cmd,
            is_food_used_in_recipes_cmd,
            find_food_picture_cmd,
            export_foods_txt_cmd,
            import_foods_txt_cmd,
            list_fta_files_cmd,
            load_fta_foods_cmd,
            load_fta_with_flags_cmd,
            import_fta_foods_cmd,
            get_recipes_cmd,
            get_recipes_workspace_cmd,
            save_recipe_cmd,
            recalculate_all_recipes_cmd,
            save_record_as_recipe_cmd,
            save_descriptions_cmd,
            save_headings_cmd,
            reset_sprache_cmd,
            get_deckung_details_cmd,
            run_multi_analysis_cmd,
            build_shopping_list_cmd,
            load_foodfreq_cmd,
            load_interview_cmd,
            open_interview_cmd,
            save_interview_cmd,
            import_previous_version_cmd,
            load_anthro_children_cmd,
            save_anthro_children_cmd,
            compute_anthro_cmd,
            get_anthro_curves_cmd,
            open_external_url_cmd,
            set_ui_zoom_cmd,
            set_window_theme_cmd,
            save_autosave_snapshot_cmd,
            list_autosave_snapshots_cmd,
            load_autosave_snapshot_cmd,
            delete_autosave_snapshot_cmd,
            clear_autosave_snapshots_cmd,
            ai_get_status_cmd,
            ai_set_password_cmd,
            ai_unlock_config_cmd,
            ai_save_config_cmd,
            ai_reset_config_cmd,
            ai_chat_cmd,
            ai_test_connection_cmd,
            confirm_app_exit_cmd
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application");

    app.run(|app_handle, event| {
        if let tauri::RunEvent::ExitRequested { api, code, .. } = event {
            let allowed = app_handle
                .try_state::<ExitGuard>()
                .map(|g| g.0.load(Ordering::SeqCst))
                .unwrap_or(true);
            if code.is_none() && !allowed {
                if let Some(win) = app_handle.get_webview_window("main") {
                    api.prevent_exit();
                    let _ = win.emit("app-exit-requested", ());
                }
            }
        }
    });
}

#[cfg(test)]
mod context_menu_tests {
    use super::*;
    use std::collections::HashSet;

    fn make_food(code: &str, has_picture: bool) -> FoodRecord {
        FoodRecord {
            code: code.to_string(),
            name: code.to_string(),
            synonyms: String::new(),
            nutrients: Vec::new(),
            default_portion_g: 100.0,
            portions: Vec::new(),
            kitchen_waste: 0.0,
            has_picture,
        }
    }

    #[test]
    fn dataset_available_prefixes_and_picture_codes_consistency() {
        let manifest_dir = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
        let mut candidates: Vec<PathBuf> = Vec::new();
        if let Some(env_dir) = std::env::var_os("NUTRISURVEY_DATA_DIR") {
            candidates.push(PathBuf::from(env_dir));
        }
        candidates.push(manifest_dir.join("resources").join("data"));
        candidates.push(manifest_dir.join("..").join("..").join("NUTRISURVEY"));
        candidates.push(manifest_dir.join("..").join("NUTRISURVEY"));
        let Some(dir) = candidates
            .into_iter()
            .find(|d| d.join("bls.dat").is_file() && d.join("sprache.dat").is_file())
        else {
            return;
        };
        let bls = dir.join("bls.dat");
        let sprache = dir.join("sprache.dat");
        let (_meta, units) = parse_sprache(&sprache).expect("parse_sprache");
        let groups = parse_sprache_main_groups(&sprache).expect("parse_sprache_main_groups");
        assert_eq!(groups.len(), 24, "main groups must stay unfiltered at 24");

        let foods = parse_bls(&bls, &units).expect("parse_bls");
        let prefixes = collect_available_group_prefixes(&foods);
        assert!(!prefixes.iter().any(|p| p == "X"));
        assert!(!prefixes.iter().any(|p| p == "Y"));
        assert!(prefixes.iter().any(|p| p == "B"));
        assert!(prefixes.iter().any(|p| p == "_"));

        let pic_codes = collect_picture_codes(&foods);
        let expected: HashSet<&str> = foods
            .iter()
            .filter(|f| f.has_picture)
            .map(|f| f.code.as_str())
            .collect();
        assert!(!pic_codes.is_empty());
        assert_eq!(pic_codes.len(), foods.iter().filter(|f| f.has_picture).count());
        assert!(pic_codes.iter().all(|c| expected.contains(c.as_str())));
    }

    #[test]
    fn context_menu_helpers_and_recipe_lookup() {
        let foods = vec![
            make_food(" b101 ", true),
            make_food("B202", false),
            make_food("_rec1", true),
            make_food("   ", false),
        ];
        assert_eq!(collect_available_group_prefixes(&foods), vec!["B", "_"]);
        assert_eq!(collect_picture_codes(&foods), vec![" b101 ", "_rec1"]);

        let meta = SelectedFoodMeta {
            row_no: Some(1),
            code: "B101".into(),
            name: "Bread".into(),
            default_portion_g: 50.0,
            portions: Vec::new(),
            kitchen_waste: 0.0,
            has_picture: true,
        };
        let json = serde_json::to_value(&meta).expect("serialize SelectedFoodMeta");
        assert_eq!(json["hasPicture"], serde_json::json!(true));

        let mut recipes = HashMap::new();
        recipes.insert(
            "_REC1".to_string(),
            RecipeEntry {
                code: "_REC1".to_string(),
                name: "Test Recipe".to_string(),
                yield_grams: 100.0,
                ingredients: Vec::new(),
                notes: String::new(),
            },
        );
        assert!(lookup_recipe_composition(&recipes, "_REC1").is_some());
        assert!(lookup_recipe_composition(&recipes, " _rec1 ").is_some());
        assert!(lookup_recipe_composition(&recipes, "missing").is_none());
    }

    #[test]
    fn food_portion_updates_preserve_nutrients_and_unit_codes() {
        let orig_nuts = vec![418.0_f32; 224];
        let mut f1 = make_food("B101", false);
        f1.nutrients = orig_nuts.clone();
        f1.synonyms = "Bread syn".to_string();
        f1.kitchen_waste = 12.5;
        f1.portions = vec![
            PortionOption {
                label: "Bar".to_string(),
                grams: 25.0,
                unit_code: Some(93),
            },
            PortionOption {
                label: "Bar".to_string(),
                grams: 40.0,
                unit_code: Some(94),
            },
        ];

        let mut f2 = make_food("F202", true);
        f2.nutrients = vec![123.0_f32; 224];
        f2.default_portion_g = 150.0;
        f2.portions = vec![PortionOption {
            label: "Piece".to_string(),
            grams: 120.0,
            unit_code: Some(12),
        }];

        let mut foods = vec![f1, f2.clone()];
        let by_code: HashMap<String, usize> = foods
            .iter()
            .enumerate()
            .map(|(i, f)| (f.code.clone(), i))
            .collect();

        let updates = vec![FoodPortionUpdate {
            code: "B101".to_string(),
            default_portion_g: 80.0,
            portions: vec![
                PortionOption {
                    label: "Bar".to_string(),
                    grams: 30.0,
                    unit_code: Some(93),
                },
                PortionOption {
                    label: "Bar".to_string(),
                    grams: 45.0,
                    unit_code: Some(94),
                },
            ],
        }];

        let updated = apply_food_portion_updates(&mut foods, &by_code, &updates);
        assert_eq!(updated, 1);
        assert_eq!(foods[0].default_portion_g, 80.0);
        assert_eq!(foods[0].nutrients, orig_nuts);
        assert_eq!(foods[0].synonyms, "Bread syn");
        assert_eq!(foods[0].kitchen_waste, 12.5);
        assert_eq!(foods[0].portions.len(), 2);
        assert_eq!(foods[0].portions[0].unit_code, Some(93));
        assert_eq!(foods[0].portions[0].grams, 30.0);
        assert_eq!(foods[0].portions[1].unit_code, Some(94));
        assert_eq!(foods[0].portions[1].grams, 45.0);

        // Untouched food remains identical
        assert_eq!(foods[1].default_portion_g, f2.default_portion_g);
        assert_eq!(foods[1].nutrients, f2.nutrients);
        assert_eq!(foods[1].portions.len(), 1);
        assert_eq!(foods[1].portions[0].unit_code, Some(12));
    }

    #[test]
    fn clamp_ui_zoom_bounds_and_rejects_non_finite() {
        assert_eq!(clamp_ui_zoom(0.5), Ok(0.70));
        assert_eq!(clamp_ui_zoom(0.70), Ok(0.70));
        assert_eq!(clamp_ui_zoom(1.0), Ok(1.0));
        assert_eq!(clamp_ui_zoom(1.25), Ok(1.25));
        assert_eq!(clamp_ui_zoom(2.0), Ok(1.50));
        assert!(clamp_ui_zoom(f64::NAN).is_err());
        assert!(clamp_ui_zoom(f64::INFINITY).is_err());
    }

    #[test]
    fn has_dataset_files_checks_bls_and_sprache_case_insensitively() {
        let base = std::env::temp_dir().join(format!("ns_m1_detect_dir_{}", std::process::id()));
        let _ = fs::remove_dir_all(&base);
        fs::create_dir_all(&base).unwrap();
        assert!(!has_dataset_files(&base));

        fs::write(base.join("BLS.DAT"), b"x").unwrap();
        assert!(!has_dataset_files(&base));

        fs::write(base.join("SPRACHE.DAT"), b"y").unwrap();
        assert!(has_dataset_files(&base));

        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn seed_dataset_dir_if_missing_copies_once_and_preserves_existing_files() {
        let root = std::env::temp_dir().join(format!("ns_m1_seed_dir_{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        let src = root.join("src");
        let dst = root.join("dst");
        let missing_src = root.join("missing");
        fs::create_dir_all(&src).unwrap();

        assert_eq!(seed_dataset_dir_if_missing(&missing_src, &dst), Ok(false));

        fs::write(src.join("bls.dat"), b"bundled-bls").unwrap();
        fs::write(src.join("sprache.dat"), b"bundled-sprache").unwrap();
        fs::write(src.join("extra.rcd"), b"bundled-rcd").unwrap();
        fs::write(src.join(".DS_Store"), b"ignored").unwrap();

        assert_eq!(seed_dataset_dir_if_missing(&src, &dst), Ok(true));
        assert_eq!(fs::read(dst.join("bls.dat")).unwrap(), b"bundled-bls");
        assert_eq!(fs::read(dst.join("sprache.dat")).unwrap(), b"bundled-sprache");
        assert_eq!(fs::read(dst.join("extra.rcd")).unwrap(), b"bundled-rcd");
        assert!(!dst.join(".DS_Store").exists());

        // Existing user dataset must never be overwritten on subsequent launches
        fs::write(dst.join("bls.dat"), b"user-modified-bls").unwrap();
        assert_eq!(seed_dataset_dir_if_missing(&src, &dst), Ok(true));
        assert_eq!(fs::read(dst.join("bls.dat")).unwrap(), b"user-modified-bls");

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn bundled_resources_dataset_is_valid_and_parses() {
        let dir = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("resources")
            .join("data");
        assert!(
            has_dataset_files(&dir),
            "bundled dataset dir missing bls.dat or sprache.dat: {}",
            dir.display()
        );
        let (_meta, units) = parse_sprache(&resolve_data_file(&dir, "sprache.dat")).expect("parse_sprache");
        let foods = parse_bls(&resolve_data_file(&dir, "bls.dat"), &units).expect("parse_bls");
        assert!(
            foods.len() > 2000,
            "expected > 2000 foods in bundled bls.dat, got {}",
            foods.len()
        );
    }

    #[cfg(not(target_os = "macos"))]
    #[test]
    fn copy_rtf_to_clipboard_returns_false_on_non_macos() {
        let res = copy_rtf_to_clipboard("{\\rtf1 hi}".to_string(), "hi".to_string());
        assert_eq!(res, Ok(false));
    }

    #[test]
    fn autosum_all_scope_row_deserializes_as_empty_and_keeps_epl_parity() {
        let json_rows = serde_json::json!([
            { "kind": "heading", "code": "", "name": "BREAKFAST", "grams": 0.0, "portion": "", "meal": "BREAKFAST" },
            { "kind": "food", "code": "F1", "name": "Apple", "grams": 100.0, "portion": "", "meal": "BREAKFAST" },
            { "kind": "autosum", "code": "", "name": "Σ SUM", "sumScope": "block", "grams": 0.0, "portion": "", "meal": "BREAKFAST" },
            { "kind": "heading", "code": "", "name": "DINNER", "grams": 0.0, "portion": "", "meal": "DINNER" },
            { "kind": "food", "code": "F2", "name": "Rice", "grams": 150.0, "portion": "", "meal": "DINNER" },
            { "kind": "autosum", "code": "", "name": "Σ TOTAL", "sumScope": "all", "grams": 0.0, "portion": "", "meal": "DINNER" }
        ]);
        let rows: Vec<GridRow> = serde_json::from_value(json_rows).expect("deserialize rows with autosum");
        assert_eq!(rows[2].kind, GridRowKind::Empty);
        assert_eq!(rows[5].kind, GridRowKind::Empty);

        let diet_items = rows_to_diet_items(&rows);
        assert_eq!(diet_items.len(), 2);

        let exported = export_diet_epl_grid(&rows, &[]);
        assert!(!exported.contains("SUM"));
        assert!(!exported.contains("TOTAL"));
        let lines: Vec<&str> = exported.lines().collect();
        assert_eq!(lines[0], "\t\tBREAKFAST");
        assert_eq!(lines[2], "\t\t");
        assert_eq!(lines[3], "\t\tDINNER");
    }

    #[test]
    fn write_unique_temp_output_creates_distinct_files_without_overwrite() {
        let p1 = write_unique_temp_output("report/../test", "txt", b"first").expect("p1");
        let p2 = write_unique_temp_output("report/../test", "txt", b"second").expect("p2");
        assert_ne!(p1, p2);
        assert_eq!(fs::read(&p1).unwrap(), b"first");
        assert_eq!(fs::read(&p2).unwrap(), b"second");
        let _ = fs::remove_file(&p1);
        let _ = fs::remove_file(&p2);
    }

    #[cfg(target_os = "windows")]
    #[test]
    fn detect_windows_apps_theme_returns_valid_theme_or_none() {
        let detected = detect_windows_apps_theme();
        assert!(matches!(detected, Some("dark") | Some("light") | None));
        if let Some(theme) = detected {
            eprintln!("detected_windows_apps_theme={theme}");
        }
    }
}
