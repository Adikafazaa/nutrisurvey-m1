use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::Path;

pub const BLS_RECORD_SIZE: usize = 1156;
pub const RCD_RECORD_SIZE: usize = 957;
pub const NUM_NUTRIENTS: usize = 224;
pub const KCAL_FACTOR: f32 = 4.184;
pub const ATWATER_PROTEIN: f32 = 17.0;
pub const ATWATER_FAT: f32 = 37.0;
pub const ATWATER_CARB: f32 = 17.0;
pub const ATWATER_ALCOHOL: f32 = 29.0;

// Windows-1252 bytes 0x80..0x9F mapped to Unicode; 0xA0..0xFF match Latin-1 directly.
const CP1252_80_9F: [char; 32] = [
    '\u{20AC}', '\u{0081}', '\u{201A}', '\u{0192}', '\u{201E}', '\u{2026}', '\u{2020}', '\u{2021}',
    '\u{02C6}', '\u{2030}', '\u{0160}', '\u{2039}', '\u{0152}', '\u{008D}', '\u{017D}', '\u{008F}',
    '\u{0090}', '\u{2018}', '\u{2019}', '\u{201C}', '\u{201D}', '\u{2022}', '\u{2013}', '\u{2014}',
    '\u{02DC}', '\u{2122}', '\u{0161}', '\u{203A}', '\u{0153}', '\u{009D}', '\u{017E}', '\u{0178}',
];

pub fn decode_cp1252(bytes: &[u8]) -> String {
    bytes
        .iter()
        .map(|&b| match b {
            0x80..=0x9F => CP1252_80_9F[(b - 0x80) as usize],
            _ => b as char,
        })
        .collect()
}

pub fn encode_cp1252(text: &str) -> Vec<u8> {
    text.chars()
        .map(|ch| {
            let code = ch as u32;
            if code <= 0x7F || (0xA0..=0xFF).contains(&code) {
                code as u8
            } else if let Some(pos) = CP1252_80_9F.iter().position(|&c| c == ch) {
                (0x80 + pos) as u8
            } else {
                b'?'
            }
        })
        .collect()
}

fn short_str(buf: &[u8], max_len: usize) -> String {
    let n = (buf[0] as usize).min(max_len).min(buf.len().saturating_sub(1));
    decode_cp1252(&buf[1..1 + n])
}

fn read_f32_le(buf: &[u8], off: usize) -> f32 {
    f32::from_le_bytes([buf[off], buf[off + 1], buf[off + 2], buf[off + 3]])
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NutrientMeta {
    pub index: usize,
    pub name: String,
    pub short_name: String,
    pub unit: String,
    pub code: String,
    pub decimals: u8,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PortionOption {
    pub label: String,
    pub grams: f32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FoodRecord {
    pub code: String,
    pub name: String,
    pub nutrients: Vec<f32>,
    pub default_portion_g: f32,
    pub portions: Vec<PortionOption>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FoodSummary {
    pub code: String,
    pub name: String,
    pub energy_kcal: f32,
    pub protein_g: f32,
    pub fat_g: f32,
    pub carb_g: f32,
    pub default_portion_g: f32,
    pub portions: Vec<PortionOption>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RecGroup {
    pub label: String,
    pub nutrients: Vec<f32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DietItem {
    pub meal: String,
    pub grams: f32,
    pub code: String,
    pub name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NutrientSummaryRow {
    pub index: usize,
    pub name: String,
    pub unit: String,
    pub amount: f32,
    pub recommended: Option<f32>,
    pub pct_of_rec: Option<f32>,
    pub decimals: u8,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MacroPct {
    pub protein: f32,
    pub fat: f32,
    pub carb: f32,
    pub alcohol: f32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlanAnalysis {
    pub rows: Vec<NutrientSummaryRow>,
    pub macro_pct: MacroPct,
}

pub fn parse_sprache(path: &Path) -> Result<(Vec<NutrientMeta>, HashMap<u8, String>), String> {
    let raw = fs::read(path).map_err(|e| format!("Failed reading sprache.dat: {e}"))?;
    let text = decode_cp1252(&raw);
    let lines: Vec<&str> = text.lines().collect();
    if lines.len() < NUM_NUTRIENTS * 5 {
        return Err("sprache.dat too short".into());
    }
    let mut nutrients = Vec::with_capacity(NUM_NUTRIENTS);
    for i in 0..NUM_NUTRIENTS {
        let b = i * 5;
        let dec = lines[b + 4].trim().parse::<u8>().unwrap_or(0);
        nutrients.push(NutrientMeta {
            index: i,
            name: lines[b].to_string(),
            short_name: lines[b + 1].to_string(),
            unit: lines[b + 2].trim().to_string(),
            code: lines[b + 3].trim().to_string(),
            decimals: dec,
        });
    }
    let mut units = HashMap::new();
    let delims: Vec<usize> = lines
        .iter()
        .enumerate()
        .filter_map(|(i, l)| if *l == "¥" { Some(i) } else { None })
        .collect();
    if delims.len() >= 2 {
        for (idx, l) in lines[delims[0] + 1..delims[1]].iter().enumerate() {
            if let Ok(code) = u8::try_from(idx + 1) {
                units.insert(code, (*l).to_string());
            }
        }
    }
    Ok((nutrients, units))
}

pub fn parse_bls(path: &Path, units: &HashMap<u8, String>) -> Result<Vec<FoodRecord>, String> {
    let data = fs::read(path).map_err(|e| format!("Failed reading bls.dat: {e}"))?;
    if data.len() % BLS_RECORD_SIZE != 0 {
        return Err(format!("Unexpected bls.dat size: {}", data.len()));
    }
    let mut foods = Vec::with_capacity(data.len() / BLS_RECORD_SIZE);
    for rec in data.chunks_exact(BLS_RECORD_SIZE) {
        let code = short_str(&rec[0..8], 7);
        let name = short_str(&rec[8..209], 200);
        let mut nutrients = Vec::with_capacity(NUM_NUTRIENTS);
        for k in 0..NUM_NUTRIENTS {
            nutrients.push(read_f32_le(rec, 0x0D2 + k * 4));
        }
        let default_portion_g = read_f32_le(rec, 0x452);
        let mut portions = Vec::new();
        for p in 0..8 {
            let g = read_f32_le(rec, 0x456 + p * 4);
            let ucode = rec[0x476 + p];
            if g > 0.0 && ucode > 0 {
                let label = units
                    .get(&ucode)
                    .cloned()
                    .unwrap_or_else(|| format!("Portion {ucode}"));
                portions.push(PortionOption { label, grams: g });
            }
        }
        foods.push(FoodRecord {
            code,
            name,
            nutrients,
            default_portion_g,
            portions,
        });
    }
    Ok(foods)
}

pub fn parse_rcd(path: &Path) -> Result<Vec<RecGroup>, String> {
    let data = fs::read(path).map_err(|e| format!("Failed reading {}: {e}", path.display()))?;
    if data.len() % RCD_RECORD_SIZE != 0 {
        return Err(format!("Unexpected .rcd size: {}", data.len()));
    }
    let mut groups = Vec::with_capacity(data.len() / RCD_RECORD_SIZE);
    for rec in data.chunks_exact(RCD_RECORD_SIZE) {
        let label = short_str(&rec[0..61], 60);
        let mut nutrients = Vec::with_capacity(NUM_NUTRIENTS);
        for k in 0..NUM_NUTRIENTS {
            nutrients.push(read_f32_le(rec, 0x03D + k * 4));
        }
        groups.push(RecGroup { label, nutrients });
    }
    Ok(groups)
}

pub fn parse_gruppen(path: &Path) -> Result<Vec<(String, String)>, String> {
    let raw = fs::read(path).map_err(|e| format!("Failed reading gruppen.dat: {e}"))?;
    let text = decode_cp1252(&raw);
    let mut groups = Vec::new();
    for line in text.lines() {
        let t = line.trim();
        if t.len() >= 3 && !t.starts_with('(') {
            if let Some((code, label)) = t.split_once(' ') {
                if code.len() == 2 {
                    groups.push((code.to_string(), label.trim().to_string()));
                }
            }
        }
    }
    Ok(groups)
}

pub fn parse_diet_epl(path: &Path, foods_by_code: &HashMap<String, usize>, foods: &[FoodRecord]) -> Result<Vec<DietItem>, String> {
    let raw = fs::read(path).map_err(|e| format!("Failed reading {}: {e}", path.display()))?;
    let text = decode_cp1252(&raw);
    let mut items = Vec::new();
    let mut meal = "BREAKFAST".to_string();
    for line in text.lines() {
        let cols: Vec<&str> = line.split('\t').collect();
        if cols.len() >= 3 && cols[0].trim().is_empty() && !cols[2].trim().is_empty() {
            meal = cols[2].trim().to_string();
        } else if cols.len() >= 3 && !cols[0].trim().is_empty() && cols[1].trim().len() == 7 && !cols[2].trim().is_empty() {
            let grams = cols[0].trim().replace(',', ".").parse::<f32>().unwrap_or(0.0);
            let code = cols[1].trim().to_string();
            let name = foods_by_code
                .get(&code)
                .map(|&i| foods[i].name.clone())
                .unwrap_or_else(|| cols[2].trim().to_string());
            items.push(DietItem { meal: meal.clone(), grams, code, name });
        }
    }
    Ok(items)
}

pub fn export_diet_epl(items: &[DietItem]) -> String {
    let mut out = String::new();
    let mut cur_meal = String::new();
    for item in items {
        if item.meal != cur_meal {
            if !out.is_empty() {
                out.push_str("\t\t\r\n");
            }
            cur_meal = item.meal.clone();
            out.push_str(&format!("\t\t{}\r\n\t\t\r\n", cur_meal));
        }
        out.push_str(&format!("{}\t{}\t{}\t\r\n", item.grams, item.code, item.name));
    }
    // nutrisurvey.exe trims the final 2 footer lines on open; append blank markers so the last food is preserved.
    out.push_str("\t\t\r\n\t\t\r\n");
    out
}

pub fn calculate_totals(
    items: &[DietItem],
    foods_by_code: &HashMap<String, usize>,
    foods: &[FoodRecord],
    kcal: bool,
    days: u32,
) -> Vec<f32> {
    let mut totals = vec![0.0_f32; NUM_NUTRIENTS];
    for item in items {
        if let Some(&idx) = foods_by_code.get(&item.code) {
            let food = &foods[idx];
            for (k, &val) in food.nutrients.iter().enumerate() {
                if val >= 0.0 {
                    totals[k] += (val / 100.0) * item.grams;
                }
            }
        }
    }
    if kcal {
        totals[0] /= KCAL_FACTOR;
    }
    let d = days.max(1) as f32;
    if days > 1 {
        for v in &mut totals {
            *v /= d;
        }
    }
    totals
}

pub fn macro_energy_pct(totals: &[f32]) -> MacroPct {
    let e_prot = totals[2] * ATWATER_PROTEIN;
    let e_fat = totals[3] * ATWATER_FAT;
    let e_carb = totals[4] * ATWATER_CARB;
    let e_alc = totals[8] * ATWATER_ALCOHOL;
    let total = e_prot + e_fat + e_carb + e_alc;
    if total <= 0.0 {
        return MacroPct { protein: 0.0, fat: 0.0, carb: 0.0, alcohol: 0.0 };
    }
    MacroPct {
        protein: e_prot / total * 100.0,
        fat: e_fat / total * 100.0,
        carb: e_carb / total * 100.0,
        alcohol: e_alc / total * 100.0,
    }
}

pub fn adjust_recommendations_12_30_58(energy_kj: f32, rec: &mut [f32]) {
    let mut prot_g = (energy_kj * 12.0) / (ATWATER_PROTEIN * 100.0);
    let mut excess_kj = 0.0_f32;
    if prot_g > 80.0 {
        excess_kj = (prot_g - 80.0) * ATWATER_PROTEIN;
        prot_g = 80.0;
    }
    let fat_g = (energy_kj * 30.0) / (ATWATER_FAT * 100.0);
    let carb_g = excess_kj / (ATWATER_CARB * 100.0) + (energy_kj * 58.0) / (ATWATER_CARB * 100.0);
    rec[0] = energy_kj;
    rec[2] = prot_g;
    rec[3] = fat_g;
    rec[4] = carb_g;
}

pub const DEFAULT_DISPLAY_INDICES: [usize; 24] = [
    0, 1, 2, 3, 4, 5, 8, 126, 131, 9, 11, 13, 16, 17, 21, 24, 27, 28, 29, 30, 31, 32, 35, 36,
];

pub fn nutrient_presets() -> Vec<(&'static str, Vec<usize>)> {
    vec![
        ("Standard", DEFAULT_DISPLAY_INDICES.to_vec()),
        ("Main nutrients", vec![0, 1, 2, 3, 4, 5, 8, 126, 131]),
        (
            "Fats",
            [vec![0, 3], (88..=131).collect::<Vec<_>>()].concat(),
        ),
        (
            "Amino acids",
            [vec![0, 2], (65..=87).collect::<Vec<_>>()].concat(),
        ),
        ("Vitamins", [vec![0], (9..=27).collect::<Vec<_>>()].concat()),
        ("Minerals", [vec![0], (28..=40).collect::<Vec<_>>()].concat()),
        ("All", (0..NUM_NUTRIENTS).collect()),
    ]
}

fn build_plan_analysis(
    totals: &[f32],
    meta: &[NutrientMeta],
    rec_group: Option<&RecGroup>,
    indices: &[usize],
    kcal: bool,
    use_12_30_58: bool,
    target_energy_kcal: Option<f32>,
) -> PlanAnalysis {
    let macro_pct = macro_energy_pct(totals);

    let mut rec_vals = rec_group
        .map(|g| g.nutrients.clone())
        .unwrap_or_else(|| vec![-1.0; NUM_NUTRIENTS]);

    if use_12_30_58 {
        let e_kj = target_energy_kcal
            .map(|k| k * KCAL_FACTOR)
            .unwrap_or_else(|| rec_vals[0].max(0.0));
        if e_kj > 0.0 {
            adjust_recommendations_12_30_58(e_kj, &mut rec_vals);
        }
    }
    if kcal && rec_vals[0] >= 0.0 {
        rec_vals[0] /= KCAL_FACTOR;
    }

    let rows = indices
        .iter()
        .filter_map(|&idx| meta.get(idx).map(|m| (idx, m)))
        .map(|(idx, m)| {
            let amount = totals[idx];
            let rec = if rec_vals[idx] >= 0.0 {
                Some(rec_vals[idx])
            } else {
                None
            };
            let pct_of_rec = rec.filter(|&r| r > 0.0).map(|r| (100.0 / r) * amount);
            let unit = if idx == 0 && kcal {
                "kcal".to_string()
            } else {
                m.unit.clone()
            };
            NutrientSummaryRow {
                index: idx,
                name: m.short_name.clone(),
                unit,
                amount,
                recommended: rec,
                pct_of_rec,
                decimals: 1,
            }
        })
        .collect();

    PlanAnalysis { rows, macro_pct }
}

pub fn analyze_plan_with_indices(
    items: &[DietItem],
    foods_by_code: &HashMap<String, usize>,
    foods: &[FoodRecord],
    meta: &[NutrientMeta],
    rec_group: Option<&RecGroup>,
    indices: &[usize],
    kcal: bool,
    days: u32,
    use_12_30_58: bool,
    target_energy_kcal: Option<f32>,
) -> PlanAnalysis {
    let totals = calculate_totals(items, foods_by_code, foods, kcal, days);
    build_plan_analysis(
        &totals,
        meta,
        rec_group,
        indices,
        kcal,
        use_12_30_58,
        target_energy_kcal,
    )
}

pub fn analyze_plan(
    items: &[DietItem],
    foods_by_code: &HashMap<String, usize>,
    foods: &[FoodRecord],
    meta: &[NutrientMeta],
    rec_group: Option<&RecGroup>,
    kcal: bool,
    days: u32,
    use_12_30_58: bool,
    target_energy_kcal: Option<f32>,
) -> PlanAnalysis {
    analyze_plan_with_indices(
        items,
        foods_by_code,
        foods,
        meta,
        rec_group,
        &DEFAULT_DISPLAY_INDICES,
        kcal,
        days,
        use_12_30_58,
        target_energy_kcal,
    )
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum GridRowKind {
    Empty,
    Heading,
    Food,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GridRow {
    pub kind: GridRowKind,
    pub code: String,
    pub name: String,
    pub grams: f32,
    pub meal: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RowDisplayValues {
    pub energy: Option<f32>,
    pub nutrients: Vec<Option<f32>>,
}

pub fn rows_to_diet_items(rows: &[GridRow]) -> Vec<DietItem> {
    let mut cur_meal = "BREAKFAST".to_string();
    let mut out = Vec::new();
    for r in rows {
        match r.kind {
            GridRowKind::Heading => {
                let h = r.name.trim();
                if !h.is_empty() {
                    cur_meal = h.to_string();
                }
            }
            GridRowKind::Food if !r.code.trim().is_empty() => {
                out.push(DietItem {
                    meal: cur_meal.clone(),
                    grams: r.grams,
                    code: r.code.clone(),
                    name: r.name.clone(),
                });
            }
            _ => {}
        }
    }
    out
}

pub fn parse_sprache_extras(path: &Path) -> Result<(Vec<String>, Vec<(u32, String)>), String> {
    let raw = fs::read(path).map_err(|e| format!("Failed reading sprache.dat: {e}"))?;
    let text = decode_cp1252(&raw);
    let lines: Vec<&str> = text.lines().collect();
    let delims: Vec<usize> = lines
        .iter()
        .enumerate()
        .filter_map(|(i, l)| if *l == "¥" { Some(i) } else { None })
        .collect();
    let headings = if delims.len() >= 3 {
        lines[delims[1] + 1..delims[2]]
            .iter()
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .collect()
    } else {
        vec![
            "BREAKFAST".into(),
            "1. BREAK".into(),
            "LUNCH".into(),
            "2. BREAK".into(),
            "DINNER".into(),
            "IN BETWEEN".into(),
        ]
    };
    let mut activities = Vec::new();
    if delims.len() >= 3 {
        for l in &lines[delims[2] + 1..] {
            let t = l.trim();
            if let Some(rest) = t.strip_prefix('[') {
                if let Some((num_s, label)) = rest.split_once(']') {
                    if let Ok(rate) = num_s.trim().parse::<u32>() {
                        activities.push((rate, label.trim().to_string()));
                    }
                }
            }
        }
    }
    Ok((headings, activities))
}

pub fn parse_diet_epl_grid(
    path: &Path,
    foods_by_code: &HashMap<String, usize>,
    foods: &[FoodRecord],
) -> Result<(Vec<GridRow>, Vec<String>), String> {
    let raw = fs::read(path).map_err(|e| format!("Failed reading {}: {e}", path.display()))?;
    let text = decode_cp1252(&raw);
    let all_lines: Vec<&str> = text.lines().collect();

    // Separate optional 2-line native footer metadata if present at EOF (lines starting with "a " / date tabs).
    let mut body_end = all_lines.len();
    let mut footer_lines = Vec::new();
    if all_lines.len() >= 2 && all_lines[all_lines.len() - 2].starts_with("a ") {
        body_end = all_lines.len() - 2;
        footer_lines.push(all_lines[body_end].to_string());
        footer_lines.push(all_lines[body_end + 1].to_string());
    }

    let mut rows = Vec::new();
    let mut cur_meal = "BREAKFAST".to_string();
    for line in &all_lines[..body_end] {
        let cols: Vec<&str> = line.split('\t').collect();
        if cols.len() >= 3 && cols[0].trim().is_empty() && !cols[2].trim().is_empty() {
            cur_meal = cols[2].trim().to_string();
            rows.push(GridRow {
                kind: GridRowKind::Heading,
                code: String::new(),
                name: cur_meal.clone(),
                grams: 0.0,
                meal: cur_meal.clone(),
            });
        } else if cols.len() >= 3
            && !cols[0].trim().is_empty()
            && cols[1].trim().len() == 7
            && !cols[2].trim().is_empty()
        {
            let grams = cols[0]
                .trim()
                .replace(',', ".")
                .parse::<f32>()
                .unwrap_or(0.0);
            let code = cols[1].trim().to_string();
            let name = foods_by_code
                .get(&code)
                .map(|&i| foods[i].name.clone())
                .unwrap_or_else(|| cols[2].trim().to_string());
            rows.push(GridRow {
                kind: GridRowKind::Food,
                code,
                name,
                grams,
                meal: cur_meal.clone(),
            });
        } else if line.trim().is_empty() || cols.iter().all(|c| c.trim().is_empty()) {
            rows.push(GridRow {
                kind: GridRowKind::Empty,
                code: String::new(),
                name: String::new(),
                grams: 0.0,
                meal: cur_meal.clone(),
            });
        }
    }
    while matches!(rows.last(), Some(r) if r.kind == GridRowKind::Empty) {
        rows.pop();
    }
    Ok((rows, footer_lines))
}

pub fn export_diet_epl_grid(rows: &[GridRow], footer_lines: &[String]) -> String {
    let mut last_non_empty = rows.len();
    while last_non_empty > 0 && rows[last_non_empty - 1].kind == GridRowKind::Empty {
        last_non_empty -= 1;
    }
    let mut out = String::new();
    for r in &rows[..last_non_empty] {
        match r.kind {
            GridRowKind::Empty => out.push_str("\t\t\r\n"),
            GridRowKind::Heading => out.push_str(&format!("\t\t{}\r\n", r.name.trim())),
            GridRowKind::Food => {
                out.push_str(&format!("{}\t{}\t{}\t\r\n", r.grams, r.code, r.name));
            }
        }
    }
    if footer_lines.len() >= 2 {
        out.push_str(&format!("{}\r\n{}\r\n", footer_lines[0], footer_lines[1]));
    } else {
        out.push_str("\t\t\r\n\t\t\r\n");
    }
    out
}

pub fn compute_row_values(
    rows: &[GridRow],
    display_indices: &[usize],
    foods_by_code: &HashMap<String, usize>,
    foods: &[FoodRecord],
    kcal: bool,
) -> Vec<RowDisplayValues> {
    rows.iter()
        .map(|r| {
            if r.kind != GridRowKind::Food {
                return RowDisplayValues {
                    energy: None,
                    nutrients: vec![None; display_indices.len()],
                };
            }
            let Some(&fidx) = foods_by_code.get(&r.code) else {
                return RowDisplayValues {
                    energy: None,
                    nutrients: vec![None; display_indices.len()],
                };
            };
            let f = &foods[fidx];
            let scale = r.grams / 100.0;
            let raw_e = f.nutrients[0];
            let energy = if raw_e >= 0.0 {
                Some(if kcal {
                    (raw_e / KCAL_FACTOR) * scale
                } else {
                    raw_e * scale
                })
            } else {
                None
            };
            let nutrients = display_indices
                .iter()
                .map(|&idx| {
                    let v = *f.nutrients.get(idx).unwrap_or(&-1.0);
                    if v < 0.0 {
                        None
                    } else if idx == 0 && kcal {
                        Some((v / KCAL_FACTOR) * scale)
                    } else {
                        Some(v * scale)
                    }
                })
                .collect();
            RowDisplayValues { energy, nutrients }
        })
        .collect()
}

pub fn analyze_meal(
    rows: &[GridRow],
    active_row: usize,
    foods_by_code: &HashMap<String, usize>,
    foods: &[FoodRecord],
    meta: &[NutrientMeta],
    rec_group: Option<&RecGroup>,
    indices: &[usize],
    kcal: bool,
    use_12_30_58: bool,
    target_energy_kcal: Option<f32>,
) -> PlanAnalysis {
    if rows.is_empty() {
        return analyze_plan_with_indices(
            &[],
            foods_by_code,
            foods,
            meta,
            rec_group,
            indices,
            kcal,
            1,
            use_12_30_58,
            target_energy_kcal,
        );
    }
    let idx = active_row.min(rows.len() - 1);
    let mut start = idx;
    while start > 0 && rows[start].kind != GridRowKind::Heading {
        start -= 1;
    }
    if rows[start].kind == GridRowKind::Heading {
        start += 1;
    }
    let mut end = if rows[idx].kind == GridRowKind::Heading {
        idx + 1
    } else {
        idx
    };
    while end < rows.len() && rows[end].kind != GridRowKind::Heading {
        end += 1;
    }
    let meal_items = if start < end {
        rows_to_diet_items(&rows[start..end])
    } else {
        Vec::new()
    };
    analyze_plan_with_indices(
        &meal_items,
        foods_by_code,
        foods,
        meta,
        rec_group,
        indices,
        kcal,
        1,
        use_12_30_58,
        target_energy_kcal,
    )
}

pub fn analyze_single_food(
    rows: &[GridRow],
    active_row: usize,
    foods_by_code: &HashMap<String, usize>,
    foods: &[FoodRecord],
    meta: &[NutrientMeta],
    rec_group: Option<&RecGroup>,
    indices: &[usize],
    kcal: bool,
    use_12_30_58: bool,
    target_energy_kcal: Option<f32>,
) -> PlanAnalysis {
    let item = rows
        .get(active_row)
        .filter(|r| r.kind == GridRowKind::Food && !r.code.is_empty())
        .map(|r| {
            vec![DietItem {
                meal: r.meal.clone(),
                grams: 100.0,
                code: r.code.clone(),
                name: r.name.clone(),
            }]
        })
        .unwrap_or_default();
    analyze_plan_with_indices(
        &item,
        foods_by_code,
        foods,
        meta,
        rec_group,
        indices,
        kcal,
        1,
        use_12_30_58,
        target_energy_kcal,
    )
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EnergyInput {
    pub sex: String, // "m" or "w"
    pub age: u32,
    pub height_cm: f32,
    pub weight_kg: f32,
    pub pal_index: usize,         // 0..4 => [1.2, 1.45, 1.65, 1.85, 2.2]
    pub activity_rates: Vec<f32>, // kJ/kg/h per optional activity
    pub activity_minutes: Vec<f32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EnergyOutput {
    pub bmr_kj: f32,
    pub activity_kj: f32,
    pub total_kj: f32,
    pub bmr_kcal: f32,
    pub activity_kcal: f32,
    pub total_kcal: f32,
    pub bmi: f32,
    pub bmi_opt_low: f32,
    pub bmi_opt_high: f32,
    pub ideal_weight_kg: f32,
}

// Mirrors FUN_0048a778 & FUN_005725c0 exactly.
pub fn compute_energy_requirement(inp: &EnergyInput) -> EnergyOutput {
    const PAL_PCT: [f32; 5] = [120.0, 145.0, 165.0, 185.0, 220.0];
    let w = inp.weight_kg.max(1.0) as f64;
    let h = inp.height_cm.max(1.0) as f64;
    let age_diff = 30.0 - inp.age as f64;
    let w075 = w.powf(0.75);
    let h_ratio = h / w.powf(1.0 / 3.0);

    let bmr_kj = if inp.sex.eq_ignore_ascii_case("m") {
        (w075 * 297.9) * (1.0 + (h_ratio - 43.4) * 0.01 + age_diff * 0.004)
    } else {
        (w075 * 275.3) * (1.0 + (h_ratio - 42.1) * 0.018 + age_diff * 0.004)
    } as f32;

    let pal_pct = PAL_PCT.get(inp.pal_index).copied().unwrap_or(145.0);
    let mut activity_kj = (pal_pct / 100.0) * bmr_kj - bmr_kj;
    for (rate, min) in inp.activity_rates.iter().zip(inp.activity_minutes.iter()) {
        if *min > 0.0 && *rate > 0.0 {
            activity_kj += (*min / 60.0) * (*rate) * inp.weight_kg;
        }
    }
    let total_kj = bmr_kj + activity_kj;

    let hm = h / 100.0;
    let bmi = (w / (hm * hm)) as f32;
    let (bmi_opt_mid, bmi_opt_low, bmi_opt_high) = if inp.age < 70 {
        let a = inp.age as f32;
        (0.1 * a + 19.5, 0.1 * a + 17.0, 0.1 * a + 22.0)
    } else {
        (26.5, 24.0, 29.0)
    };
    let ideal_weight_kg = bmi_opt_mid * (hm * hm) as f32;

    EnergyOutput {
        bmr_kj,
        activity_kj,
        total_kj,
        bmr_kcal: bmr_kj / KCAL_FACTOR,
        activity_kcal: activity_kj / KCAL_FACTOR,
        total_kcal: total_kj / KCAL_FACTOR,
        bmi,
        bmi_opt_low,
        bmi_opt_high,
        ideal_weight_kg,
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NutrientCriterion {
    pub nutrient_index: usize,
    pub op: String, // ">", "<", "=", "density"
    pub value: f32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FoodSearchHit {
    pub row_no: usize, // 1-based index in bls.dat
    pub code: String,
    pub name: String,
    pub energy_kcal: f32,
    pub protein_g: f32,
    pub fat_g: f32,
    pub carb_g: f32,
    pub default_portion_g: f32,
    pub portions: Vec<PortionOption>,
    pub sort_score: f32,
}

pub fn search_foods_advanced(
    foods: &[FoodRecord],
    query: &str,
    group_prefixes: &[String],
    criteria: &[NutrientCriterion],
    use_normal_portion: bool,
    limit: usize,
) -> Vec<FoodSearchHit> {
    let q = query.trim();
    let q_lower = q.to_lowercase();
    let q_num = q.parse::<usize>().ok().filter(|&n| n >= 1 && n <= foods.len());
    let caps: Vec<String> = group_prefixes
        .iter()
        .map(|s| s.trim().to_uppercase())
        .filter(|s| !s.is_empty())
        .collect();
    let cap = limit.clamp(1, 300);
    let mut hits = Vec::new();

    for (idx, f) in foods.iter().enumerate() {
        let row_no = idx + 1;
        if !caps.is_empty() {
            let code_up = f.code.to_uppercase();
            if !caps.iter().any(|p| code_up.starts_with(p)) {
                continue;
            }
        }
        if !q_lower.is_empty() {
            let num_match = q_num == Some(row_no);
            let name_match = f.name.to_lowercase().contains(&q_lower);
            let code_match = f.code.to_lowercase().starts_with(&q_lower)
                || f.code.to_lowercase().contains(&q_lower);
            if !(num_match || name_match || code_match) {
                continue;
            }
        }
        let basis_g = if use_normal_portion && f.default_portion_g > 0.0 {
            f.default_portion_g
        } else {
            100.0
        };
        let scale = basis_g / 100.0;
        let mut ok = true;
        let mut score = 0.0_f32;
        for c in criteria {
            let raw = *f.nutrients.get(c.nutrient_index).unwrap_or(&-1.0);
            if raw < 0.0 {
                ok = false;
                break;
            }
            let val = if c.nutrient_index == 0 {
                (raw / KCAL_FACTOR) * scale
            } else {
                raw * scale
            };
            match c.op.as_str() {
                ">" => {
                    if val <= c.value {
                        ok = false;
                    } else {
                        score += val;
                    }
                }
                "<" => {
                    if val >= c.value {
                        ok = false;
                    } else {
                        score += val;
                    }
                }
                "=" => {
                    let tol = (c.value.abs() * 0.1).max(0.05);
                    if (val - c.value).abs() > tol {
                        ok = false;
                    }
                }
                "density" => {
                    let e_kcal = (f.nutrients[0].max(0.0) / KCAL_FACTOR) * scale;
                    if e_kcal <= 0.0 {
                        ok = false;
                    } else {
                        let dens = val / e_kcal;
                        if dens < c.value {
                            ok = false;
                        }
                        score += dens * 100.0;
                    }
                }
                _ => {}
            }
            if !ok {
                break;
            }
        }
        if !ok {
            continue;
        }
        hits.push(FoodSearchHit {
            row_no,
            code: f.code.clone(),
            name: f.name.clone(),
            energy_kcal: (f.nutrients[0].max(0.0)) / KCAL_FACTOR,
            protein_g: f.nutrients[2].max(0.0),
            fat_g: f.nutrients[3].max(0.0),
            carb_g: f.nutrients[4].max(0.0),
            default_portion_g: f.default_portion_g,
            portions: f.portions.clone(),
            sort_score: score,
        });
    }
    if !criteria.is_empty() {
        hits.sort_by(|a, b| {
            b.sort_score
                .partial_cmp(&a.sort_score)
                .unwrap_or(std::cmp::Ordering::Equal)
        });
    }
    hits.truncate(cap);
    hits
}

pub fn parse_deckung(path: &Path) -> Result<Vec<(String, Vec<String>)>, String> {
    let raw = fs::read(path).map_err(|e| format!("Failed reading DECKUNG.DAT: {e}"))?;
    let text = decode_cp1252(&raw);
    let mut out: Vec<(String, Vec<String>)> = Vec::new();
    for line in text.lines() {
        let t = line.trim();
        if t.is_empty() {
            continue;
        }
        if let Some(title) = t.strip_prefix('\u{00FE}') {
            out.push((title.trim().to_lowercase(), Vec::new()));
        } else if let Some(last) = out.last_mut() {
            if t.len() == 7 {
                last.1.push(t.to_string());
            }
        }
    }
    Ok(out)
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FoodGroupDistRow {
    pub group_code: String,
    pub group_label: String,
    pub total_grams: f32,
    pub pct_values: Vec<f32>,
}

pub fn compute_food_group_distribution(
    items: &[DietItem],
    foods_by_code: &HashMap<String, usize>,
    foods: &[FoodRecord],
    groups: &[(String, String)],
    indices: &[usize],
    kcal: bool,
) -> Vec<FoodGroupDistRow> {
    let totals = calculate_totals(items, foods_by_code, foods, kcal, 1);
    let mut map: HashMap<String, (f32, Vec<f32>)> = HashMap::new();
    for it in items {
        let gcode: String = it.code.chars().take(1).collect::<String>().to_uppercase();
        if gcode.is_empty() {
            continue;
        }
        let entry = map
            .entry(gcode)
            .or_insert_with(|| (0.0, vec![0.0_f32; indices.len()]));
        entry.0 += it.grams;
        if let Some(&fidx) = foods_by_code.get(&it.code) {
            let f = &foods[fidx];
            let scale = it.grams / 100.0;
            for (pos, &ni) in indices.iter().enumerate() {
                let raw = *f.nutrients.get(ni).unwrap_or(&-1.0);
                if raw >= 0.0 {
                    let v = if ni == 0 && kcal {
                        (raw / KCAL_FACTOR) * scale
                    } else {
                        raw * scale
                    };
                    entry.1[pos] += v;
                }
            }
        }
    }
    let label_for = |c: &str| -> String {
        groups
            .iter()
            .find(|(k, _)| k.starts_with(c))
            .map(|(_, l)| format!("({c}) {l}"))
            .unwrap_or_else(|| format!("Group {c}"))
    };
    let mut rows: Vec<FoodGroupDistRow> = map
        .into_iter()
        .map(|(code, (grams, vals))| {
            let pct_values = vals
                .into_iter()
                .zip(indices.iter())
                .map(|(v, &ni)| {
                    let t = totals[ni];
                    if t > 0.0 {
                        v / t * 100.0
                    } else {
                        0.0
                    }
                })
                .collect();
            FoodGroupDistRow {
                group_label: label_for(&code),
                group_code: code,
                total_grams: grams,
                pct_values,
            }
        })
        .collect();
    rows.sort_by(|a, b| a.group_code.cmp(&b.group_code));
    rows
}

pub fn save_rcd(path: &Path, groups: &[RecGroup]) -> Result<(), String> {
    let mut buf = Vec::with_capacity(groups.len() * RCD_RECORD_SIZE);
    for g in groups {
        let mut rec = [0_u8; RCD_RECORD_SIZE];
        let encoded = encode_cp1252(&g.label);
        let n = encoded.len().min(60);
        rec[0] = n as u8;
        rec[1..1 + n].copy_from_slice(&encoded[..n]);
        for k in 0..NUM_NUTRIENTS {
            let v = *g.nutrients.get(k).unwrap_or(&-1.0);
            rec[0x03D + k * 4..0x041 + k * 4].copy_from_slice(&v.to_le_bytes());
        }
        buf.extend_from_slice(&rec);
    }
    fs::write(path, buf).map_err(|e| format!("Failed saving {}: {e}", path.display()))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn orig_dir() -> &'static Path {
        Path::new(r"D:\KULIAH-2\SAYANGG\NUTRISURVEY-RE\00-original")
    }

    #[test]
    fn golden_diet_epl_matches_nutrisurvey_2007() {
        let dir = orig_dir();
        if !dir.exists() {
            return;
        }
        let (meta, units) = parse_sprache(&dir.join("sprache.dat")).unwrap();
        assert_eq!(meta.len(), NUM_NUTRIENTS);
        assert_eq!(units.get(&105).map(String::as_str), Some("Slice thin"));

        let foods = parse_bls(&dir.join("bls.dat"), &units).unwrap();
        assert_eq!(foods.len(), 1065);
        let by_code: HashMap<String, usize> = foods.iter().enumerate().map(|(i, f)| (f.code.clone(), i)).collect();

        for (name, count) in [("rda.rcd", 18), ("dge.rcd", 22), ("dge2000.rcd", 22), ("fao-who.rcd", 17)] {
            assert_eq!(parse_rcd(&dir.join(name)).unwrap().len(), count);
        }

        let items = parse_diet_epl(&dir.join("diet.epl"), &by_code, &foods).unwrap();
        assert_eq!(items.len(), 30);

        let dge = parse_rcd(&dir.join("dge2000.rcd")).unwrap();
        let analysis = analyze_plan(&items, &by_code, &foods, &meta, Some(&dge[0]), true, 1, false, None);

        // Verified against live nutrisurvey.exe TMain ListBox
        let expected: [(usize, &str); 24] = [
            (0, "1257.5"), (1, "2200.7"), (2, "66.2"), (3, "38.4"), (4, "157.8"), (5, "32.3"),
            (8, "0.0"), (126, "10.4"), (131, "298.2"), (9, "2423.1"), (11, "10.9"), (13, "13.0"),
            (16, "0.9"), (17, "1.2"), (21, "1.9"), (24, "278.3"), (27, "149.1"), (28, "785.5"),
            (29, "2997.6"), (30, "1034.1"), (31, "288.1"), (32, "1214.7"), (35, "12.0"), (36, "7.7"),
        ];
        for (idx, exp) in expected {
            let row = analysis.rows.iter().find(|r| r.index == idx).unwrap();
            let formatted = format!("{:.1}", row.amount);
            assert_eq!(formatted, exp, "idx={idx}: got {formatted}, exp {exp}");
        }
        // Verify kJ mode and 2-day averaging
        let analysis_kj = analyze_plan(&items, &by_code, &foods, &meta, Some(&dge[0]), false, 2, false, None);
        let e_kj = analysis_kj.rows.iter().find(|r| r.index == 0).unwrap().amount;
        assert!((e_kj * 2.0 / KCAL_FACTOR - 1257.5).abs() < 0.2);

        // Verify recommendation lookup (dge2000[0] Women 19-24 years: 1900 kcal, 48g protein, 1000mg Ca)
        let row_e = analysis.rows.iter().find(|r| r.index == 0).unwrap();
        assert!((row_e.recommended.unwrap() - 1900.0).abs() < 0.2);
        assert!((row_e.pct_of_rec.unwrap() - (1257.5 / 1900.0 * 100.0)).abs() < 0.1);

        assert_eq!(analysis.macro_pct.protein.round() as i32, 22);
        assert_eq!(analysis.macro_pct.fat.round() as i32, 27);
        assert_eq!(analysis.macro_pct.carb.round() as i32, 51);
        assert_eq!(analysis.macro_pct.alcohol.round() as i32, 0);
    }

    #[test]
    fn epl_roundtrip_preserves_last_item_and_cp1252() {
        let dir = orig_dir();
        if !dir.exists() {
            return;
        }
        let (_meta, units) = parse_sprache(&dir.join("sprache.dat")).unwrap();
        let foods = parse_bls(&dir.join("bls.dat"), &units).unwrap();
        let by_code: HashMap<String, usize> = foods.iter().enumerate().map(|(i, f)| (f.code.clone(), i)).collect();
        let items = parse_diet_epl(&dir.join("diet.epl"), &by_code, &foods).unwrap();
        let exported = export_diet_epl(&items);
        let bytes = encode_cp1252(&exported);
        let tmp = std::env::temp_dir().join("nutrisurvey_roundtrip_test.epl");
        fs::write(&tmp, &bytes).unwrap();
        let reloaded = parse_diet_epl(&tmp, &by_code, &foods).unwrap();
        let _ = fs::remove_file(&tmp);
        assert_eq!(reloaded.len(), items.len());
        assert_eq!(reloaded.last().unwrap().code, "H810000");
        assert!(exported.ends_with("\t\t\r\n\t\t\r\n"));
    }

    #[test]
    fn macro_12_30_58_caps_protein_at_80g() {
        let mut rec = vec![-1.0; NUM_NUTRIENTS];
        adjust_recommendations_12_30_58(14000.0, &mut rec);
        assert_eq!(rec[2], 80.0);
        // Mirrors FUN_0048d6ec exact arithmetic (including NutriSurvey's /100 quirk on overflow).
        let expected_carb = (98.82353_f32 - 80.0) / 100.0 + (14000.0 * 58.0) / 1700.0;
        assert!((rec[4] - expected_carb).abs() < 0.01);
    }

    #[test]
    fn grid_epl_meal_food_analysis_and_row_values() {
        let dir = orig_dir();
        if !dir.exists() {
            return;
        }
        let (meta, units) = parse_sprache(&dir.join("sprache.dat")).unwrap();
        let (headings, activities) = parse_sprache_extras(&dir.join("sprache.dat")).unwrap();
        assert_eq!(headings[0], "BREAKFAST");
        assert!(!activities.is_empty());

        let foods = parse_bls(&dir.join("bls.dat"), &units).unwrap();
        let by_code: HashMap<String, usize> = foods.iter().enumerate().map(|(i, f)| (f.code.clone(), i)).collect();
        let (rows, footer) = parse_diet_epl_grid(&dir.join("diet.epl"), &by_code, &foods).unwrap();
        assert!(rows.iter().any(|r| r.kind == GridRowKind::Heading && r.name == "BREAKFAST"));
        let food_rows: Vec<_> = rows.iter().filter(|r| r.kind == GridRowKind::Food).collect();
        assert_eq!(food_rows.len(), 30);

        // Compute row values & verify first food row matches per-gram scale
        let row_vals = compute_row_values(&rows, &DEFAULT_DISPLAY_INDICES, &by_code, &foods, true);
        let first_food_idx = rows.iter().position(|r| r.kind == GridRowKind::Food).unwrap();
        let fr = &rows[first_food_idx];
        let f = &foods[by_code[&fr.code]];
        let expected_e = (f.nutrients[0] / KCAL_FACTOR) * (fr.grams / 100.0);
        assert!((row_vals[first_food_idx].energy.unwrap() - expected_e).abs() < 0.05);

        // FA: per 100 g of active row food
        let fa = analyze_single_food(&rows, first_food_idx, &by_code, &foods, &meta, None, &DEFAULT_DISPLAY_INDICES, true, false, None);
        assert!((fa.rows[0].amount - (f.nutrients[0] / KCAL_FACTOR)).abs() < 0.05);

        // MA: meal block containing first food (only items before next Heading)
        let ma = analyze_meal(&rows, first_food_idx, &by_code, &foods, &meta, None, &DEFAULT_DISPLAY_INDICES, true, false, None);
        assert!(ma.rows[0].amount > 0.0 && ma.rows[0].amount < 1257.5);

        // Grid roundtrip preserves food items and footer
        let exported = export_diet_epl_grid(&rows, &footer);
        let tmp = std::env::temp_dir().join("nutrisurvey_grid_rt.epl");
        fs::write(&tmp, encode_cp1252(&exported)).unwrap();
        let (reloaded, _) = parse_diet_epl_grid(&tmp, &by_code, &foods).unwrap();
        let _ = fs::remove_file(&tmp);
        assert_eq!(rows_to_diet_items(&reloaded).len(), 30);

        // Energy formula sanity check & DECKUNG.DAT parse
        let eo = compute_energy_requirement(&EnergyInput {
            sex: "w".into(),
            age: 22,
            height_cm: 165.0,
            weight_kg: 58.0,
            pal_index: 1,
            activity_rates: vec![],
            activity_minutes: vec![],
        });
        assert!(eo.bmr_kcal > 1100.0 && eo.bmr_kcal < 1700.0);
        assert!((eo.total_kcal / eo.bmr_kcal - 1.45).abs() < 0.01);

        let deck = parse_deckung(&dir.join("DECKUNG.DAT")).unwrap();
        assert!(!deck.is_empty());
        let hits = search_foods_advanced(&foods, "1", &[], &[], false, 10);
        assert_eq!(hits[0].row_no, 1);
    }
}
