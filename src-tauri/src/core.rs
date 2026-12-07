use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};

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
    #[serde(default)]
    pub unit_code: Option<u8>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FoodRecord {
    pub code: String,
    pub name: String,
    #[serde(default)]
    pub synonyms: String,
    pub nutrients: Vec<f32>,
    pub default_portion_g: f32,
    pub portions: Vec<PortionOption>,
    #[serde(default)]
    pub kitchen_waste: f32,
    #[serde(default)]
    pub has_picture: bool,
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
    #[serde(default)]
    pub unavailable: bool,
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
    for rec in data.as_chunks::<BLS_RECORD_SIZE>().0 {
        let code = short_str(&rec[0..8], 7);
        let name = short_str(&rec[8..109], 100);
        let synonyms = short_str(&rec[109..210], 100);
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
                portions.push(PortionOption { label, grams: g, unit_code: Some(ucode) });
            }
        }
        let raw_waste = read_f32_le(rec, 0x47E);
        let kitchen_waste = if raw_waste.is_finite() && raw_waste > 0.0 { raw_waste } else { 0.0 };
        let has_picture = rec[0x483] != 0;
        foods.push(FoodRecord {
            code,
            name,
            synonyms,
            nutrients,
            default_portion_g,
            portions,
            kitchen_waste,
            has_picture,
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
    for rec in data.as_chunks::<RCD_RECORD_SIZE>().0 {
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
    let mut main_groups = Vec::new();
    let mut sub_groups = Vec::new();
    for line in text.lines() {
        let t = line.trim();
        if t.starts_with('(') && t.len() >= 4 && t.as_bytes()[2] == b')' {
            main_groups.push((t[1..2].to_string(), t[3..].trim().to_string()));
        } else if t.len() >= 3 && !t.starts_with('(') {
            if let Some((code, label)) = t.split_once(' ') {
                if code.len() == 2 {
                    sub_groups.push((code.to_string(), label.trim().to_string()));
                }
            }
        }
    }
    Ok(if !main_groups.is_empty() { main_groups } else { sub_groups })
}

#[derive(Debug, Clone)]
pub struct FoodGroupTree {
    pub code: String,
    pub label: String,
    pub subgroups: Vec<(String, String)>,
}

pub fn parse_gruppen_tree(path: &Path) -> Result<Vec<FoodGroupTree>, String> {
    let raw = fs::read(path).map_err(|e| format!("Failed reading gruppen.dat: {e}"))?;
    let text = decode_cp1252(&raw);
    let mut out: Vec<FoodGroupTree> = Vec::new();
    for line in text.lines() {
        let t = line.trim();
        if t.is_empty() {
            continue;
        }
        if t.starts_with('(') && t.len() >= 4 && t.as_bytes()[2] == b')' {
            out.push(FoodGroupTree {
                code: t[1..2].to_string(),
                label: t.to_string(),
                subgroups: Vec::new(),
            });
        } else if let Some(grp) = out.last_mut() {
            let b = t.as_bytes();
            if b.len() >= 2
                && b[0].is_ascii_alphabetic()
                && b[1].is_ascii_digit()
                && grp.subgroups.len() < 10
            {
                grp.subgroups.push((t[..2].to_string(), t.to_string()));
            }
        }
    }
    Ok(out)
}

pub fn parse_sprache_main_groups(path: &Path) -> Result<Vec<(String, String)>, String> {
    let raw = fs::read(path).map_err(|e| format!("Failed reading sprache.dat: {e}"))?;
    let text = decode_cp1252(&raw);
    let mut out = Vec::new();
    for line in text.lines() {
        let t = line.trim();
        // Entries 0175..0198 hold verbatim "(B) Bread and rolls" .. "(_) Recipes"
        if t.len() > 8 && t[..4].bytes().all(|b| b.is_ascii_digit()) {
            let rest = t[4..].trim_start();
            if rest.starts_with('(') && rest.len() >= 4 && rest.as_bytes()[2] == b')' {
                if let Ok(id) = t[..4].parse::<u32>() {
                    if (175..=198).contains(&id) {
                        out.push((rest[1..2].to_string(), rest[3..].trim().to_string()));
                    }
                }
            }
        }
    }
    Ok(out)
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
    let mut has_neg = vec![false; NUM_NUTRIENTS];
    for item in items {
        if let Some(&idx) = foods_by_code.get(&item.code) {
            let food = &foods[idx];
            for (k, &val) in food.nutrients.iter().enumerate() {
                if val >= 0.0 {
                    // Match Native x87 FPU sequence (FLD val -> FDIV 100 -> FMUL grams -> FADD totals[k] -> FSTP f32)
                    // without truncating the per-item product to f32 before adding to the accumulator.
                    totals[k] = (totals[k] as f64 + (val as f64 / 100.0) * (item.grams as f64)) as f32;
                } else {
                    has_neg[k] = true;
                }
            }
        }
    }
    let d = days.max(1) as f64;
    if days > 1 {
        for v in &mut totals {
            *v = ((*v as f64) / d) as f32;
        }
    }
    if kcal {
        totals[0] = ((totals[0] as f64) / (KCAL_FACTOR as f64)) as f32;
    }
    for k in 0..NUM_NUTRIENTS {
        if totals[k] == 0.0 && has_neg[k] {
            totals[k] = -1.16955e-7;
        }
    }
    totals
}

pub fn macro_energy_pct(totals: &[f32]) -> MacroPct {
    let e_prot = totals[2].max(0.0) * ATWATER_PROTEIN;
    let e_fat = totals[3].max(0.0) * ATWATER_FAT;
    let e_carb = totals[4].max(0.0) * ATWATER_CARB;
    let e_alc = totals[8].max(0.0) * ATWATER_ALCOHOL;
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

/// Filters `indices` to non-empty named nutrient slots with `0` (Energy) locked first.
pub fn sanitize_display_indices(indices: &[usize], meta: &[NutrientMeta]) -> Vec<usize> {
    let mut out = vec![0];
    for &idx in indices {
        if idx != 0
            && meta
                .get(idx)
                .map(|m| !m.name.trim().is_empty())
                .unwrap_or(false)
            && !out.contains(&idx)
        {
            out.push(idx);
        }
    }
    out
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
        .filter_map(|&idx| {
            meta.get(idx)
                .filter(|m| !m.name.trim().is_empty())
                .map(|m| (idx, m))
        })
        .map(|(idx, m)| {
            let amount = totals[idx];
            let unavailable = amount < 0.0;
            let rec = if rec_vals[idx] >= 0.0 {
                Some(rec_vals[idx])
            } else {
                None
            };
            let pct_of_rec = if unavailable {
                None
            } else {
                rec.filter(|&r| r > 0.0).map(|r| (100.0 / r) * amount)
            };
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
                unavailable,
            }
        })
        .collect();

    PlanAnalysis { rows, macro_pct }
}

#[allow(clippy::too_many_arguments)]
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

#[allow(clippy::too_many_arguments)]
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
    #[serde(alias = "autosum")]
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
    #[serde(default)]
    pub portion: String,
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

fn parse_activity_line(l: &str) -> Option<(u32, String)> {
    let rest = l.trim().strip_prefix('[')?;
    let (num_s, label) = rest.split_once(']')?;
    Some((num_s.trim().parse::<u32>().ok()?, label.trim().to_string()))
}

#[allow(clippy::type_complexity)]
pub fn parse_sprache_extras(
    path: &Path,
) -> Result<(Vec<String>, Vec<(u32, String)>, Vec<(u32, String)>), String> {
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
    let collect_acts = |slice: &[&str]| -> Vec<(u32, String)> {
        slice.iter().filter_map(|l| parse_activity_line(l)).collect()
    };
    let (occupations, sports) = if delims.len() >= 5 {
        (
            collect_acts(&lines[delims[2] + 1..delims[3]]),
            collect_acts(&lines[delims[3] + 1..delims[4]]),
        )
    } else if delims.len() == 4 {
        (
            collect_acts(&lines[delims[2] + 1..delims[3]]),
            collect_acts(&lines[delims[3] + 1..]),
        )
    } else if delims.len() == 3 {
        (collect_acts(&lines[delims[2] + 1..]), Vec::new())
    } else {
        (Vec::new(), Vec::new())
    };
    Ok((headings, occupations, sports))
}

pub fn parse_diet_epl_grid(
    path: &Path,
    foods_by_code: &HashMap<String, usize>,
    foods: &[FoodRecord],
) -> Result<(Vec<GridRow>, Vec<String>), String> {
    parse_diet_epl_grid_opts(path, foods_by_code, foods, false)
}

pub fn parse_diet_epl_grid_opts(
    path: &Path,
    foods_by_code: &HashMap<String, usize>,
    foods: &[FoodRecord],
    preserve_raw_names: bool,
) -> Result<(Vec<GridRow>, Vec<String>), String> {
    let raw = fs::read(path).map_err(|e| format!("Failed reading {}: {e}", path.display()))?;
    let text = decode_cp1252(&raw);
    let all_lines: Vec<&str> = text.lines().collect();

    // Separate native 3-line footer metadata (a ... profile, date line, optional comment)
    let mut body_end = all_lines.len();
    let mut footer_lines = Vec::new();
    let search_from = all_lines.len().saturating_sub(4);
    if let Some(rel) = all_lines[search_from..].iter().position(|l| {
        l.strip_prefix('a')
            .and_then(|r| r.get(0..2))
            .is_some_and(|s| s.bytes().all(|b| b == b' ' || b.is_ascii_digit()))
    }) {
        body_end = search_from + rel;
        footer_lines.extend(all_lines[body_end..].iter().map(|s| (*s).to_string()));
        while footer_lines.len() < 3 {
            footer_lines.push(String::new());
        }
    } else if all_lines.len() >= 3
        && all_lines[all_lines.len() - 3].trim().is_empty()
        && all_lines[all_lines.len() - 2].trim().is_empty()
        && !all_lines[all_lines.len() - 1].contains('\t')
    {
        body_end = all_lines.len() - 3;
        footer_lines.extend(all_lines[body_end..].iter().map(|s| (*s).to_string()));
    }

    let mut rows = Vec::new();
    let mut cur_meal = "BREAKFAST".to_string();
    for line in &all_lines[..body_end] {
        // Native strips leading '0' from legacy "0\t       \tHeading" rows so cols[0] is empty
        let normalized = if line.starts_with("0\t       \t") { &line[1..] } else { line };
        let cols: Vec<&str> = normalized.split('\t').collect();
        if cols.len() >= 3 && cols[0].trim().is_empty() && !cols[2].trim().is_empty() {
            cur_meal = cols[2].trim().to_string();
            rows.push(GridRow {
                kind: GridRowKind::Heading,
                code: String::new(),
                name: cur_meal.clone(),
                grams: 0.0,
                portion: String::new(),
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
            let name = if preserve_raw_names {
                cols[2].trim().to_string()
            } else {
                foods_by_code
                    .get(&code)
                    .map(|&i| foods[i].name.clone())
                    .unwrap_or_else(|| cols[2].trim().to_string())
            };
            let portion = cols.get(3).map(|s| s.trim().to_string()).unwrap_or_default();
            rows.push(GridRow {
                kind: GridRowKind::Food,
                code,
                name,
                grams,
                portion,
                meal: cur_meal.clone(),
            });
        } else if line.trim().is_empty() || cols.iter().all(|c| c.trim().is_empty()) {
            rows.push(GridRow {
                kind: GridRowKind::Empty,
                code: String::new(),
                name: String::new(),
                grams: 0.0,
                portion: String::new(),
                meal: cur_meal.clone(),
            });
        }
    }
    while matches!(rows.last(), Some(r) if r.kind == GridRowKind::Empty) {
        rows.pop();
    }
    Ok((rows, footer_lines))
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FfqPrintLine {
    pub kind: String, // "heading" | "food" | "empty"
    pub text: String,
    pub portion_g: f32,
}

pub fn parse_foodfreq_print_lines(
    path: &Path,
    foods_by_code: &HashMap<String, usize>,
    foods: &[FoodRecord],
) -> Result<Vec<FfqPrintLine>, String> {
    let raw = fs::read(path).map_err(|e| format!("Failed reading {}: {e}", path.display()))?;
    let text = decode_cp1252(&raw);
    let all_lines: Vec<&str> = text.lines().collect();
    let mut out = Vec::new();
    // Native TMain__Ausdrucken1Click @ 0x5640bc-0x56410c:
    // Readln(F, s) at bottom of repeat..until -> stops as soon as next Readln hits EOF or starts with 'a'.
    for i in 0..all_lines.len().saturating_sub(1) {
        let line = all_lines[i];
        let cols: Vec<&str> = line.split('\t').collect();
        let col0 = cols.first().copied().unwrap_or("");
        let col1 = cols.get(1).copied().unwrap_or("");
        let col2 = cols.get(2).copied().unwrap_or("");
        let col3 = cols.get(3).copied().unwrap_or("");
        if col2.is_empty() {
            out.push(FfqPrintLine { kind: "empty".into(), text: String::new(), portion_g: 0.0 });
        } else if col0 == "0" && !col1.trim().is_empty() {
            let portion_g = foods_by_code
                .get(col1.trim())
                .map(|&idx| foods[idx].default_portion_g)
                .unwrap_or(0.0);
            let label = if !col3.is_empty() { col3 } else { col2 };
            out.push(FfqPrintLine {
                kind: "food".into(),
                text: label.to_string(),
                portion_g,
            });
        } else {
            out.push(FfqPrintLine {
                kind: "heading".into(),
                text: col2.to_string(),
                portion_g: 0.0,
            });
        }
        let next = all_lines[i + 1];
        if next.starts_with('a') {
            break;
        }
    }
    Ok(out)
}

fn format_epl_grams(g: f32) -> String {
    if (g - g.round()).abs() < 1e-4 {
        format!("{}", g.round() as i64)
    } else {
        let s = format!("{g:.3}");
        s.trim_end_matches('0').trim_end_matches('.').to_string()
    }
}

pub fn parse_epl_days(footer_lines: &[String]) -> u32 {
    footer_lines
        .first()
        .and_then(|f| f.strip_prefix('a'))
        .and_then(|r| r.get(0..2))
        .and_then(|s| s.trim().parse::<u32>().ok())
        .filter(|&d| d >= 1)
        .unwrap_or(1)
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
                out.push_str(&format!(
                    "{}\t{}\t{}\t{}\r\n",
                    format_epl_grams(r.grams),
                    r.code,
                    r.name,
                    r.portion
                ));
            }
        }
    }
    if !footer_lines.is_empty() {
        let f0 = footer_lines.first().map(String::as_str).unwrap_or("");
        let f1 = footer_lines.get(1).map(String::as_str).unwrap_or("");
        let f2 = footer_lines.get(2).map(String::as_str).unwrap_or("");
        out.push_str(&format!("{f0}\r\n{f1}\r\n{f2}\r\n"));
    } else {
        out.push_str("\t\t\r\n\t\t\r\n\r\n");
    }
    out
}

pub fn export_foodfreq_grid(rows: &[GridRow]) -> String {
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
                if r.portion.is_empty() {
                    out.push_str(&format!(
                        "{}\t{}\t{}\r\n",
                        format_epl_grams(r.grams),
                        r.code,
                        r.name
                    ));
                } else {
                    out.push_str(&format!(
                        "{}\t{}\t{}\t{}\r\n",
                        format_epl_grams(r.grams),
                        r.code,
                        r.name,
                        r.portion
                    ));
                }
            }
        }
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
            let raw_e = f.nutrients[0];
            let energy = if raw_e >= 0.0 {
                Some(if kcal {
                    ((raw_e as f64 / 100.0) * (r.grams as f64) / (KCAL_FACTOR as f64)) as f32
                } else {
                    ((raw_e as f64 / 100.0) * (r.grams as f64)) as f32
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
                        Some(((v as f64 / 100.0) * (r.grams as f64) / (KCAL_FACTOR as f64)) as f32)
                    } else {
                        Some(((v as f64 / 100.0) * (r.grams as f64)) as f32)
                    }
                })
                .collect();
            RowDisplayValues { energy, nutrients }
        })
        .collect()
}

#[allow(clippy::too_many_arguments)]
pub fn analyze_meal(
    rows: &[GridRow],
    active_row: usize,
    foods_by_code: &HashMap<String, usize>,
    foods: &[FoodRecord],
    meta: &[NutrientMeta],
    rec_group: Option<&RecGroup>,
    indices: &[usize],
    kcal: bool,
    _days: u32,
    use_12_30_58: bool,
    target_energy_kcal: Option<f32>,
) -> PlanAnalysis {
    let is_food = |r: &GridRow| r.kind == GridRowKind::Food && !r.code.is_empty();
    let meal_items = if rows.is_empty() {
        Vec::new()
    } else {
        let idx = active_row.min(rows.len() - 1);
        if is_food(&rows[idx]) {
            let mut start = idx;
            while start > 0 && is_food(&rows[start - 1]) {
                start -= 1;
            }
            let mut end = idx + 1;
            while end < rows.len() && is_food(&rows[end]) {
                end += 1;
            }
            rows_to_diet_items(&rows[start..end])
        } else if rows[idx].kind == GridRowKind::Empty && idx + 1 < rows.len() && is_food(&rows[idx + 1]) {
            // Native TMain__Zwischenanalyse: Empty row immediately before a meal's food block analyzes that meal.
            let start = idx + 1;
            let mut end = idx + 2;
            while end < rows.len() && is_food(&rows[end]) {
                end += 1;
            }
            rows_to_diet_items(&rows[start..end])
        } else {
            Vec::new()
        }
    };
    // Native TMain__Zwischenanalyse sums the selected meal block without dividing by days.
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

#[allow(clippy::too_many_arguments)]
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
    // Native FormActivate (FA/EA, 0x55a8c0) displays raw bls.dat nutrient values per 100 g.
    let active_food = rows
        .get(active_row)
        .filter(|r| r.kind == GridRowKind::Food && !r.code.is_empty());
    let item = active_food
        .map(|r| {
            vec![DietItem {
                meal: r.meal.clone(),
                grams: 100.0,
                code: r.code.clone(),
                name: r.name.clone(),
            }]
        })
        .unwrap_or_default();
    let mut res = analyze_plan_with_indices(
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
    );
    if let Some(food) = active_food
        .and_then(|r| foods_by_code.get(&r.code))
        .and_then(|&food_idx| foods.get(food_idx))
    {
        for row in &mut res.rows {
            if food.nutrients.get(row.index).copied().unwrap_or(0.0) < 0.0 {
                row.unavailable = true;
            }
        }
    }
    res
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
    pub recommended_kj: f32,
    pub recommended_kcal: f32,
    pub bmi: f32,
    pub bmi_opt_low: f32,
    pub bmi_opt_high: f32,
    pub ideal_weight_kg: f32,
}

fn energy_for_weight(inp: &EnergyInput, w_kg: f64) -> (f32, f32, f32) {
    const PAL_PCT: [f32; 5] = [120.0, 145.0, 165.0, 185.0, 220.0];
    let w = w_kg.max(1.0);
    let h = (inp.height_cm as f64).max(1.0);
    let age_diff = 30.0 - inp.age as f64;
    let w075 = w.powf(0.75);
    let h_ratio = h / w.powf(1.0 / 3.0);

    let bmr_kj = if inp.sex.eq_ignore_ascii_case("m") {
        (w075 * 297.9) * (1.0 + (h_ratio - 43.4) * 0.01 + age_diff * 0.004)
    } else {
        (w075 * 275.3) * (1.0 + (h_ratio - 42.1) * 0.018 + age_diff * 0.004)
    } as f32;

    let pal_pct = PAL_PCT.get(inp.pal_index).copied().unwrap_or(100.0);
    let mut activity_kj = (pal_pct / 100.0) * bmr_kj - bmr_kj;
    for (rate, min) in inp.activity_rates.iter().zip(inp.activity_minutes.iter()) {
        if *min > 0.0 && *rate > 0.0 {
            activity_kj += (*min / 60.0) * (*rate) * (w as f32);
        }
    }
    (bmr_kj, activity_kj, bmr_kj + activity_kj)
}

// Mirrors FUN_0048a778 & FUN_005725c0 exactly.
pub fn compute_energy_requirement(inp: &EnergyInput) -> EnergyOutput {
    let w = inp.weight_kg.max(1.0) as f64;
    let hm = (inp.height_cm.max(1.0) as f64) / 100.0;
    let (bmr_kj, activity_kj, total_kj) = energy_for_weight(inp, w);

    let bmi = (w / (hm * hm)) as f32;
    let (bmi_opt_mid, bmi_opt_low, bmi_opt_high) = if inp.age < 70 {
        let a = inp.age as f32;
        (0.1 * a + 19.5, 0.1 * a + 17.0, 0.1 * a + 22.0)
    } else {
        (26.5, 24.0, 29.0)
    };
    let ideal_weight_kg = bmi_opt_mid * (hm * hm) as f32;
    let (_, _, recommended_kj) = energy_for_weight(inp, ideal_weight_kg as f64);

    EnergyOutput {
        bmr_kj,
        activity_kj,
        total_kj,
        bmr_kcal: bmr_kj / KCAL_FACTOR,
        activity_kcal: activity_kj / KCAL_FACTOR,
        total_kcal: total_kj / KCAL_FACTOR,
        recommended_kj,
        recommended_kcal: recommended_kj / KCAL_FACTOR,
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
    pub synonyms: String,
    pub energy_kcal: f32,
    pub protein_g: f32,
    pub fat_g: f32,
    pub carb_g: f32,
    pub extra_values: Vec<Option<f32>>,
    pub default_portion_g: f32,
    pub portions: Vec<PortionOption>,
    pub kitchen_waste: f32,
    pub has_picture: bool,
    pub sort_score: f32,
}

#[allow(clippy::too_many_arguments)]
pub fn search_foods_advanced(
    foods: &[FoodRecord],
    query: &str,
    group_prefixes: &[String],
    criteria: &[NutrientCriterion],
    use_normal_portion: bool,
    kcal: bool,
    tolerance_pct: f32,
    sort_by_group: bool,
    display_indices: &[usize],
    sort_mode: &str,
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
    let cap = limit.clamp(1, 2000);
    let tol_frac = (tolerance_pct.clamp(0.0, 100.0) / 100.0).max(0.01);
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
            let val = if c.nutrient_index == 0 && kcal {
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
                    let tol = (c.value.abs() * tol_frac).max(0.05);
                    if (val - c.value).abs() > tol {
                        ok = false;
                    } else {
                        score += c.value.abs() - (val - c.value).abs();
                    }
                }
                "density" => {
                    let v100 = if c.nutrient_index == 0 && kcal {
                        raw / KCAL_FACTOR
                    } else {
                        raw
                    };
                    if v100 <= 0.0 || c.value <= 0.0 {
                        ok = false;
                    } else {
                        let g_needed = (c.value * 100.0) / v100;
                        if g_needed <= 0.0 || g_needed >= 10000.0 {
                            ok = false;
                        } else {
                            score += 10000.0 - g_needed;
                        }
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
        let extra_values = display_indices
            .iter()
            .map(|&ni| {
                let raw = *f.nutrients.get(ni).unwrap_or(&-1.0);
                if raw < 0.0 {
                    None
                } else if ni == 0 && kcal {
                    Some((raw / KCAL_FACTOR) * scale)
                } else {
                    Some(raw * scale)
                }
            })
            .collect();
        hits.push(FoodSearchHit {
            row_no,
            code: f.code.clone(),
            name: f.name.clone(),
            synonyms: f.synonyms.clone(),
            energy_kcal: (f.nutrients[0].max(0.0)) / KCAL_FACTOR * scale,
            protein_g: f.nutrients[2].max(0.0) * scale,
            fat_g: f.nutrients[3].max(0.0) * scale,
            carb_g: f.nutrients[4].max(0.0) * scale,
            extra_values,
            default_portion_g: f.default_portion_g,
            portions: f.portions.clone(),
            kitchen_waste: f.kitchen_waste,
            has_picture: f.has_picture,
            sort_score: score,
        });
    }
    if sort_by_group {
        hits.sort_by(|a, b| {
            a.code[..1.min(a.code.len())]
                .cmp(&b.code[..1.min(b.code.len())])
                .then_with(|| b.sort_score.partial_cmp(&a.sort_score).unwrap_or(std::cmp::Ordering::Equal))
        });
    } else if sort_mode == "name" {
        hits.sort_by_key(|a| a.name.to_lowercase());
    } else if sort_mode == "energy" {
        hits.sort_by(|a, b| {
            b.energy_kcal
                .partial_cmp(&a.energy_kcal)
                .unwrap_or(std::cmp::Ordering::Equal)
        });
    } else if !criteria.is_empty() {
        hits.sort_by(|a, b| {
            b.sort_score
                .partial_cmp(&a.sort_score)
                .unwrap_or(std::cmp::Ordering::Equal)
        });
    }
    hits.truncate(cap);
    hits
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeNutrientSearchRow {
    pub code: String,
    pub name: String,
    pub portion_g: f32,
    pub energy_100g: f32,
    pub values: Vec<f32>,
}

fn food_val_100g(f: &FoodRecord, ni: usize, kcal: bool) -> Option<f32> {
    let raw = *f.nutrients.get(ni)?;
    if raw < 0.0 {
        return None;
    }
    if ni == 0 && kcal {
        Some(((raw as f64) / (KCAL_FACTOR as f64)) as f32)
    } else {
        Some(raw)
    }
}

/// Native `FUN_0048c744` unstable Hoare quicksort ascending on `(f32, T)` using midpoint pivot.
fn delphi_quicksort_asc<T>(slice: &mut [(f32, T)]) {
    if slice.len() <= 1 {
        return;
    }
    fn sort_range<T>(a: &mut [(f32, T)], lo: isize, hi: isize) {
        let mut i = lo;
        let mut j = hi;
        let pivot = a[((lo + hi) / 2) as usize].0;
        while i <= j {
            while a[i as usize].0 < pivot {
                i += 1;
            }
            while pivot < a[j as usize].0 {
                j -= 1;
            }
            if i <= j {
                a.swap(i as usize, j as usize);
                i += 1;
                j -= 1;
            }
        }
        if lo < j {
            sort_range(a, lo, j);
        }
        if i < hi {
            sort_range(a, i, hi);
        }
    }
    sort_range(slice, 0, (slice.len() - 1) as isize);
}

/// Searches foods following TSearch__Suche 1:1 native modes ('d', '=', 'e', 'm').
pub fn search_foods_nutrients_native(
    foods: &[FoodRecord],
    mode: &str,
    group_prefixes: &[String],
    criteria: &[NutrientCriterion],
    use_normal_portion: bool,
    kcal: bool,
) -> Vec<NativeNutrientSearchRow> {
    let caps: Vec<String> = group_prefixes
        .iter()
        .map(|s| s.trim().to_uppercase())
        .filter(|s| !s.is_empty())
        .collect();
    let e_div = if kcal { KCAL_FACTOR as f64 } else { 1.0_f64 };
    let mut rows: Vec<(f32, Option<NativeNutrientSearchRow>)> = Vec::new();

    for f in foods {
        if !caps.is_empty() {
            let first = f.code.chars().next().map(|c| c.to_ascii_uppercase().to_string()).unwrap_or_default();
            if !caps.iter().any(|p| p == &first) {
                continue;
            }
        }
        let energy_100g = ((f.nutrients.first().copied().unwrap_or(0.0).max(0.0) as f64) / e_div) as f32;
        match mode {
            "d" => {
                let Some(c) = criteria.first() else { break; };
                if c.nutrient_index == 0 { break; }
                let e_raw = f.nutrients.first().copied().unwrap_or(0.0);
                let v_raw = f.nutrients.get(c.nutrient_index).copied().unwrap_or(-1.0);
                if e_raw > 0.0 {
                    let e_disp = (e_raw as f64) / e_div;
                    let density = if e_disp > 0.0 {
                        ((1000.0_f64 / e_disp) * (v_raw as f64)) as f32
                    } else {
                        0.0
                    };
                    let key = if density.is_finite() { density } else { 0.0 };
                    let row = if v_raw >= 0.0 && e_disp > 0.0 {
                        Some(NativeNutrientSearchRow {
                            code: f.code.clone(),
                            name: f.name.clone(),
                            portion_g: f.default_portion_g,
                            energy_100g,
                            values: vec![density, v_raw],
                        })
                    } else {
                        None
                    };
                    rows.push((key, row));
                } else {
                    rows.push((0.0, None));
                }
            }
            "=" => {
                let Some(c) = criteria.first() else { break; };
                let raw = f.nutrients.get(c.nutrient_index).copied().unwrap_or(-1.0);
                let key_val = if c.nutrient_index == 0 && kcal {
                    ((raw as f64) / e_div) as f32
                } else {
                    raw
                };
                let key = if key_val.is_finite() { key_val } else { 0.0 };
                let row = if raw > 0.0 && c.value >= 0.0 {
                    let v100 = key_val;
                    let g_needed = (((c.value as f64) * 100.0_f64) / (v100 as f64)) as f32;
                    if g_needed.is_finite() && g_needed <= 10000.0 {
                        Some(NativeNutrientSearchRow {
                            code: f.code.clone(),
                            name: f.name.clone(),
                            portion_g: f.default_portion_g,
                            energy_100g,
                            values: vec![g_needed],
                        })
                    } else {
                        None
                    }
                } else {
                    None
                };
                rows.push((key, row));
            }
            "e" => {
                let Some(c) = criteria.first() else { break; };
                let Some(v100) = food_val_100g(f, c.nutrient_index, kcal) else { continue; };
                let scale = if use_normal_portion && f.default_portion_g > 0.0 {
                    (f.default_portion_g as f64) / 100.0_f64
                } else {
                    1.0_f64
                };
                let val = ((v100 as f64) * scale) as f32;
                let matched = match c.op.as_str() {
                    ">" => val > c.value,
                    "<" => val < c.value,
                    _ => false,
                };
                if !matched { continue; }
                let key = if val.is_finite() { val } else { 0.0 };
                rows.push((key, Some(NativeNutrientSearchRow {
                    code: f.code.clone(),
                    name: f.name.clone(),
                    portion_g: f.default_portion_g,
                    energy_100g,
                    values: vec![val],
                })));
            }
            "m" => {
                let active_crit: Vec<&NutrientCriterion> = criteria.iter().take(10).collect();
                if active_crit.is_empty() { break; }
                let scale = if use_normal_portion && f.default_portion_g > 0.0 {
                    (f.default_portion_g as f64) / 100.0_f64
                } else {
                    1.0_f64
                };
                let mut vals = Vec::with_capacity(active_crit.len());
                let mut ok = true;
                for c in active_crit {
                    let Some(v100) = food_val_100g(f, c.nutrient_index, kcal) else { ok = false; break; };
                    let val = ((v100 as f64) * scale) as f32;
                    let matched = match c.op.as_str() {
                        ">" => val > c.value,
                        "<" => val < c.value,
                        _ => false,
                    };
                    if !matched { ok = false; break; }
                    vals.push(val);
                }
                if !ok { continue; }
                rows.push((0.0, Some(NativeNutrientSearchRow {
                    code: f.code.clone(),
                    name: f.name.clone(),
                    portion_g: f.default_portion_g,
                    energy_100g,
                    values: vals,
                })));
            }
            _ => break,
        }
        if rows.len() >= 30000 { break; }
    }

    if matches!(mode, "d" | "=" | "e") {
        delphi_quicksort_asc(&mut rows);
        rows.into_iter().rev().filter_map(|(_, r)| r).collect()
    } else {
        rows.into_iter().filter_map(|(_, r)| r).collect()
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecipeIngredient {
    pub grams: f32,
    pub code: String,
    pub name: String,
    #[serde(default)]
    pub notes: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecipeEntry {
    pub code: String,
    pub name: String,
    pub yield_grams: f32,
    pub ingredients: Vec<RecipeIngredient>,
    #[serde(default)]
    pub notes: String,
}

pub fn unroll_recipe_items(
    items: &[DietItem],
    recipes: &HashMap<String, RecipeEntry>,
) -> Vec<DietItem> {
    fn expand(
        item: &DietItem,
        recipes: &HashMap<String, RecipeEntry>,
        depth: u8,
        out: &mut Vec<DietItem>,
    ) {
        let pfx = item.code.chars().next().unwrap_or_default().to_ascii_uppercase();
        if depth < 8 && matches!(pfx, '_' | 'X' | 'Y') {
            if let Some(rec) = recipes.get(item.code.trim()) {
                let raw_sum: f32 = rec.ingredients.iter().map(|i| i.grams.max(0.0)).sum();
                let denom = if rec.yield_grams > 0.0 { rec.yield_grams } else { raw_sum };
                if denom > 0.0 && !rec.ingredients.is_empty() {
                    let scale = item.grams / denom;
                    for ing in &rec.ingredients {
                        let sub = DietItem {
                            meal: item.meal.clone(),
                            grams: ing.grams * scale,
                            code: ing.code.clone(),
                            name: ing.name.clone(),
                        };
                        expand(&sub, recipes, depth + 1, out);
                    }
                    return;
                }
            }
        }
        out.push(item.clone());
    }
    let mut out = Vec::with_capacity(items.len());
    for it in items {
        expand(it, recipes, 0, &mut out);
    }
    out
}

pub fn parse_rezepte(path: &Path) -> Result<HashMap<String, RecipeEntry>, String> {
    let raw = fs::read(path).map_err(|e| format!("Failed reading rezepte.dat: {e}"))?;
    let text = decode_cp1252(&raw);
    let mut map = HashMap::new();
    let mut cur: Option<RecipeEntry> = None;
    for line in text.lines() {
        let t = line.trim();
        if t == "///" || t == "---" || t == "***" {
            if let Some(entry) = cur.take() {
                map.insert(entry.code.clone(), entry);
            }
            continue;
        }
        if t.is_empty() {
            if let Some(entry) = cur.take() {
                map.insert(entry.code.clone(), entry);
            }
            continue;
        }
        if t.starts_with("Zusammensetzung") || t.starts_with("Composition") {
            continue;
        }
        let cols: Vec<&str> = line.split('\t').collect();
        if cols.len() >= 3 {
            let grams = cols[0].trim().replace(',', ".").parse::<f32>().unwrap_or(0.0);
            let code = cols[1].trim().to_string();
            let name = cols[2].trim().to_string();
            let notes = cols.get(3).map(|s| s.trim().to_string()).unwrap_or_default();
            if cur.is_none() {
                cur = Some(RecipeEntry {
                    code,
                    name,
                    yield_grams: grams,
                    ingredients: Vec::new(),
                    notes: String::new(),
                });
            } else if let Some(entry) = cur.as_mut() {
                entry.ingredients.push(RecipeIngredient { grams, code, name, notes });
            }
        } else if let Some(entry) = cur.as_mut() {
            if t != "0" {
                if !entry.notes.is_empty() {
                    entry.notes.push('\n');
                }
                entry.notes.push_str(t);
            }
        }
    }
    if let Some(entry) = cur.take() {
        map.insert(entry.code.clone(), entry);
    }
    Ok(map)
}

pub fn compute_nutrient_stats(foods: &[FoodRecord]) -> Vec<[f32; 4]> {
    let mut max_100 = vec![0.0_f32; NUM_NUTRIENTS];
    let mut sum_100 = vec![0.0_f64; NUM_NUTRIENTS];
    let mut max_p = vec![0.0_f32; NUM_NUTRIENTS];
    let mut sum_p = vec![0.0_f64; NUM_NUTRIENTS];
    let mut counts = vec![0_usize; NUM_NUTRIENTS];
    for f in foods {
        let scale = if f.default_portion_g > 0.0 {
            f.default_portion_g / 100.0
        } else {
            1.0
        };
        for (k, &v) in f.nutrients.iter().enumerate() {
            if v >= 0.0 {
                if v > max_100[k] {
                    max_100[k] = v;
                }
                sum_100[k] += v as f64;
                let vp = v * scale;
                if vp > max_p[k] {
                    max_p[k] = vp;
                }
                sum_p[k] += vp as f64;
                counts[k] += 1;
            }
        }
    }
    (0..NUM_NUTRIENTS)
        .map(|k| {
            let (m100, mp) = if counts[k] > 0 {
                let c = counts[k] as f64;
                ((sum_100[k] / c) as f32, (sum_p[k] / c) as f32)
            } else {
                (0.0, 0.0)
            };
            [max_100[k], m100, max_p[k], mp]
        })
        .collect()
}

/// Computes per-100g [max, mean] statistics matching TSearch__StatBerechnen for selected food groups.
pub fn compute_nutrient_stats_for_groups(foods: &[FoodRecord], group_prefixes: &[String]) -> Vec<[f32; 2]> {
    let caps: Vec<String> = group_prefixes
        .iter()
        .map(|s| s.trim().to_uppercase())
        .filter(|s| !s.is_empty())
        .collect();
    let mut max_100 = vec![0.0_f32; NUM_NUTRIENTS];
    let mut sum_100 = vec![0.0_f64; NUM_NUTRIENTS];
    let mut counts = vec![0_usize; NUM_NUTRIENTS];
    for f in foods {
        if !caps.is_empty() {
            let first = f.code.chars().next().map(|c| c.to_ascii_uppercase().to_string()).unwrap_or_default();
            if !caps.iter().any(|p| p == &first) {
                continue;
            }
        }
        for (k, &v) in f.nutrients.iter().enumerate() {
            if v >= 0.0 {
                if v > max_100[k] {
                    max_100[k] = v;
                }
                sum_100[k] += v as f64;
                counts[k] += 1;
            }
        }
    }
    (0..NUM_NUTRIENTS)
        .map(|k| {
            let mean = if counts[k] > 0 {
                (sum_100[k] / (counts[k] as f64)) as f32
            } else {
                0.0
            };
            [max_100[k], mean]
        })
        .collect()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WeightCurveInput {
    pub profile: EnergyInput,
    pub diet1_kcal: f32,
    pub diet2_kcal: f32,
    pub target_weight_kg: f32,
    pub is_gain: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WeightCurveOutput {
    pub start_weight_kg: f32,
    pub target_weight_kg: f32,
    pub weeks1: f32,
    pub weeks2: f32,
    pub end_req_kcal: f32,
    pub points1: Vec<(f32, f32)>,
    pub points2: Vec<(f32, f32)>,
}

// Mirrors TGrafikFormG (0x4f0b38 / 0x48a988 / 0x48aa10): daily loop with 29310 kJ/kg body fat.
pub fn simulate_weight_curve(inp: &WeightCurveInput) -> WeightCurveOutput {
    const KJ_PER_KG_WEIGHT: f32 = 29310.0;
    const MAX_DAYS: usize = 1825;

    let simulate_one = |diet_kcal: f32| -> (usize, Vec<(f32, f32)>) {
        let mut p = inp.profile.clone();
        let intake_kj = diet_kcal.max(100.0) * KCAL_FACTOR;
        let mut pts = vec![(0.0_f32, p.weight_kg)];
        let mut days = 0_usize;
        for d in 1..=MAX_DAYS {
            let req_kj = compute_energy_requirement(&p).total_kj;
            if inp.is_gain {
                if p.weight_kg >= inp.target_weight_kg || intake_kj - req_kj < 1.0 {
                    break;
                }
                p.weight_kg += (intake_kj - req_kj) / KJ_PER_KG_WEIGHT;
            } else {
                if p.weight_kg <= inp.target_weight_kg || req_kj - intake_kj < 1.0 {
                    break;
                }
                p.weight_kg -= (req_kj - intake_kj) / KJ_PER_KG_WEIGHT;
            }
            days = d;
            if d % 7 == 0 {
                pts.push((d as f32 / 7.0, p.weight_kg));
            }
        }
        let end_w = days as f32 / 7.0;
        if pts.last().map(|&(w, _)| (w - end_w).abs() > 0.01).unwrap_or(true) {
            pts.push((end_w, p.weight_kg));
        }
        (days, pts)
    };

    let (d1, points1) = simulate_one(inp.diet1_kcal);
    let (d2, points2) = simulate_one(inp.diet2_kcal);
    let mut target_prof = inp.profile.clone();
    target_prof.weight_kg = inp.target_weight_kg.max(20.0);
    let end_req_kcal = compute_energy_requirement(&target_prof).total_kcal;

    WeightCurveOutput {
        start_weight_kg: inp.profile.weight_kg,
        target_weight_kg: inp.target_weight_kg,
        weeks1: d1 as f32 / 7.0,
        weeks2: d2 as f32 / 7.0,
        end_req_kcal,
        points1,
        points2,
    }
}

pub fn resolve_deckung_path(dir: &Path) -> PathBuf {
    resolve_data_file(dir, "DECKUNG.DAT")
}

pub fn save_deckung(path: &Path, sections: &[(String, Vec<String>)]) -> Result<(), String> {
    let mut out_lines: Vec<String> = Vec::new();
    for (title, codes) in sections {
        let clean_title = title.trim().replace(['\r', '\n'], "");
        let clean_codes: Vec<String> = codes
            .iter()
            .map(|c| c.trim().replace(['\r', '\n'], ""))
            .filter(|c| !c.is_empty())
            .collect();
        if clean_title.is_empty() || clean_codes.is_empty() {
            continue;
        }
        if !out_lines.is_empty() {
            out_lines.push(String::new());
        }
        out_lines.push(format!("\u{00FE}{clean_title}"));
        out_lines.push(String::new());
        out_lines.extend(clean_codes);
    }
    let body = if out_lines.is_empty() {
        String::new()
    } else {
        format!("{}\r\n", out_lines.join("\r\n"))
    };
    clear_readonly_attr(path);
    fs::write(path, encode_cp1252(&body)).map_err(|e| format!("Failed saving DECKUNG.DAT: {e}"))
}

pub fn reset_sprache_from_org(dir: &Path) -> Result<(), String> {
    let org = resolve_data_file(dir, "sprache.org");
    if !org.exists() {
        return Err("Original file sprache.org could not be found!".into());
    }
    let bytes = fs::read(&org).map_err(|e| format!("Failed reading sprache.org: {e}"))?;
    let dst = resolve_data_file(dir, "sprache.dat");
    clear_readonly_attr(&dst);
    fs::write(&dst, &bytes).map_err(|e| format!("Failed restoring sprache.dat: {e}"))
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
            // Preserve original DECKUNG.DAT casing for verbatim deficit report headings
            out.push((title.trim().to_string(), Vec::new()));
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
            .find(|(k, _)| k.eq_ignore_ascii_case(c))
            .or_else(|| groups.iter().find(|(k, _)| k.starts_with(c)))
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

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FoodSubgroupDistRow {
    pub sub_code: String,
    pub sub_label: String,
    pub total_grams: f32,
    pub pct_values: Vec<f32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FoodGroupDetailRow {
    pub group_code: String,
    pub group_label: String,
    pub has_sum: bool,
    pub pct_values: Vec<f32>,
    pub subgroups: Vec<FoodSubgroupDistRow>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FoodGroupDistributionReport {
    pub has_energy: bool,
    pub groups: Vec<FoodGroupDetailRow>,
    pub meal_blocks: Vec<SingleNutrientMealBlock>,
    pub total_daily: Vec<f32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SingleNutrientItemRow {
    pub name: String,
    pub grams: f32,
    pub values: Vec<Option<f32>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SingleNutrientMealBlock {
    pub headings: Vec<String>,
    pub items: Vec<SingleNutrientItemRow>,
    pub sum_values: Vec<f32>,
    pub pct_values: Vec<f32>,
    pub has_pct_den: Vec<bool>,
}

pub fn compute_food_group_distribution_detailed(
    items: &[DietItem],
    foods_by_code: &HashMap<String, usize>,
    foods: &[FoodRecord],
    tree: &[FoodGroupTree],
    indices: &[usize],
    kcal: bool,
) -> FoodGroupDistributionReport {
    let totals = calculate_totals(items, foods_by_code, foods, kcal, 1);
    let has_energy = totals.first().copied().unwrap_or(0.0) > 0.0;
    if !has_energy || tree.is_empty() {
        return FoodGroupDistributionReport {
            has_energy: false,
            groups: Vec::new(),
            meal_blocks: Vec::new(),
            total_daily: Vec::new(),
        };
    }
    let mut groups = Vec::with_capacity(tree.len());
    for grp in tree {
        let mut group_vals = vec![0.0_f32; indices.len()];
        let mut subgroups = Vec::new();
        for (sub_code, sub_label) in &grp.subgroups {
            let mut sub_grams = 0.0_f32;
            let mut sub_vals = vec![0.0_f32; indices.len()];
            for it in items {
                let Some(&fidx) = foods_by_code.get(&it.code) else {
                    continue;
                };
                let f = &foods[fidx];
                let code = if f.code.starts_with('Z') || f.code.starts_with('z') {
                    "Z000000"
                } else {
                    f.code.as_str()
                };
                if !code.get(..2).is_some_and(|p| p.eq_ignore_ascii_case(sub_code)) {
                    continue;
                }
                sub_grams += it.grams;
                let scale = it.grams / 100.0;
                for (pos, &ni) in indices.iter().enumerate() {
                    let raw = *f.nutrients.get(ni).unwrap_or(&-1.0);
                    if raw >= 0.0 {
                        let v = if ni == 0 && kcal {
                            (raw / KCAL_FACTOR) * scale
                        } else {
                            raw * scale
                        };
                        sub_vals[pos] += v;
                        group_vals[pos] += v;
                    }
                }
            }
            if sub_grams != 0.0 {
                let pct_values = sub_vals
                    .iter()
                    .zip(indices.iter())
                    .map(|(&v, &ni)| {
                        let t = totals[ni];
                        if t > 0.0 && v != 0.0 {
                            v / t * 100.0
                        } else {
                            0.0
                        }
                    })
                    .collect();
                subgroups.push(FoodSubgroupDistRow {
                    sub_code: sub_code.clone(),
                    sub_label: sub_label.clone(),
                    total_grams: sub_grams,
                    pct_values,
                });
            }
        }
        let pct_values = group_vals
            .iter()
            .zip(indices.iter())
            .map(|(&v, &ni)| {
                let t = totals[ni];
                if t > 0.0 && v != 0.0 {
                    v / t * 100.0
                } else {
                    0.0
                }
            })
            .collect();
        let has_sum = group_vals.first().copied().unwrap_or(0.0) != 0.0;
        groups.push(FoodGroupDetailRow {
            group_code: grp.code.clone(),
            group_label: grp.label.clone(),
            has_sum,
            pct_values,
            subgroups,
        });
    }
    FoodGroupDistributionReport {
        has_energy,
        groups,
        meal_blocks: Vec::new(),
        total_daily: Vec::new(),
    }
}

pub fn compute_single_nutrients_report(
    rows: &[GridRow],
    foods_by_code: &HashMap<String, usize>,
    foods: &[FoodRecord],
    indices: &[usize],
    kcal: bool,
    days: u32,
) -> (Vec<SingleNutrientMealBlock>, Vec<f32>) {
    let d = days.max(1);
    let d_f = d as f32;
    let Some(last_idx) = rows
        .iter()
        .rposition(|r| r.kind == GridRowKind::Food && r.grams != 0.0)
    else {
        return (Vec::new(), Vec::new());
    };

    let mut tot_raw = vec![0.0_f32; indices.len()];
    for r in &rows[..=last_idx] {
        if r.kind != GridRowKind::Food || r.grams == 0.0 {
            continue;
        }
        let Some(&fidx) = foods_by_code.get(&r.code) else {
            continue;
        };
        let f = &foods[fidx];
        for (pos, &ni) in indices.iter().enumerate() {
            let raw = *f.nutrients.get(ni).unwrap_or(&-1.0);
            if raw >= 0.0 {
                let c_f64 = (raw as f64 / 100.0) * (r.grams as f64);
                tot_raw[pos] = (c_f64 + tot_raw[pos] as f64) as f32;
            }
        }
    }

    let total_daily: Vec<f32> = indices
        .iter()
        .enumerate()
        .map(|(pos, &ni)| {
            let avg = tot_raw[pos] / d_f;
            if ni == 0 && kcal {
                avg / KCAL_FACTOR
            } else {
                avg
            }
        })
        .collect();

    let mut blocks: Vec<SingleNutrientMealBlock> = Vec::new();
    let mut headings: Vec<String> = Vec::new();
    let mut items: Vec<SingleNutrientItemRow> = Vec::new();
    let mut meal_sums = vec![0.0_f32; indices.len()];

    let flush = |blocks: &mut Vec<SingleNutrientMealBlock>,
                 headings: &mut Vec<String>,
                 items: &mut Vec<SingleNutrientItemRow>,
                 meal_sums: &mut Vec<f32>| {
        if items.is_empty() {
            headings.clear();
            return;
        }
        let mut sum_values = Vec::with_capacity(indices.len());
        let mut pct_values = Vec::with_capacity(indices.len());
        let mut has_pct_den = Vec::with_capacity(indices.len());
        for (pos, &ni) in indices.iter().enumerate() {
            let v = meal_sums[pos];
            let sum_val = if ni == 0 && kcal {
                v / KCAL_FACTOR
            } else {
                v
            };
            sum_values.push(sum_val);
            let den = total_daily[pos] > 0.0;
            has_pct_den.push(den);
            pct_values.push(if den {
                sum_val / (d_f * total_daily[pos]) * 100.0
            } else {
                0.0
            });
        }
        blocks.push(SingleNutrientMealBlock {
            headings: std::mem::take(headings),
            items: std::mem::take(items),
            sum_values,
            pct_values,
            has_pct_den,
        });
        meal_sums.fill(0.0);
    };

    for r in &rows[..=last_idx] {
        match r.kind {
            GridRowKind::Heading => {
                let h = r.name.trim();
                if h.is_empty() {
                    if !items.is_empty() {
                        flush(&mut blocks, &mut headings, &mut items, &mut meal_sums);
                    }
                    continue;
                }
                if !items.is_empty() {
                    flush(&mut blocks, &mut headings, &mut items, &mut meal_sums);
                }
                headings.push(h.to_string());
            }
            GridRowKind::Food if r.grams != 0.0 => {
                let mut values = Vec::with_capacity(indices.len());
                if let Some(&fidx) = foods_by_code.get(&r.code) {
                    let f = &foods[fidx];
                    for (pos, &ni) in indices.iter().enumerate() {
                        let raw = *f.nutrients.get(ni).unwrap_or(&-1.0);
                        if raw >= 0.0 {
                            let c_f64 = (raw as f64 / 100.0) * (r.grams as f64);
                            let item_v = if ni == 0 && kcal {
                                (((raw / KCAL_FACTOR) as f64 / 100.0) * (r.grams as f64)) as f32
                            } else {
                                c_f64 as f32
                            };
                            values.push(Some(item_v));
                            meal_sums[pos] = (c_f64 + meal_sums[pos] as f64) as f32;
                        } else {
                            values.push(None);
                        }
                    }
                } else {
                    values.resize(indices.len(), None);
                }
                items.push(SingleNutrientItemRow {
                    name: r.name.clone(),
                    grams: r.grams,
                    values,
                });
            }
            GridRowKind::Empty => {
                if !items.is_empty() {
                    flush(&mut blocks, &mut headings, &mut items, &mut meal_sums);
                }
            }
            _ => {}
        }
    }
    flush(&mut blocks, &mut headings, &mut items, &mut meal_sums);

    (blocks, total_daily)
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NutrientSortBar {
    pub label: String,
    pub sublabel: String,
    pub amount: f32,
    pub pct_of_total: f32,
}

#[allow(clippy::too_many_arguments)]
pub fn compute_nutrient_sorting(
    foods: &[FoodRecord],
    by_code: &HashMap<String, usize>,
    recipes: &HashMap<String, RecipeEntry>,
    groups: &[(String, String)],
    rows: &[GridRow],
    nutrient_index: usize,
    by_group: bool,
    kcal: bool,
    days: u32,
) -> Vec<NutrientSortBar> {
    let items: Vec<DietItem> = rows
        .iter()
        .filter(|r| r.kind == GridRowKind::Food && !r.code.trim().is_empty() && r.grams > 0.0)
        .map(|r| DietItem {
            meal: r.meal.clone(),
            grams: r.grams,
            code: r.code.clone(),
            name: r.name.clone(),
        })
        .collect();
    let unrolled = unroll_recipe_items(&items, recipes);
    let d = days.max(1) as f32;
    let mut entries: Vec<(NutrientSortBar, usize)> = Vec::new();
    let mut idx_map: HashMap<String, usize> = HashMap::new();

    for it in unrolled {
        let code = it.code.trim();
        if code.starts_with('_') || code.starts_with('X') || code.starts_with('Y') {
            continue;
        }
        let Some(&food_idx) = by_code.get(code) else {
            continue;
        };
        let raw = *foods[food_idx].nutrients.get(nutrient_index).unwrap_or(&-1.0);
        if raw < 0.0 {
            continue;
        }
        let v_f64 = if nutrient_index == 0 && kcal {
            raw as f64 / KCAL_FACTOR as f64
        } else {
            raw as f64
        };
        let mut val = ((v_f64 / 100.0) * (it.grams as f64)) as f32;
        if d > 1.0 {
            val = ((val as f64) / (d as f64)) as f32;
        }
        let (key, label, sublabel) = if by_group {
            let key = code.chars().take(1).collect::<String>().to_uppercase();
            let label = groups
                .iter()
                .find(|(k, _)| k.starts_with(&key))
                .map(|(_, l)| format!("({key}) {l}"))
                .unwrap_or_else(|| key.clone());
            (key, label, String::new())
        } else {
            (
                code.to_string(),
                foods[food_idx].name.clone(),
                code.to_string(),
            )
        };
        if let Some(&pos) = idx_map.get(&key) {
            entries[pos].0.amount += val;
        } else {
            let pos = entries.len();
            idx_map.insert(key, pos);
            entries.push((
                NutrientSortBar {
                    label,
                    sublabel,
                    amount: val,
                    pct_of_total: 0.0,
                },
                pos,
            ));
        }
    }

    entries.retain(|(bar, _)| bar.amount > 0.0);
    entries.sort_by(|a, b| {
        b.0.amount
            .total_cmp(&a.0.amount)
            .then_with(|| a.1.cmp(&b.1))
    });
    let mut total = 0.0_f32;
    for (bar, _) in &entries {
        total += bar.amount;
    }
    if total > 0.0 {
        for (bar, _) in &mut entries {
            bar.pct_of_total = (bar.amount / total) * 100.0;
        }
    }
    entries.into_iter().map(|(bar, _)| bar).collect()
}

fn validate_rcd_filename(rec_file: &str) -> Result<(), String> {
    let p = Path::new(rec_file);
    let ok = !rec_file.is_empty()
        && p.file_name().and_then(|s| s.to_str()) == Some(rec_file)
        && p.components().count() == 1
        && rec_file.to_ascii_lowercase().ends_with(".rcd");
    if !ok {
        return Err(format!("Invalid recommendation filename: {rec_file}"));
    }
    Ok(())
}

pub fn validate_fta_filename(file_name: &str) -> Result<(), String> {
    let p = Path::new(file_name);
    let ok = !file_name.is_empty()
        && !file_name.contains(['/', '\\'])
        && p.file_name().and_then(|s| s.to_str()) == Some(file_name)
        && matches!(p.components().next(), Some(std::path::Component::Normal(_)))
        && p.components().count() == 1
        && file_name.to_ascii_lowercase().ends_with(".fta");
    if !ok {
        return Err(format!("Invalid .fta filename: {file_name}"));
    }
    Ok(())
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
            let raw = *g.nutrients.get(k).unwrap_or(&-1.0);
            let v = if raw.is_finite() && raw >= 0.0 { raw } else { -1.0 };
            rec[0x03D + k * 4..0x041 + k * 4].copy_from_slice(&v.to_le_bytes());
        }
        buf.extend_from_slice(&rec);
    }
    clear_readonly_attr(path);
    fs::write(path, buf).map_err(|e| format!("Failed saving {}: {e}", path.display()))
}

pub fn save_rcd_file(dir: &Path, rec_file: &str, groups: &[RecGroup]) -> Result<(), String> {
    validate_rcd_filename(rec_file)?;
    save_rcd(&dir.join(rec_file), groups)
}

/// Restores `rec_file` from `<stem>.org` (Native `Button2Click`) or compat `{rec_file}.org`.
pub fn reset_rcd_from_org(dir: &Path, rec_file: &str) -> Result<Vec<RecGroup>, String> {
    validate_rcd_filename(rec_file)?;
    let dst = dir.join(rec_file);
    let primary_org = dst.with_extension("org");
    let compat_org = dir.join(format!("{rec_file}.org"));
    let src = if primary_org.exists() {
        primary_org
    } else if compat_org.exists() {
        compat_org
    } else {
        let expected = primary_org
            .file_name()
            .and_then(|s| s.to_str())
            .unwrap_or("original.org");
        return Err(format!("Original file {expected} could not be found!"));
    };
    let groups = parse_rcd(&src)?;
    save_rcd(&dst, &groups)?;
    Ok(groups)
}

fn write_short_str(dst: &mut [u8], max_len: usize, text: &str) {
    let enc = encode_cp1252(text);
    let n = enc.len().min(max_len).min(dst.len().saturating_sub(1));
    dst.fill(0);
    dst[0] = n as u8;
    dst[1..1 + n].copy_from_slice(&enc[..n]);
}

fn clear_readonly_attr(path: &Path) {
    if let Ok(meta) = fs::metadata(path) {
        let mut perms = meta.permissions();
        if perms.readonly() {
            #[cfg(unix)]
            {
                use std::os::unix::fs::PermissionsExt;
                perms.set_mode(perms.mode() | 0o200);
            }
            #[cfg(not(unix))]
            #[allow(clippy::permissions_set_readonly_false)]
            {
                perms.set_readonly(false);
            }
            let _ = fs::set_permissions(path, perms);
        }
    }
}

/// Backs up `path` to `<stem>.bak` (clearing Windows `ReadOnly` like Delphi `FUN_004972e8`)
/// before writing `bytes` so pre-installed read-only `.dat`/`.bak` files never fail with `os error 5`.
fn write_dat_with_backup(path: &Path, bytes: &[u8], label: &str) -> Result<(), String> {
    let bak = path.with_extension("bak");
    if path.exists() {
        if bak.exists() {
            clear_readonly_attr(&bak);
        }
        fs::copy(path, &bak).map_err(|e| format!("Failed backing up {label}: {e}"))?;
        clear_readonly_attr(&bak);
        clear_readonly_attr(path);
    }
    fs::write(path, bytes).map_err(|e| format!("Failed saving {label}: {e}"))
}

fn build_reverse_unit_map(units: &HashMap<u8, String>) -> HashMap<String, u8> {
    units.iter().map(|(&k, v)| (v.trim().to_lowercase(), k)).collect()
}

fn resolve_portion_unit_code(rev_units: &HashMap<String, u8>, label: &str) -> Option<u8> {
    let trimmed = label.trim();
    rev_units.get(&trimmed.to_lowercase()).copied().or_else(|| {
        trimmed
            .strip_prefix("Portion ")
            .and_then(|n| n.trim().parse::<u8>().ok())
            .filter(|&c| c > 0)
    })
}

pub fn save_bls(path: &Path, units: &HashMap<u8, String>, foods: &[FoodRecord]) -> Result<(), String> {
    let rev_units = build_reverse_unit_map(units);
    let mut buf = Vec::with_capacity(foods.len() * BLS_RECORD_SIZE);
    for f in foods {
        let mut rec = [0_u8; BLS_RECORD_SIZE];
        write_short_str(&mut rec[0..8], 7, &f.code);
        write_short_str(&mut rec[8..109], 100, &f.name);
        write_short_str(&mut rec[109..210], 100, &f.synonyms);
        for k in 0..NUM_NUTRIENTS {
            let v = *f.nutrients.get(k).unwrap_or(&-1.16955e-7);
            rec[0x0D2 + k * 4..0x0D6 + k * 4].copy_from_slice(&v.to_le_bytes());
        }
        rec[0x452..0x456].copy_from_slice(&f.default_portion_g.to_le_bytes());
        for (p, (grams, ucode)) in f
            .portions
            .iter()
            .filter_map(|opt| {
                if !opt.grams.is_finite() || opt.grams <= 0.0 {
                    return None;
                }
                let uc = opt
                    .unit_code
                    .filter(|&c| c > 0)
                    .or_else(|| resolve_portion_unit_code(&rev_units, &opt.label))?;
                Some((opt.grams, uc))
            })
            .take(8)
            .enumerate()
        {
            rec[0x456 + p * 4..0x45A + p * 4].copy_from_slice(&grams.to_le_bytes());
            rec[0x476 + p] = ucode;
        }
        rec[0x47E..0x482].copy_from_slice(&f.kitchen_waste.to_le_bytes());
        rec[0x482] = b'B';
        rec[0x483] = u8::from(f.has_picture);
        buf.extend_from_slice(&rec);
    }
    write_dat_with_backup(path, &buf, "bls.dat")
}

fn lm_info_header_code(line: &str) -> Option<&str> {
    let rest = line.strip_prefix('°')?;
    Some(rest.split('\t').next().unwrap_or("").trim())
}

/// Reads the Additional Information (Memo1) text for a food code from lm_info.dat.
pub fn read_lm_info_entry(path: &Path, code: &str) -> Result<String, String> {
    let target = code.trim();
    if target.is_empty() || !path.exists() {
        return Ok(String::new());
    }
    let raw = fs::read(path).map_err(|e| format!("Failed reading lm_info.dat: {e}"))?;
    let text = decode_cp1252(&raw);
    let mut active = false;
    let mut lines: Vec<&str> = Vec::new();
    for line in text.lines() {
        if let Some(hdr_code) = lm_info_header_code(line) {
            if active {
                break;
            }
            if hdr_code == target {
                active = true;
            }
        } else if active {
            lines.push(line);
        }
    }
    while lines.first().is_some_and(|s| s.trim().is_empty()) {
        lines.remove(0);
    }
    while lines.last().is_some_and(|s| s.trim().is_empty()) {
        lines.pop();
    }
    Ok(lines.join("\n"))
}

/// Updates or deletes a food code's Additional Information block in lm_info.dat (with lm_info.bak backup).
pub fn write_lm_info_entry(path: &Path, code: &str, name: &str, text_val: &str) -> Result<(), String> {
    let target = code.trim();
    if target.is_empty() {
        return Ok(());
    }
    if path.exists() {
        let _ = fs::copy(path, path.with_extension("bak"));
    }
    let existing = if path.exists() {
        let raw = fs::read(path).map_err(|e| format!("Failed reading lm_info.dat: {e}"))?;
        decode_cp1252(&raw)
    } else {
        String::new()
    };
    let mut kept = String::new();
    let mut skipping = false;
    for line in existing.lines() {
        if let Some(hdr_code) = lm_info_header_code(line) {
            skipping = hdr_code == target;
        }
        if !skipping {
            kept.push_str(line);
            kept.push_str("\r\n");
        }
    }
    let mut new_lines: Vec<&str> = text_val.lines().collect();
    while new_lines.last().is_some_and(|s| s.trim().is_empty()) {
        new_lines.pop();
    }
    if !new_lines.is_empty() {
        let trimmed_kept = kept.trim_end_matches(&['\r', '\n'][..]);
        let mut out = if trimmed_kept.is_empty() {
            String::new()
        } else {
            format!("{trimmed_kept}\r\n\r\n")
        };
        out.push_str(&format!("°{}\t{}\t\r\n\r\n", target, name.trim()));
        for nl in new_lines {
            out.push_str(nl.trim_end_matches('\r'));
            out.push_str("\r\n");
        }
        out.push_str("\r\n");
        kept = out;
    } else {
        let trimmed_kept = kept.trim_end_matches(&['\r', '\n'][..]);
        kept = if trimmed_kept.is_empty() { String::new() } else { format!("{trimmed_kept}\r\n") };
    }
    fs::write(path, encode_cp1252(&kept)).map_err(|e| format!("Failed writing lm_info.dat: {e}"))
}

/// Native Button2Click check: returns true if a non-(_,X,Y) food code is referenced in rezepte.dat.
pub fn is_food_code_used_in_rezepte(rezepte_path: &Path, code: &str) -> Result<bool, String> {
    let c = code.trim();
    if c.is_empty() || c.starts_with('_') || c.starts_with('X') || c.starts_with('Y') || !rezepte_path.exists() {
        return Ok(false);
    }
    let raw = fs::read(rezepte_path).map_err(|e| format!("Failed reading rezepte.dat: {e}"))?;
    let text = decode_cp1252(&raw);
    Ok(text.lines().any(|line| {
        line.split('\t').nth(1).is_some_and(|col| col.trim() == c)
    }))
}

/// Native BitBtn1Click sync: backs up rezepte.dat -> rezepte.bak and prunes deleted (_,X,Y) recipes cleanly.
pub fn prune_rezepte_against_foods(rezepte_path: &Path, foods: &[FoodRecord]) -> Result<bool, String> {
    if !rezepte_path.exists() {
        return Ok(false);
    }
    let _ = fs::copy(rezepte_path, rezepte_path.with_extension("bak"));
    let valid_codes: std::collections::HashSet<&str> = foods
        .iter()
        .map(|f| f.code.trim())
        .filter(|c| c.starts_with('_') || c.starts_with('X') || c.starts_with('Y'))
        .collect();
    let raw = fs::read(rezepte_path).map_err(|e| format!("Failed reading rezepte.dat: {e}"))?;
    let text = decode_cp1252(&raw);

    let mut out = String::new();
    let mut keep_block = false;
    let mut in_block = false;
    let mut blank_run = 0_usize;
    let mut any_pruned = false;

    for line in text.lines() {
        let t = line.trim();
        if t == "///" || t == "---" || t == "***" {
            if in_block {
                if keep_block {
                    out.push_str(line);
                    out.push_str("\r\n");
                }
                in_block = false;
            }
            blank_run = 0;
            continue;
        }
        if t.is_empty() {
            if in_block {
                blank_run += 1;
                if keep_block {
                    out.push_str("\r\n");
                }
                if blank_run >= 2 {
                    in_block = false;
                }
            }
            continue;
        }
        blank_run = 0;
        if !in_block {
            let cols: Vec<&str> = line.split('\t').collect();
            let hdr_code = cols.get(1).map(|s| s.trim()).unwrap_or("");
            keep_block = valid_codes.contains(hdr_code);
            if !keep_block && !hdr_code.is_empty() {
                any_pruned = true;
            }
            in_block = true;
        }
        if keep_block {
            out.push_str(line.trim_end_matches('\r'));
            out.push_str("\r\n");
        }
    }
    fs::write(rezepte_path, encode_cp1252(&out)).map_err(|e| format!("Failed updating rezepte.dat: {e}"))?;
    Ok(any_pruned)
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FtaLoadItem {
    pub food: FoodRecord,
    pub use_flags: String,
}

fn parse_intervie_codes(path: &Path) -> std::collections::HashSet<String> {
    let mut codes = std::collections::HashSet::new();
    let Ok(raw) = fs::read(path) else { return codes; };
    let text = decode_cp1252(&raw);
    for line in text.lines() {
        let bytes = line.as_bytes();
        // Native FormActivate c:L95586: food lines start with tabs/whitespace (< '0')
        if bytes.first().is_none_or(|&b| b >= b'0') {
            continue;
        }
        let trimmed = line.trim_start_matches(|c: char| (c as u32) < 0x30);
        let tb = trimmed.as_bytes();
        // Native c:L95606: strip tabs, second char < ':' (0x3A) identifies a 7-char food code
        if tb.len() >= 2 && tb[1] < b':' {
            let code: String = trimmed.chars().take(7).collect();
            if !code.is_empty() {
                codes.insert(code);
            }
        }
    }
    codes
}

fn parse_rezepte_col1_codes(path: &Path) -> std::collections::HashSet<String> {
    let mut codes = std::collections::HashSet::new();
    let Ok(raw) = fs::read(path) else { return codes; };
    let text = decode_cp1252(&raw);
    for line in text.lines() {
        if let Some(col1) = line.split('\t').nth(1) {
            let c: String = col1.trim().chars().take(7).collect();
            if !c.is_empty() {
                codes.insert(c);
            }
        }
    }
    codes
}

/// Loads an additional `.fta` database and computes Native `TGesamtBls` `Use` flags:
/// `n` (in `bls.dat` with leading byte < `'['`), `d` (`deckung.dat`),
/// `r` (`rezepte.dat`), and `i` (`intervie.dat`).
pub fn load_fta_items_with_flags(
    data_dir: &Path,
    fta_path: &Path,
    units: &HashMap<u8, String>,
    bls_foods: &[FoodRecord],
) -> Result<Vec<FtaLoadItem>, String> {
    let fta_foods = parse_bls(fta_path, units).or_else(|_| import_foods_txt(fta_path, units, None))?;

    let mut bls_all: std::collections::HashSet<&str> = std::collections::HashSet::with_capacity(bls_foods.len());
    let mut bls_n: std::collections::HashSet<&str> = std::collections::HashSet::with_capacity(bls_foods.len());
    for f in bls_foods {
        let c = f.code.as_str();
        bls_all.insert(c);
        if c.as_bytes().first().is_some_and(|&b| b < b'[') {
            bls_n.insert(c);
        }
    }

    let deckung_codes: std::collections::HashSet<String> = parse_deckung(&resolve_deckung_path(data_dir))
        .map(|cats| cats.into_iter().flat_map(|(_, codes)| codes).collect())
        .unwrap_or_default();
    let rezepte_codes = parse_rezepte_col1_codes(&resolve_data_file(data_dir, "rezepte.dat"));
    let intervie_codes = parse_intervie_codes(&resolve_data_file(data_dir, "intervie.dat"));

    Ok(fta_foods
        .into_iter()
        .map(|mut food| {
            food.name = food.name.trim_end().to_string();
            let c = food.code.as_str();
            let mut flags = String::new();
            if bls_n.contains(c) {
                flags.push('n');
            }
            if bls_all.contains(c) && deckung_codes.contains(c) {
                flags.push('d');
            }
            if bls_all.contains(c) && rezepte_codes.contains(c) {
                flags.push('r');
            }
            if intervie_codes.contains(c) {
                flags.push('i');
            }
            FtaLoadItem { food, use_flags: flags }
        })
        .collect())
}

fn find_rezeptebls_block(rez_bls_text: &str, recipe_code: &str) -> Option<(Vec<String>, Vec<String>)> {
    let lines: Vec<&str> = rez_bls_text.lines().collect();
    let start_idx = lines.iter().position(|line| {
        let t = line.trim();
        !t.is_empty()
            && !t.starts_with("Zusammensetzung")
            && !t.starts_with("Composition")
            && line.split('\t').nth(1).is_some_and(|c| c.trim() == recipe_code)
    })?;

    let mut block_lines = Vec::new();
    let mut ing_codes = Vec::new();
    for (offset, &raw_line) in lines[start_idx..].iter().enumerate() {
        let line = raw_line.trim_end_matches('\r');
        if offset >= 2 && line.trim().is_empty() {
            break;
        }
        if offset >= 2 {
            if let Some(col1) = line.split('\t').nth(1) {
                let ic: String = col1.trim().chars().take(7).collect();
                if !ic.is_empty() {
                    ing_codes.push(ic);
                }
            }
        }
        block_lines.push(line.to_string());
    }
    if block_lines.is_empty() { None } else { Some((block_lines, ing_codes)) }
}

/// Native `TGesamtBls__Button2Click` (`Save and Close`): transfers marked records (preserving
/// full 1,156-byte fields, trimming right spaces on `name`), skips existing `'n'`/duplicate codes,
/// imports `X`/`Y` recipes + ingredients from `rezeptebls.dat` when source starts with `gesamter_bls`,
/// sorts `bls_foods` ascending by `Code`, and saves `bls.dat` (+ `.bak`).
pub fn import_fta_records(
    data_dir: &Path,
    fta_path: &Path,
    units: &HashMap<u8, String>,
    bls_foods: &mut Vec<FoodRecord>,
    marked_indices: &[usize],
) -> Result<(usize, bool), String> {
    const MAX_BLS_FOODS: usize = 29_998;
    let fta_foods = parse_bls(fta_path, units).or_else(|_| import_foods_txt(fta_path, units, None))?;

    let mut fta_by_code: HashMap<String, usize> = HashMap::with_capacity(fta_foods.len());
    for (idx, f) in fta_foods.iter().enumerate() {
        fta_by_code.entry(f.code.clone()).or_insert(idx);
    }

    let mut existing_all: std::collections::HashSet<String> = bls_foods.iter().map(|f| f.code.clone()).collect();
    let mut imported_codes = Vec::new();
    let mut seen_idx = std::collections::HashSet::new();

    for &idx in marked_indices {
        if !seen_idx.insert(idx) {
            continue;
        }
        let Some(src) = fta_foods.get(idx) else { continue; };
        if bls_foods.len() >= MAX_BLS_FOODS {
            break;
        }
        // Anti-overwrite guardrail: never overwrite an existing bls.dat code
        if existing_all.contains(&src.code) {
            continue;
        }
        let mut rec = src.clone();
        rec.name = rec.name.trim_end().to_string();
        existing_all.insert(rec.code.clone());
        imported_codes.push(rec.code.clone());
        bls_foods.push(rec);
    }

    let mut imported_count = imported_codes.len();
    let mut recipes_updated = false;
    let is_gesamter_bls = fta_path
        .file_name()
        .and_then(|n| n.to_str())
        .is_some_and(|n| n.to_ascii_lowercase().starts_with("gesamter_bls"));
    let rez_bls_path = resolve_data_file(data_dir, "rezeptebls.dat");

    if is_gesamter_bls && rez_bls_path.exists() {
        let xy_codes: Vec<String> = imported_codes
            .into_iter()
            .filter(|c| c.starts_with('X') || c.starts_with('Y'))
            .collect();
        if !xy_codes.is_empty() {
            let rez_bls_raw = fs::read(&rez_bls_path)
                .map_err(|e| format!("Failed reading rezeptebls.dat: {e}"))?;
            let rez_bls_text = decode_cp1252(&rez_bls_raw);
            let rez_path = resolve_data_file(data_dir, "rezepte.dat");
            let mut rez_out = if rez_path.exists() {
                let _ = fs::copy(&rez_path, rez_path.with_extension("bak"));
                decode_cp1252(&fs::read(&rez_path).unwrap_or_default())
            } else {
                String::new()
            };
            let existing_rez_headers = parse_rezepte(&rez_path).unwrap_or_default();

            for rcode in xy_codes {
                if existing_rez_headers.contains_key(&rcode) {
                    continue;
                }
                if let Some((block_lines, ing_codes)) = find_rezeptebls_block(&rez_bls_text, &rcode) {
                    if !rez_out.is_empty() {
                        let trimmed = rez_out.trim_end_matches(&['\r', '\n'][..]).to_string();
                        rez_out = format!("{trimmed}\r\n\r\n\r\n");
                    }
                    rez_out.push_str(&block_lines.join("\r\n"));
                    rez_out.push_str("\r\n");
                    recipes_updated = true;

                    for ing_code in ing_codes {
                        if bls_foods.len() >= MAX_BLS_FOODS || existing_all.contains(&ing_code) {
                            continue;
                        }
                        if let Some(&f_idx) = fta_by_code.get(&ing_code) {
                            let mut ing_rec = fta_foods[f_idx].clone();
                            ing_rec.name = ing_rec.name.trim_end().to_string();
                            existing_all.insert(ing_rec.code.clone());
                            bls_foods.push(ing_rec);
                            imported_count += 1;
                        }
                    }
                }
            }
            if recipes_updated {
                fs::write(&rez_path, encode_cp1252(&rez_out))
                    .map_err(|e| format!("Failed updating rezepte.dat: {e}"))?;
            }
        }
    }

    bls_foods.sort_by(|a, b| a.code.as_bytes().cmp(b.code.as_bytes()));
    save_bls(&resolve_data_file(data_dir, "bls.dat"), units, bls_foods)?;
    Ok((imported_count, recipes_updated))
}

fn base64_encode(bytes: &[u8]) -> String {
    const TBL: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(bytes.len().div_ceil(3) * 4);
    for chunk in bytes.chunks(3) {
        let b0 = chunk[0] as u32;
        let b1 = if chunk.len() > 1 { chunk[1] as u32 } else { 0 };
        let b2 = if chunk.len() > 2 { chunk[2] as u32 } else { 0 };
        let n = (b0 << 16) | (b1 << 8) | b2;
        out.push(TBL[((n >> 18) & 0x3F) as usize] as char);
        out.push(TBL[((n >> 12) & 0x3F) as usize] as char);
        out.push(if chunk.len() > 1 { TBL[((n >> 6) & 0x3F) as usize] as char } else { '=' });
        out.push(if chunk.len() > 2 { TBL[(n & 0x3F) as usize] as char } else { '=' });
    }
    out
}

/// Searches <data_dir>/bilder/*.jpg matching code (TLM_bild__FormCreate) and returns (filename, data_url).
pub fn find_food_picture_data_url(data_dir: &Path, code: &str) -> Result<Option<(String, String)>, String> {
    let c_up = code.trim().to_uppercase();
    if c_up.is_empty() {
        return Ok(None);
    }
    let Some(bilder) = resolve_data_dir(data_dir, "bilder") else {
        return Ok(None);
    };
    let rd = fs::read_dir(&bilder).map_err(|e| format!("Failed reading bilder folder: {e}"))?;
    let mut matches: Vec<(String, std::path::PathBuf)> = Vec::new();
    for ent in rd.flatten() {
        let p = ent.path();
        if !p.is_file() {
            continue;
        }
        let ext = p.extension().and_then(|e| e.to_str()).unwrap_or("").to_ascii_lowercase();
        if ext != "jpg" && ext != "jpeg" {
            continue;
        }
        let fname = ent.file_name().to_string_lossy().to_string();
        if fname.to_uppercase().contains(&c_up) {
            matches.push((fname, p));
        }
    }
    matches.sort_by(|a, b| a.0.cmp(&b.0));
    if let Some((fname, p)) = matches.into_iter().next() {
        let raw = fs::read(&p).map_err(|e| format!("Failed reading {}: {e}", p.display()))?;
        return Ok(Some((fname, format!("data:image/jpeg;base64,{}", base64_encode(&raw)))));
    }
    Ok(None)
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RetentionScheme {
    pub id: String,
    pub group_label: String,
    pub name: String,
    pub yield_ratio: f32,
    pub factors: Vec<f32>,
}

pub fn parse_retention_schemes(path: &Path) -> Result<Vec<RetentionScheme>, String> {
    let raw = fs::read(path).map_err(|e| format!("Failed reading Naehrstoff_Erhaltung.dat: {e}"))?;
    let text = decode_cp1252(&raw);
    let lines: Vec<&str> = text.lines().collect();
    if lines.len() < 4 {
        return Err("Naehrstoff_Erhaltung.dat too short".into());
    }
    let grp_cols: Vec<&str> = lines[0].split('\t').collect();
    let name_cols: Vec<&str> = lines[1].split('\t').collect();
    let yield_cols: Vec<&str> = lines[2].split('\t').collect();
    let mut cur_grp = String::new();
    let mut schemes = Vec::with_capacity(15);
    for ci in 2..17 {
        let g = grp_cols.get(ci).map(|s| s.trim()).unwrap_or("");
        if !g.is_empty() {
            cur_grp = g.to_string();
        }
        let nm = name_cols.get(ci).map(|s| s.trim()).unwrap_or("").to_string();
        let yr = yield_cols
            .get(ci)
            .and_then(|s| s.trim().replace(',', ".").parse::<f32>().ok())
            .filter(|&v| v > 0.0)
            .unwrap_or(1.0);
        schemes.push(RetentionScheme {
            id: format!("NE{:02}", ci - 1),
            group_label: cur_grp.clone(),
            name: nm,
            yield_ratio: yr,
            factors: vec![1.0; NUM_NUTRIENTS],
        });
    }
    for (row_idx, line) in lines.iter().skip(3).take(NUM_NUTRIENTS).enumerate() {
        let cols: Vec<&str> = line.split('\t').collect();
        for (si, sch) in schemes.iter_mut().enumerate() {
            if let Some(v) = cols.get(si + 2).and_then(|s| s.trim().replace(',', ".").parse::<f32>().ok()) {
                sch.factors[row_idx] = v;
            }
        }
    }
    Ok(schemes)
}

pub fn compute_recipe_nutrients(
    ingredients: &[RecipeIngredient],
    by_code: &HashMap<String, usize>,
    foods: &[FoodRecord],
    yield_ratio: f32,
    retention_factors: &[f32],
) -> Vec<f32> {
    let total_raw: f32 = ingredients
        .iter()
        .filter(|i| i.grams.is_finite() && i.grams > 0.0)
        .map(|i| i.grams as f64)
        .sum::<f64>() as f32;
    if !total_raw.is_finite() || total_raw <= 0.0 {
        return vec![-1.16955e-7; NUM_NUTRIENTS];
    }
    let yr = if yield_ratio.is_finite() && yield_ratio > 0.0 { yield_ratio } else { 1.0 };
    let mut acc = vec![0.0_f32; NUM_NUTRIENTS];
    let mut seen = vec![false; NUM_NUTRIENTS];
    for ing in ingredients {
        let g = ing.grams;
        if !g.is_finite() || g <= 0.0 {
            continue;
        }
        if let Some(&fidx) = by_code.get(&ing.code) {
            for (k, &v) in foods[fidx].nutrients.iter().enumerate() {
                if v >= 0.0 && v.is_finite() {
                    acc[k] = ((v as f64 / 100.0) * (g as f64) + (acc[k] as f64)) as f32;
                    seen[k] = true;
                }
            }
        }
    }
    let mut out = vec![0.0_f32; NUM_NUTRIENTS];
    for k in 0..NUM_NUTRIENTS {
        if k == 1 {
            continue;
        }
        if !seen[k] {
            out[k] = -1.16955e-7;
        } else {
            let rf = retention_factors
                .get(k)
                .copied()
                .filter(|v| v.is_finite() && *v > 0.0)
                .unwrap_or(1.0);
            let pre = ((acc[k] as f64 * 100.0) / (total_raw as f64 * yr as f64)) as f32;
            out[k] = (pre as f64 * rf as f64) as f32;
        }
    }
    // Native TRezepte (0x50b8df..0x50b937 / 0x50d3xx): Water derived from mass balance over dry/volatile components
    let dry_mass: f32 = [2, 3, 4, 5, 6, 7, 8, 54]
        .iter()
        .filter(|&&idx| seen[idx] && out[idx] > 0.0)
        .map(|&idx| out[idx])
        .sum();
    out[1] = (100.0 - dry_mass).max(0.0);
    out
}

pub fn save_rezepte(path: &Path, recipes: &[RecipeEntry]) -> Result<(), String> {
    let mut out = String::new();
    for rec in recipes {
        let raw_sum: f32 = rec.ingredients.iter().map(|i| i.grams.max(0.0)).sum();
        let header_g = if rec.yield_grams > 0.0 { rec.yield_grams } else { raw_sum };
        out.push_str(&format!("{:.2}\t{}\t{}\r\nZusammensetzung:\r\n", header_g, rec.code, rec.name));
        for ing in &rec.ingredients {
            if ing.notes.trim().is_empty() {
                out.push_str(&format!("{}\t{}\t{}\r\n", ing.grams, ing.code, ing.name));
            } else {
                out.push_str(&format!("{}\t{}\t{}\t{}\r\n", ing.grams, ing.code, ing.name, ing.notes.trim()));
            }
        }
        out.push_str("0\r\n");
        if !rec.notes.trim().is_empty() {
            for nl in rec.notes.lines() {
                out.push_str(&format!("{}\r\n", nl.trim_end()));
            }
        }
        out.push_str("///\r\n");
    }
    write_dat_with_backup(path, &encode_cp1252(&out), "rezepte.dat")
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AusbeuteEntry {
    pub code: String,
    pub name: String,
    pub yield_text: String,
    pub factor_texts: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecipeWorkspaceItem {
    pub code: String,
    pub name: String,
    pub yield_grams: f32,
    pub ingredients: Vec<RecipeIngredient>,
    pub notes: String,
    pub yield_text: String,
    pub factor_texts: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecipeWorkspaceData {
    pub items: Vec<RecipeWorkspaceItem>,
    pub food_energy_kj: HashMap<String, f32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecalculateRecipesResult {
    pub has_errors: bool,
    pub error_count: usize,
    pub error_text: String,
    pub updated_recipes: usize,
    pub vergleich_written: bool,
}

fn parse_ausbeute_factor(s: &str) -> f32 {
    let t = s.trim().replace(',', ".");
    if t.is_empty() {
        return 1.0;
    }
    match t.parse::<f32>() {
        Ok(v) if v.is_finite() && v > 0.0 => v,
        _ => 1.0,
    }
}

pub fn parse_ausbeute(path: &Path) -> Result<HashMap<String, AusbeuteEntry>, String> {
    if !path.exists() {
        return Ok(HashMap::new());
    }
    let raw = fs::read(path).map_err(|e| format!("Failed reading ausbeute.dat: {e}"))?;
    let text = decode_cp1252(&raw);
    let mut map = HashMap::new();
    for line in text.lines() {
        if line.trim().is_empty() {
            continue;
        }
        let cols: Vec<&str> = line.split('\t').collect();
        let code = cols.first().map(|s| s.trim()).unwrap_or("").to_string();
        if code.is_empty() {
            continue;
        }
        let name = cols.get(1).map(|s| s.trim_end()).unwrap_or("").to_string();
        let yield_text = cols.get(2).map(|s| s.trim().replace(',', ".")).unwrap_or_default();
        let factor_texts: Vec<String> = (0..NUM_NUTRIENTS)
            .map(|k| cols.get(3 + k).map(|s| s.trim().replace(',', ".")).unwrap_or_default())
            .collect();
        map.insert(
            code.clone(),
            AusbeuteEntry {
                code,
                name,
                yield_text,
                factor_texts,
            },
        );
    }
    Ok(map)
}

pub fn save_ausbeute(path: &Path, entries: &[AusbeuteEntry]) -> Result<(), String> {
    let mut out = String::new();
    for e in entries {
        let code = e.code.replace(['\r', '\n', '\t'], " ").trim().to_string();
        if code.is_empty() {
            continue;
        }
        let name = e.name.replace(['\r', '\n', '\t'], " ").trim_end().to_string();
        let ytxt = e.yield_text.replace(['\r', '\n', '\t'], "").trim().replace(',', ".");
        out.push_str(&format!("{code}\t{name}\t{ytxt}\t"));
        for k in 0..NUM_NUTRIENTS {
            let f = e
                .factor_texts
                .get(k)
                .map(|s| s.replace(['\r', '\n', '\t'], "").trim().replace(',', "."))
                .unwrap_or_default();
            out.push_str(&f);
            out.push('\t');
        }
        out.push_str("\r\n");
    }
    write_dat_with_backup(path, &encode_cp1252(&out), "ausbeute.dat")
}

pub fn build_recipe_workspace(
    data_dir: &Path,
    foods: &[FoodRecord],
    recipes: &HashMap<String, RecipeEntry>,
) -> Result<RecipeWorkspaceData, String> {
    let aus_map = parse_ausbeute(&resolve_data_file(data_dir, "ausbeute.dat"))?;
    let mut items = Vec::new();
    // Native TRezepte__FormCreate (0x50a590): '_' recipes first, then 'X'/'Y' recipes in bls.dat order
    for group in ['_', 'X', 'Y'] {
        for f in foods {
            if !f.code.starts_with(group) {
                continue;
            }
            let rec = recipes.get(&f.code);
            let aus = aus_map.get(&f.code);
            items.push(RecipeWorkspaceItem {
                code: f.code.clone(),
                name: f.name.clone(),
                yield_grams: rec.map(|r| r.yield_grams).unwrap_or(f.default_portion_g),
                ingredients: rec.map(|r| r.ingredients.clone()).unwrap_or_default(),
                notes: rec.map(|r| r.notes.clone()).unwrap_or_default(),
                yield_text: aus.map(|a| a.yield_text.clone()).unwrap_or_default(),
                factor_texts: aus
                    .map(|a| a.factor_texts.clone())
                    .unwrap_or_else(|| vec![String::new(); NUM_NUTRIENTS]),
            });
        }
    }
    let food_energy_kj: HashMap<String, f32> = foods
        .iter()
        .map(|f| {
            let kj = f.nutrients.first().copied().filter(|&v| v >= 0.0 && v.is_finite()).unwrap_or(0.0);
            (f.code.clone(), kj)
        })
        .collect();
    Ok(RecipeWorkspaceData { items, food_energy_kj })
}

fn format_rezepte_block(rec: &RecipeEntry, raw_sum: f32) -> String {
    let mut blk = format!(
        "{:.2}\t{}\t{}\r\nZusammensetzung:\r\n",
        raw_sum,
        rec.code,
        rec.name.replace(['\r', '\n', '\t'], " ").trim_end()
    );
    for ing in &rec.ingredients {
        let cname = ing.name.replace(['\r', '\n', '\t'], " ");
        let cnotes = ing.notes.replace(['\r', '\n', '\t'], " ").trim().to_string();
        if cnotes.is_empty() {
            blk.push_str(&format!("{}\t{}\t{}\t\r\n", ing.grams, ing.code, cname));
        } else {
            blk.push_str(&format!("{}\t{}\t{}\t{}\r\n", ing.grams, ing.code, cname, cnotes));
        }
    }
    if !rec.notes.trim().is_empty() {
        blk.push_str("0\r\n");
        for nl in rec.notes.lines() {
            blk.push_str(&format!("{}\r\n", nl.trim_end()));
        }
        blk.push_str("///");
    }
    blk
}

/// Replaces or deletes a single recipe block inside raw `rezepte.dat` text, preserving all other recipes verbatim.
fn update_rezepte_block_text(existing_text: &str, target_code: &str, replacement: Option<&str>) -> String {
    let mut blocks: Vec<String> = Vec::new();
    let mut cur_lines: Vec<String> = Vec::new();
    let mut cur_code = String::new();
    let mut in_block = false;
    let mut blank_run = 0_usize;

    let flush_block = |blocks: &mut Vec<String>, lines: &mut Vec<String>, code: &mut String, replaced: &mut bool| {
        while lines.last().is_some_and(|l| l.trim().is_empty()) {
            lines.pop();
        }
        if lines.is_empty() {
            code.clear();
            return;
        }
        if *code == target_code {
            *replaced = true;
            if let Some(rep) = replacement {
                blocks.push(rep.trim_end_matches(&['\r', '\n'][..]).to_string());
            }
        } else {
            blocks.push(lines.join("\r\n"));
        }
        lines.clear();
        code.clear();
    };

    let mut replaced = false;
    for raw_line in existing_text.lines() {
        let line = raw_line.trim_end_matches('\r');
        let t = line.trim();
        if t == "///" || t == "---" || t == "***" {
            if in_block {
                cur_lines.push(line.to_string());
                flush_block(&mut blocks, &mut cur_lines, &mut cur_code, &mut replaced);
                in_block = false;
            }
            blank_run = 0;
            continue;
        }
        if t.is_empty() {
            if in_block {
                blank_run += 1;
                cur_lines.push(String::new());
                if blank_run >= 2 {
                    flush_block(&mut blocks, &mut cur_lines, &mut cur_code, &mut replaced);
                    in_block = false;
                }
            }
            continue;
        }
        blank_run = 0;
        let cols: Vec<&str> = line.split('\t').collect();
        let looks_like_header = cols.len() >= 3
            && !t.starts_with("Zusammensetzung")
            && !t.starts_with("Composition")
            && cols
                .get(1)
                .and_then(|s| s.trim().chars().next())
                .is_some_and(|c| c == '_' || c == 'X' || c == 'Y');
        if in_block && looks_like_header && cur_lines.len() >= 2 {
            flush_block(&mut blocks, &mut cur_lines, &mut cur_code, &mut replaced);
            in_block = false;
        }
        if !in_block {
            cur_code = cols.get(1).map(|s| s.trim().to_string()).unwrap_or_default();
            in_block = true;
        }
        cur_lines.push(line.to_string());
    }
    if in_block {
        flush_block(&mut blocks, &mut cur_lines, &mut cur_code, &mut replaced);
    }
    if !replaced {
        if let Some(rep) = replacement {
            blocks.push(rep.trim_end_matches(&['\r', '\n'][..]).to_string());
        }
    }
    if blocks.is_empty() {
        String::new()
    } else {
        format!("{}\r\n\r\n", blocks.join("\r\n\r\n\r\n"))
    }
}

/// Native `TRezepte__BitBtn1Click` (`0x50add0`): preserves existing `default_portion_g`, `portions`, `synonyms`,
/// saves `rezepte.dat` (`+ .bak`), `ausbeute.dat` (`+ .bak`), and updates only `nutrients` in `bls.dat` (`+ .bak`)
/// with rollback if saving `bls.dat` fails.
#[allow(clippy::too_many_arguments)]
pub fn save_changed_recipe_to_disk(
    data_dir: &Path,
    units: &HashMap<u8, String>,
    foods: &mut Vec<FoodRecord>,
    by_code: &mut HashMap<String, usize>,
    recipes: &mut HashMap<String, RecipeEntry>,
    recipe: RecipeEntry,
    yield_text: &str,
    factor_texts: &[String],
) -> Result<Option<FoodRecord>, String> {
    const SP_101: &str = "It's not possible to integrate a recipe into a recipe or the amount of the recipe is more than 10000 g.";

    let active: Vec<RecipeIngredient> = recipe
        .ingredients
        .iter()
        .filter(|i| i.grams.is_finite() && i.grams > 0.0 && !i.code.trim().is_empty())
        .cloned()
        .collect();
    if active
        .iter()
        .any(|i| i.code.starts_with('_') || i.code.starts_with('X') || i.code.starts_with('Y'))
    {
        return Err(SP_101.to_string());
    }
    let total_raw: f32 = active.iter().map(|i| i.grams as f64).sum::<f64>() as f32;
    if total_raw > 99999.0 {
        return Err(SP_101.to_string());
    }

    let rez_path = resolve_data_file(data_dir, "rezepte.dat");
    let aus_path = resolve_data_file(data_dir, "ausbeute.dat");
    let orig_rez_bytes = if rez_path.exists() {
        Some(fs::read(&rez_path).map_err(|e| format!("Failed reading rezepte.dat: {e}"))?)
    } else {
        None
    };
    let orig_rez_text = orig_rez_bytes.as_deref().map(decode_cp1252).unwrap_or_default();
    let orig_aus_bytes = if aus_path.exists() {
        Some(fs::read(&aus_path).map_err(|e| format!("Failed reading ausbeute.dat: {e}"))?)
    } else {
        None
    };
    let mut aus_map = parse_ausbeute(&aus_path)?;

    // Native BitBtn1Click (0x50b090..0x50bde6): 0 active ingredients / total <= 0 omits recipe from rezepte.dat
    if active.is_empty() || !total_raw.is_finite() || total_raw <= 0.0 {
        let next_rez = update_rezepte_block_text(&orig_rez_text, &recipe.code, None);
        write_dat_with_backup(&rez_path, &encode_cp1252(&next_rez), "rezepte.dat")?;
        if aus_map.remove(&recipe.code).is_some() {
            let mut entries: Vec<AusbeuteEntry> = aus_map.into_values().collect();
            entries.sort_by(|a, b| a.code.as_bytes().cmp(b.code.as_bytes()));
            save_ausbeute(&aus_path, &entries)?;
        }
        recipes.remove(&recipe.code);
        return Ok(None);
    }

    let clean_recipe = RecipeEntry {
        code: recipe.code.trim().to_string(),
        name: recipe.name.trim_end().to_string(),
        yield_grams: total_raw,
        ingredients: active
            .iter()
            .map(|ing| {
                let cname = by_code
                    .get(&ing.code)
                    .and_then(|&idx| foods.get(idx))
                    .map(|f| f.name.clone())
                    .unwrap_or_else(|| ing.name.clone());
                RecipeIngredient {
                    grams: ing.grams,
                    code: ing.code.clone(),
                    name: cname,
                    notes: ing.notes.replace(['\r', '\n', '\t'], " ").trim().to_string(),
                }
            })
            .collect(),
        notes: recipe.notes.clone(),
    };

    let yr = parse_ausbeute_factor(yield_text);
    let clean_factors_txt: Vec<String> = (0..NUM_NUTRIENTS)
        .map(|k| {
            factor_texts
                .get(k)
                .map(|s| s.replace(['\r', '\n', '\t'], "").trim().replace(',', "."))
                .unwrap_or_default()
        })
        .collect();
    let factors: Vec<f32> = clean_factors_txt.iter().map(|s| parse_ausbeute_factor(s)).collect();
    let nutrients = compute_recipe_nutrients(&clean_recipe.ingredients, by_code, foods, yr, &factors);

    let mut next_foods = foods.clone();
    let updated_food = if let Some(&idx) = by_code.get(&clean_recipe.code) {
        next_foods[idx].nutrients = nutrients;
        next_foods[idx].clone()
    } else {
        let nf = FoodRecord {
            code: clean_recipe.code.clone(),
            name: clean_recipe.name.clone(),
            synonyms: String::new(),
            nutrients,
            default_portion_g: 0.0,
            portions: Vec::new(),
            kitchen_waste: 0.0,
            has_picture: false,
        };
        next_foods.push(nf.clone());
        next_foods.sort_by(|a, b| a.code.as_bytes().cmp(b.code.as_bytes()));
        nf
    };

    let block_str = format_rezepte_block(&clean_recipe, total_raw);
    let next_rez_text = update_rezepte_block_text(&orig_rez_text, &clean_recipe.code, Some(&block_str));
    write_dat_with_backup(&rez_path, &encode_cp1252(&next_rez_text), "rezepte.dat")?;

    let clean_y = yield_text.replace(['\r', '\n', '\t'], "").trim().replace(',', ".");
    let has_custom_aus = !clean_y.is_empty() || clean_factors_txt.iter().any(|s| !s.is_empty());
    let aus_changed = if has_custom_aus {
        aus_map.insert(
            clean_recipe.code.clone(),
            AusbeuteEntry {
                code: clean_recipe.code.clone(),
                name: clean_recipe.name.clone(),
                yield_text: clean_y,
                factor_texts: clean_factors_txt,
            },
        );
        true
    } else {
        aus_map.remove(&clean_recipe.code).is_some()
    };
    if aus_changed {
        let mut entries: Vec<AusbeuteEntry> = aus_map.into_values().collect();
        entries.sort_by(|a, b| a.code.as_bytes().cmp(b.code.as_bytes()));
        if let Err(err) = save_ausbeute(&aus_path, &entries) {
            match orig_rez_bytes {
                Some(prev) => {
                    clear_readonly_attr(&rez_path);
                    let _ = fs::write(&rez_path, prev);
                }
                None => {
                    let _ = fs::remove_file(&rez_path);
                }
            }
            return Err(err);
        }
    }

    if let Err(err) = save_bls(&resolve_data_file(data_dir, "bls.dat"), units, &next_foods) {
        match orig_rez_bytes {
            Some(prev) => {
                clear_readonly_attr(&rez_path);
                let _ = fs::write(&rez_path, prev);
            }
            None => {
                let _ = fs::remove_file(&rez_path);
            }
        }
        if aus_changed {
            match orig_aus_bytes {
                Some(prev) => {
                    clear_readonly_attr(&aus_path);
                    let _ = fs::write(&aus_path, prev);
                }
                None => {
                    let _ = fs::remove_file(&aus_path);
                }
            }
        }
        return Err(err);
    }

    *foods = next_foods;
    by_code.clear();
    for (i, f) in foods.iter().enumerate() {
        by_code.insert(f.code.clone(), i);
    }
    recipes.insert(clean_recipe.code.clone(), clean_recipe);
    Ok(Some(updated_food))
}

/// Native `TRezepte__Button4Click` (`0x50ced0`): recalculates all recipes in `rezepte.dat` using current
/// `bls.dat` + `ausbeute.dat` (preserving `default_portion_g`, `portions`, `synonyms`), writes `rezfehler.txt`,
/// saves `bls.dat` (`+ .bak`), and writes `vergleich.txt` if `gesamter_bls.fta` exists.
pub fn recalculate_all_recipes_to_disk(
    data_dir: &Path,
    units: &HashMap<u8, String>,
    meta: &[NutrientMeta],
    foods: &mut Vec<FoodRecord>,
    by_code: &HashMap<String, usize>,
    display_indices: &[usize],
) -> Result<RecalculateRecipesResult, String> {
    let rez_path = resolve_data_file(data_dir, "rezepte.dat");
    if !rez_path.exists() {
        return Err("rezepte.dat not found in dataset folder.".to_string());
    }
    let recipes_map = parse_rezepte(&rez_path)?;
    let aus_map = parse_ausbeute(&resolve_data_file(data_dir, "ausbeute.dat"))?;

    let mut codes: Vec<String> = recipes_map.keys().cloned().collect();
    codes.sort();

    let mut errors: Vec<String> = Vec::new();
    let mut next_foods = foods.clone();
    let mut updated_recipes = 0_usize;

    for code in &codes {
        let rec = &recipes_map[code];
        let mut ing_sum = 0.0_f64;
        for ing in &rec.ingredients {
            if ing.grams.is_finite() && ing.grams > 0.0 && by_code.contains_key(&ing.code) {
                ing_sum += ing.grams as f64;
            }
        }
        // Native 0x50d185 (_DAT_0050de88 = 4.05 g)
        if (ing_sum - rec.yield_grams as f64).abs() > 4.05 {
            let diff = (ing_sum - rec.yield_grams as f64).abs();
            errors.push(format!(
                "Weight of recipe not identical with weights of food in recipe: {} {:.2} g",
                rec.name, diff
            ));
        }

        if let Some(&fidx) = by_code.get(code) {
            let (yr, factors) = if let Some(aus) = aus_map.get(code) {
                (
                    parse_ausbeute_factor(&aus.yield_text),
                    aus.factor_texts.iter().map(|s| parse_ausbeute_factor(s)).collect(),
                )
            } else {
                (1.0, vec![1.0; NUM_NUTRIENTS])
            };
            let new_nuts = compute_recipe_nutrients(&rec.ingredients, by_code, foods, yr, &factors);
            next_foods[fidx].nutrients = new_nuts;
            updated_recipes += 1;
        }
    }

    // Native 0x50d6e8: '_' foods in bls.dat lacking documentation in rezepte.dat
    for f in foods.iter() {
        if f.code.starts_with('_') && !recipes_map.contains_key(&f.code) {
            errors.push(format!("No documentation for recipe in rezepte.dat: {}", f.name));
        }
    }

    // Native 0x50d81b..0x50d8a0: '_' ingredient inside rezepte.dat missing from bls.dat
    for code in &codes {
        for ing in &recipes_map[code].ingredients {
            if ing.code.starts_with('_') && !by_code.contains_key(&ing.code) {
                errors.push(format!("No food in food database for the following recipe: {}", ing.name));
            }
        }
    }

    save_bls(&resolve_data_file(data_dir, "bls.dat"), units, &next_foods)?;

    let error_text = if errors.is_empty() {
        String::new()
    } else {
        format!("{}\r\n", errors.join("\r\n"))
    };
    let rezfehler_path = resolve_data_file(data_dir, "rezfehler.txt");
    clear_readonly_attr(&rezfehler_path);
    fs::write(&rezfehler_path, encode_cp1252(&error_text))
        .map_err(|e| format!("Failed writing rezfehler.txt: {e}"))?;

    let mut vergleich_written = false;
    let fta_path = resolve_data_file(data_dir, "gesamter_bls.fta");
    if fta_path.exists() {
        if let Ok(fta_foods) = parse_bls(&fta_path, units) {
            let idx_order: Vec<usize> = if display_indices.is_empty() {
                (0..NUM_NUTRIENTS)
                    .filter(|&i| meta.get(i).is_some_and(|m| !m.name.trim().is_empty()))
                    .collect()
            } else {
                display_indices.to_vec()
            };
            let mut vout = String::from("BLS\tFoods\t");
            for &ni in &idx_order {
                let nname = meta.get(ni).map(|m| m.name.as_str()).unwrap_or("");
                vout.push_str(&format!("{nname}\tneu\t"));
            }
            vout.push_str("\r\n");

            for fta in &fta_foods {
                let Some(&bidx) = by_code.get(&fta.code) else { continue; };
                let bls = &next_foods[bidx];
                vout.push_str(&format!("{}\t{}\t", fta.code, fta.name));
                for &ni in &idx_order {
                    let fv = fta.nutrients.get(ni).copied().unwrap_or(-1.16955e-7);
                    let bv = bls.nutrients.get(ni).copied().unwrap_or(-1.16955e-7);
                    let pct_diff = if fv > 1e-5 {
                        ((fv as f64 - bv as f64).abs() * 100.0) / fv as f64
                    } else {
                        0.0
                    };
                    if pct_diff > 1.0 {
                        vout.push_str(&format!("{fv:.3}\t{bv:.3}\t"));
                    } else {
                        vout.push_str(&format!("{fv:.3}\t\t"));
                    }
                }
                vout.push_str("\r\n");
            }
            let vpath = resolve_data_file(data_dir, "vergleich.txt");
            clear_readonly_attr(&vpath);
            fs::write(&vpath, encode_cp1252(&vout))
                .map_err(|e| format!("Failed writing vergleich.txt: {e}"))?;
            vergleich_written = true;
        }
    }

    *foods = next_foods;
    Ok(RecalculateRecipesResult {
        has_errors: !errors.is_empty(),
        error_count: errors.len(),
        error_text,
        updated_recipes,
        vergleich_written,
    })
}

/// Native `FUN_0048e7fc`: generates `_NNMM00`..`_NNMM99` from the first two CP-1252 bytes (`b - 0x40`),
/// avoiding collisions against `existing_codes`.
pub fn generate_native_recipe_code(
    name: &str,
    existing_codes: &std::collections::HashSet<&str>,
) -> Result<String, String> {
    let bytes = encode_cp1252(name);
    let b0 = bytes.first().copied().unwrap_or(b'A');
    let b1 = bytes.get(1).copied().unwrap_or(b0);
    let idx = |b: u8| -> i32 { (b as i32 - 0x40).clamp(0, 99) };
    let prefix = format!("_{:02}{:02}", idx(b0), idx(b1));
    for suffix in 0..=99_u32 {
        let candidate = format!("{prefix}{suffix:02}");
        if !existing_codes.contains(candidate.as_str()) {
            return Ok(candidate);
        }
    }
    Err("Please make sure that the first two letters of a recipe are not always the same!".to_string())
}

/// Native `TMain__Rezepthinzufgen1Click` (`0x562106..0x562218`): weighted average per 100 g across all 224
/// nutrients including `Water` (`k=1`) without cooking retention/evaporation, preserving `-1.16955e-7` sentinel.
pub fn compute_direct_recipe_nutrients(
    ingredients: &[RecipeIngredient],
    by_code: &HashMap<String, usize>,
    foods: &[FoodRecord],
    total_grams: f32,
) -> Vec<f32> {
    if !total_grams.is_finite() || total_grams <= 0.0 {
        return vec![-1.16955e-7; NUM_NUTRIENTS];
    }
    let mut acc = vec![0.0_f32; NUM_NUTRIENTS];
    let mut seen = vec![false; NUM_NUTRIENTS];
    for ing in ingredients {
        let g = ing.grams;
        if !g.is_finite() || g <= 0.0 {
            continue;
        }
        if let Some(&fidx) = by_code.get(&ing.code) {
            for (k, &v) in foods[fidx].nutrients.iter().enumerate() {
                if v >= 0.0 && v.is_finite() {
                    acc[k] = ((v as f64 / 100.0) * (g as f64) + (acc[k] as f64)) as f32;
                    seen[k] = true;
                }
            }
        }
    }
    let mut out = vec![-1.16955e-7_f32; NUM_NUTRIENTS];
    for k in 0..NUM_NUTRIENTS {
        if seen[k] {
            out[k] = ((acc[k] as f64 * 100.0) / (total_grams as f64)) as f32;
        }
    }
    out
}

/// Native `TMain__Rezepthinzufgen1Click` (`0x5619e0`): saves current food record directly to `rezepte.dat`
/// (`+ rezepte.bak`) and sorted `bls.dat` (`+ bls.bak`) with `default_portion_g = 0.0`.
pub fn save_record_as_recipe_to_disk(
    data_dir: &Path,
    units: &HashMap<u8, String>,
    foods: &mut Vec<FoodRecord>,
    by_code: &mut HashMap<String, usize>,
    recipes: &mut HashMap<String, RecipeEntry>,
    name: &str,
    ingredients: &[RecipeIngredient],
) -> Result<FoodRecord, String> {
    const MAX_BLS_FOODS: usize = 29_998;
    const SP_101: &str = "It's not possible to integrate a recipe into a recipe or the amount of the recipe is more than 10000 g.";
    const SP_498: &str = "Recipe is already in with the same name in the dabase! Please change the name.";

    let active: Vec<RecipeIngredient> = ingredients
        .iter()
        .filter(|i| i.grams.is_finite() && i.grams > 0.0 && !i.code.trim().is_empty())
        .cloned()
        .collect();
    if active.is_empty() {
        return Err("The current food record contains no foods.".to_string());
    }
    if active
        .iter()
        .any(|i| i.code.starts_with('_') || i.code.starts_with('X') || i.code.starts_with('Y'))
    {
        return Err(SP_101.to_string());
    }
    let total_grams: f32 = active.iter().map(|i| i.grams as f64).sum::<f64>() as f32;
    if !total_grams.is_finite() || total_grams <= 0.0 {
        return Err("The current food record contains no foods.".to_string());
    }
    if total_grams > 99999.0 {
        return Err(SP_101.to_string());
    }

    let sanitized_name = name.replace(['\r', '\n', '\t'], " ");
    let truncated: String = sanitized_name.trim().chars().take(60).collect();
    if truncated.is_empty() {
        return Err("Recipe name is empty.".to_string());
    }
    if foods
        .iter()
        .any(|f| f.code.starts_with('_') && f.name.trim_end() == truncated)
    {
        return Err(SP_498.to_string());
    }
    if foods.len() >= MAX_BLS_FOODS {
        return Err("Food database limit reached (29998 records).".to_string());
    }

    let mut clean_ingredients = Vec::with_capacity(active.len());
    for ing in &active {
        let Some(&fidx) = by_code.get(&ing.code) else { continue; };
        let clean_name = foods[fidx].name.replace(['\r', '\n', '\t'], " ");
        let clean_notes = ing.notes.replace(['\r', '\n', '\t'], " ").trim().to_string();
        clean_ingredients.push(RecipeIngredient {
            grams: ing.grams,
            code: ing.code.clone(),
            name: clean_name,
            notes: clean_notes,
        });
    }
    if clean_ingredients.is_empty() {
        return Err("The current food record contains no valid database foods.".to_string());
    }

    let existing_codes: std::collections::HashSet<&str> = foods
        .iter()
        .map(|f| f.code.as_str())
        .chain(recipes.keys().map(|k| k.as_str()))
        .collect();
    let code = generate_native_recipe_code(&truncated, &existing_codes)?;
    let nutrients = compute_direct_recipe_nutrients(&clean_ingredients, by_code, foods, total_grams);

    let rez_path = resolve_data_file(data_dir, "rezepte.dat");
    let orig_rez_bytes = if rez_path.exists() {
        Some(fs::read(&rez_path).map_err(|e| format!("Failed reading rezepte.dat: {e}"))?)
    } else {
        None
    };
    let mut rez_out = orig_rez_bytes.as_deref().map(decode_cp1252).unwrap_or_default();
    if !rez_out.is_empty() {
        let trimmed = rez_out.trim_end_matches(&['\r', '\n'][..]);
        rez_out = format!("{trimmed}\r\n\r\n\r\n");
    }
    rez_out.push_str(&format!("{total_grams:.2}\t{code}\t{truncated}\r\nZusammensetzung:\r\n"));
    for ing in &clean_ingredients {
        if ing.notes.is_empty() {
            rez_out.push_str(&format!("{}\t{}\t{}\t\r\n", ing.grams, ing.code, ing.name));
        } else {
            rez_out.push_str(&format!("{}\t{}\t{}\t{}\r\n", ing.grams, ing.code, ing.name, ing.notes));
        }
    }
    rez_out.push_str("\r\n");
    write_dat_with_backup(&rez_path, &encode_cp1252(&rez_out), "rezepte.dat")?;

    let rec_food = FoodRecord {
        code: code.clone(),
        name: truncated.clone(),
        synonyms: String::new(),
        nutrients,
        default_portion_g: 0.0,
        portions: Vec::new(),
        kitchen_waste: 0.0,
        has_picture: false,
    };

    let mut next_foods = foods.clone();
    next_foods.push(rec_food.clone());
    next_foods.sort_by(|a, b| a.code.as_bytes().cmp(b.code.as_bytes()));
    if let Err(err) = save_bls(&resolve_data_file(data_dir, "bls.dat"), units, &next_foods) {
        match orig_rez_bytes {
            Some(prev) => {
                clear_readonly_attr(&rez_path);
                let _ = fs::write(&rez_path, prev);
            }
            None => {
                let _ = fs::remove_file(&rez_path);
            }
        }
        return Err(err);
    }

    *foods = next_foods;
    by_code.clear();
    for (i, f) in foods.iter().enumerate() {
        by_code.insert(f.code.clone(), i);
    }
    recipes.insert(
        code.clone(),
        RecipeEntry {
            code,
            name: truncated,
            yield_grams: total_grams,
            ingredients: clean_ingredients,
            notes: String::new(),
        },
    );

    Ok(rec_food)
}

fn parse_sprache_raw_units(sprache_path: &Path) -> Vec<String> {
    let Ok(raw) = fs::read(sprache_path) else {
        return Vec::new();
    };
    let text = decode_cp1252(&raw);
    let lines: Vec<&str> = text.lines().collect();
    if lines.len() < NUM_NUTRIENTS * 5 {
        return Vec::new();
    }
    (0..NUM_NUTRIENTS).map(|k| lines[k * 5 + 2].to_string()).collect()
}

/// Native `FUN_004891a4(12, 3, val)` + `FUN_00489714`: fixed 3-decimal half-away-from-zero with `,` decimal separator,
/// padded left with spaces to min width 13.
fn format_native_12_3(val: f32) -> String {
    let clean = if val.is_finite() && val != 0.0 { val } else { 0.0 };
    let scaled = ((clean as f64) * 1000.0).round();
    let abs_milli = scaled.abs() as u64;
    let int_part = abs_milli / 1000;
    let frac_part = abs_milli % 1000;
    let sign = if scaled < 0.0 && abs_milli > 0 { "-" } else { "" };
    let s = format!("{sign}{int_part},{frac_part:03}");
    if s.len() <= 12 {
        format!("{s:>13}")
    } else {
        s
    }
}

fn sanitize_tsv_cell(s: &str) -> String {
    s.replace(['\t', '\r', '\n'], " ")
}

/// Native `TMain__Lebensmittelausgeben1Click` (`0x562320`): exports CP-1252 CRLF `lebensmittel.txt`
/// with 3 header lines (title, column names with `Synonyms` & `Kitchen waste`/`Standard portion:`,
/// raw `sprache.dat` units row starting with `kJ`) and fixed 245-column rows (including 8 `(grams, ucode)` slots).
pub fn export_foods_txt(
    path: &Path,
    foods: &[FoodRecord],
    meta: &[NutrientMeta],
    units: &HashMap<u8, String>,
    sprache_path: Option<&Path>,
) -> Result<(), String> {
    let raw_units = sprache_path.map(parse_sprache_raw_units).unwrap_or_default();
    let rev_units = build_reverse_unit_map(units);
    let mut out = String::with_capacity(foods.len() * 1024 + 4096);

    // Line 1: sp[105]
    out.push_str("Tabulated listing of all foods\r\n");

    // Line 2: Code, Foods (sp[106]), Synonyms (sp[499]), 224 short_name, Kitchen waste (sp[158]), Standard portion: (sp[157])
    out.push_str("Code\tFoods\tSynonyms\t");
    for k in 0..NUM_NUTRIENTS {
        if let Some(m) = meta.get(k) {
            out.push_str(&sanitize_tsv_cell(&m.short_name));
        }
        out.push('\t');
    }
    out.push_str("Kitchen waste\tStandard portion:\r\n");

    // Line 3: 3 blank cols + hardcoded 'kJ' + raw sprache.dat units[1..223]
    out.push_str("\t\t\tkJ\t");
    for k in 1..NUM_NUTRIENTS {
        let u = raw_units
            .get(k)
            .map(String::as_str)
            .unwrap_or_else(|| meta.get(k).map(|m| m.unit.as_str()).unwrap_or(""));
        out.push_str(&sanitize_tsv_cell(u));
        out.push('\t');
    }
    out.push_str("\r\n");

    for f in foods {
        let mut row_line = String::with_capacity(1024);
        row_line.push_str(&sanitize_tsv_cell(&f.code));
        row_line.push('\t');
        row_line.push_str(&sanitize_tsv_cell(&f.name));
        row_line.push('\t');
        row_line.push_str(&sanitize_tsv_cell(&f.synonyms));
        row_line.push('\t');

        for k in 0..NUM_NUTRIENTS {
            let v = f.nutrients.get(k).copied().unwrap_or(-1.16955e-7);
            if v.is_finite() && v >= 0.0 {
                row_line.push_str(&format_native_12_3(v));
            }
            row_line.push('\t');
        }

        row_line.push_str(&format_native_12_3(if f.kitchen_waste.is_finite() { f.kitchen_waste } else { 0.0 }));
        row_line.push('\t');
        row_line.push_str(&format_native_12_3(if f.default_portion_g.is_finite() { f.default_portion_g } else { 0.0 }));
        row_line.push('\t');

        let mut slot_pairs = [(0.0_f32, 0_u8); 8];
        for (idx, (grams, uc)) in f
            .portions
            .iter()
            .filter_map(|opt| {
                if !opt.grams.is_finite() || opt.grams <= 0.0 {
                    return None;
                }
                let uc = opt
                    .unit_code
                    .filter(|&c| c > 0)
                    .or_else(|| resolve_portion_unit_code(&rev_units, &opt.label))?;
                Some((opt.grams, uc))
            })
            .take(8)
            .enumerate()
        {
            slot_pairs[idx] = (grams, uc);
        }
        for (pg, uc) in slot_pairs {
            row_line.push_str(&format_native_12_3(pg));
            row_line.push('\t');
            row_line.push_str(&uc.to_string());
            row_line.push('\t');
        }
        // Native FUN_00489714 replaces every '.' in the concatenated export row with DecimalSeparator (',').
        out.push_str(&row_line.replace('.', ","));
        out.push_str("\r\n");
    }

    clear_readonly_attr(path);
    fs::write(path, encode_cp1252(&out)).map_err(|e| format!("Failed exporting lebensmittel.txt: {e}"))
}

const SP_275_IMPORT_STRUCT: &str =
    "File lebensmittel.txt can not be imported. Probably the structure of the file (variable names,..) has been changed.";

fn unquote_excel_cell(s: &str) -> String {
    let t = s.trim_end_matches('\r');
    if t.len() >= 2 && t.starts_with('"') && t.ends_with('"') {
        t[1..t.len() - 1].replace("\"\"", "\"")
    } else {
        t.to_string()
    }
}

fn parse_txt_f32(raw: Option<&&str>) -> Option<f32> {
    let cell = unquote_excel_cell(raw.copied().unwrap_or(""));
    let cleaned = cell.trim().replace(',', ".");
    if cleaned.is_empty() {
        return None;
    }
    cleaned.parse::<f32>().ok().filter(|v| v.is_finite())
}

fn build_expected_export_header(meta: &[NutrientMeta]) -> String {
    let mut exp = String::from("Code\tFoods\tSynonyms\t");
    for k in 0..NUM_NUTRIENTS {
        if let Some(m) = meta.get(k) {
            exp.push_str(&sanitize_tsv_cell(&m.short_name));
        }
        exp.push('\t');
    }
    exp.push_str("Kitchen waste\tStandard portion:");
    let mut out = exp.trim_end_matches('\t').to_string();
    out.push('\t');
    out
}

fn normalize_import_header_line(raw: &str) -> String {
    let mut s = raw.trim_end_matches('\r').trim_end_matches('\t').replace('"', "");
    s.push('\t');
    s
}

fn parse_foods_txt_row(line: &str, units: &HashMap<u8, String>) -> Option<FoodRecord> {
    if line.trim().is_empty() {
        return None;
    }
    let cols: Vec<&str> = line.split('\t').collect();
    let code = unquote_excel_cell(cols.first().copied().unwrap_or("")).trim().to_string();
    if code.is_empty() {
        return None;
    }
    let name = unquote_excel_cell(cols.get(1).copied().unwrap_or(""))
        .trim_end_matches(['\r', '\n'])
        .to_string();
    let synonyms = unquote_excel_cell(cols.get(2).copied().unwrap_or(""))
        .trim_end_matches(['\r', '\n'])
        .to_string();

    let mut nutrients = vec![-1.16955e-7; NUM_NUTRIENTS];
    for (k, slot) in nutrients.iter_mut().enumerate().take(NUM_NUTRIENTS) {
        if let Some(v) = parse_txt_f32(cols.get(3 + k)) {
            if v >= 0.0 {
                *slot = if v == 0.0 { 0.0 } else { v };
            }
        }
    }

    let kitchen_waste = parse_txt_f32(cols.get(3 + NUM_NUTRIENTS))
        .filter(|&v| v > 0.0)
        .unwrap_or(0.0);
    let default_portion_g = parse_txt_f32(cols.get(3 + NUM_NUTRIENTS + 1))
        .filter(|&v| v >= 0.0)
        .map(|v| if v == 0.0 { 0.0 } else { v })
        .unwrap_or(0.0);

    let mut portions = Vec::new();
    for p in 0..8 {
        let base = 3 + NUM_NUTRIENTS + 2 + p * 2;
        let pg = parse_txt_f32(cols.get(base)).filter(|&v| v > 0.0).unwrap_or(0.0);
        let uc_cell = unquote_excel_cell(cols.get(base + 1).copied().unwrap_or(""));
        let ucode = uc_cell.trim().parse::<u8>().ok().unwrap_or(0);
        if pg > 0.0 && ucode > 0 {
            let label = units
                .get(&ucode)
                .cloned()
                .unwrap_or_else(|| format!("Portion {ucode}"));
            portions.push(PortionOption { label, grams: pg, unit_code: Some(ucode) });
        }
    }

    Some(FoodRecord {
        code,
        name,
        synonyms,
        nutrients,
        default_portion_g,
        portions,
        kitchen_waste,
        has_picture: false,
    })
}

/// Native `TMain__LebensmittelausDateilesen1Click` (`0x5628ac`): validates `"File not found"` &
/// Line 2 structure (`sp[275]`), skips Line 1 & Line 3, guards empty result, preserves English commas in
/// `Food`/`Synonyms` while accepting `,`/`.` decimals in numeric columns, and restores 8 `(grams, ucode)` slots.
pub fn import_foods_txt(
    path: &Path,
    units: &HashMap<u8, String>,
    expected_meta: Option<&[NutrientMeta]>,
) -> Result<Vec<FoodRecord>, String> {
    if !path.exists() {
        return Err("File not found".to_string());
    }
    let raw = fs::read(path).map_err(|e| {
        if e.kind() == std::io::ErrorKind::NotFound {
            "File not found".to_string()
        } else {
            format!("Failed reading {}: {e}", path.display())
        }
    })?;
    let text = decode_cp1252(&raw);
    let mut lines = text.lines();

    if let Some(meta) = expected_meta {
        let _title = lines.next().ok_or_else(|| SP_275_IMPORT_STRUCT.to_string())?;
        let hdr2_raw = lines.next().ok_or_else(|| SP_275_IMPORT_STRUCT.to_string())?;
        if normalize_import_header_line(hdr2_raw) != build_expected_export_header(meta) {
            return Err(SP_275_IMPORT_STRUCT.to_string());
        }
        let _units_row = lines.next().ok_or_else(|| SP_275_IMPORT_STRUCT.to_string())?;
    }

    const MAX_BLS_FOODS: usize = 30_000;
    let mut imported = Vec::new();
    let mut seen_code_header = expected_meta.is_some();
    for line in lines {
        if expected_meta.is_none() {
            let trimmed = line.trim();
            if trimmed.is_empty() {
                continue;
            }
            let first = unquote_excel_cell(line.split('\t').next().unwrap_or("")).trim().to_string();
            if !seen_code_header && !line.contains('\t') {
                continue; // Title line in relaxed .fta text fallback
            }
            if first.eq_ignore_ascii_case("Code") {
                seen_code_header = true;
                continue;
            }
            if seen_code_header && first.is_empty() {
                continue; // Units row in relaxed .fta text fallback
            }
        }
        if let Some(rec) = parse_foods_txt_row(line, units) {
            imported.push(rec);
            if imported.len() >= MAX_BLS_FOODS {
                break;
            }
        }
    }

    if expected_meta.is_some() && imported.is_empty() {
        return Err(SP_275_IMPORT_STRUCT.to_string());
    }
    Ok(imported)
}

pub fn save_sprache_full(
    path: &Path,
    meta: &[NutrientMeta],
    headings: &[String],
    occupations: &[(u32, String)],
    sports: &[(u32, String)],
) -> Result<(), String> {
    let raw = fs::read(path).map_err(|e| format!("Failed reading sprache.dat: {e}"))?;
    let text = decode_cp1252(&raw);
    let lines: Vec<String> = text.lines().map(String::from).collect();
    let delims: Vec<usize> = lines
        .iter()
        .enumerate()
        .filter_map(|(i, l)| (l == "¥").then_some(i))
        .collect();
    if delims.len() < 3 || lines.len() < NUM_NUTRIENTS * 5 {
        return Err("Unexpected sprache.dat layout".into());
    }
    let one_line = |s: &str| s.replace(['\r', '\n'], "");
    let by_idx: HashMap<usize, &NutrientMeta> = meta.iter().map(|m| (m.index, m)).collect();
    let mut out_lines: Vec<String> = Vec::with_capacity(lines.len());
    for i in 0..NUM_NUTRIENTS {
        if let Some(m) = by_idx.get(&i).copied() {
            out_lines.push(one_line(&m.name));
            out_lines.push(one_line(&m.short_name));
            out_lines.push(one_line(&m.unit));
            out_lines.push(one_line(&m.code));
            out_lines.push(m.decimals.to_string());
        } else {
            out_lines.extend(lines[i * 5..i * 5 + 5].iter().cloned());
        }
    }
    // Preserve portion units block between meta and delims[1]
    out_lines.extend(lines[NUM_NUTRIENTS * 5..=delims[1]].iter().cloned());
    for h in headings.iter().map(|s| one_line(s.trim())).filter(|s| !s.is_empty()).take(30) {
        out_lines.push(h);
    }
    out_lines.push("¥".into());
    for (rate, lbl) in occupations {
        let t = one_line(lbl.trim());
        if !t.is_empty() {
            out_lines.push(format!("[{rate:2}] {t}"));
        }
    }
    out_lines.push("¥".into());
    for (rate, lbl) in sports {
        let t = one_line(lbl.trim());
        if !t.is_empty() {
            out_lines.push(format!("[{rate:2}] {t}"));
        }
    }
    out_lines.push("¥".into());
    if delims.len() >= 5 {
        out_lines.extend(lines[delims[4] + 1..].iter().cloned());
    } else if delims.len() == 4 {
        out_lines.extend(lines[delims[3] + 1..].iter().cloned());
    } else {
        out_lines.extend(
            lines[delims[2] + 1..]
                .iter()
                .filter(|l| parse_activity_line(l).is_none())
                .cloned(),
        );
    }
    let joined = format!("{}\r\n", out_lines.join("\r\n"));
    write_dat_with_backup(path, &encode_cp1252(&joined), "sprache.dat")
}

#[derive(Debug, Clone, Copy, Default)]
pub struct ImportPrevOpts {
    pub import_foods: bool,
    pub import_def: bool,
    pub import_rcd: bool,
    pub import_ffq: bool,
}

const SP_634_INVALID_DIR: &str = "The selected directory doesn't contain an old version of NutriSurvey or is identical with the new version of NutriSurvey!";
const SP_635_NO_SELECTION: &str = "Please make first a selection";
const BLS_LEGACY_2005_SIZE: usize = 673;
const BLS_LEGACY_OLD_SIZE: usize = 708;
const RCD_LEGACY_2005_SIZE: usize = 617;
const BLS_NEG_SENTINEL: u32 = 0xB3D6_BF95; // -1e-7 f32 (FUN_00496f9c)
const RCD_NEG_SENTINEL: u32 = 0xBF80_0000; // -1.0 f32 (FUN_00497464)

fn norm_dir_key(p: &Path) -> String {
    let resolved = fs::canonicalize(p).unwrap_or_else(|_| p.to_path_buf());
    let s = resolved.to_string_lossy();
    let trimmed = s.strip_prefix(r"\\?\").unwrap_or(&s).trim_end_matches(['\\', '/']);
    if cfg!(windows) { trimmed.to_lowercase() } else { trimmed.to_string() }
}

pub fn is_same_directory(a: &Path, b: &Path) -> bool {
    norm_dir_key(a) == norm_dir_key(b)
}

fn find_ci_file(dir: &Path, target: &str) -> Option<PathBuf> {
    let direct = dir.join(target);
    if direct.is_file() {
        return Some(direct);
    }
    let entries = fs::read_dir(dir).ok()?;
    for entry in entries.flatten() {
        let p = entry.path();
        if p.is_file()
            && p.file_name()
                .and_then(|n| n.to_str())
                .is_some_and(|n| n.eq_ignore_ascii_case(target))
        {
            return Some(p);
        }
    }
    None
}

pub fn resolve_data_file(dir: &Path, target: &str) -> PathBuf {
    find_ci_file(dir, target).unwrap_or_else(|| dir.join(target))
}

pub fn resolve_data_dir(dir: &Path, target: &str) -> Option<PathBuf> {
    let direct = dir.join(target);
    if direct.is_dir() {
        return Some(direct);
    }
    let entries = fs::read_dir(dir).ok()?;
    for entry in entries.flatten() {
        let p = entry.path();
        if p.is_dir()
            && p.file_name()
                .and_then(|n| n.to_str())
                .is_some_and(|n| n.eq_ignore_ascii_case(target))
        {
            return Some(p);
        }
    }
    None
}

fn char_slice_range(s: &str, start_ch: usize, max_chars: Option<usize>) -> &str {
    let mut iter = s.char_indices();
    let start_byte = match iter.nth(start_ch) {
        Some((b, _)) => b,
        None => return "",
    };
    match max_chars {
        None => &s[start_byte..],
        Some(0) => "",
        Some(len) => match iter.nth(len - 1) {
            Some((end_b, _)) => &s[start_byte..end_b],
            None => &s[start_byte..],
        },
    }
}

fn bls_stride_score(raw: &[u8], stride: usize) -> Option<usize> {
    if !raw.len().is_multiple_of(stride) {
        return None;
    }
    let sample_n = (raw.len() / stride).min(16);
    let max_name = if stride == BLS_RECORD_SIZE { 100 } else { 60 };
    let mut score = 0_usize;
    for rec in raw.chunks_exact(stride).take(sample_n) {
        let c_len = rec[0] as usize;
        if !(1..=7).contains(&c_len) || !rec[1..=c_len].iter().all(|&b| !b.is_ascii_control()) {
            return None;
        }
        if rec[8] as usize > max_name {
            return None;
        }
        score += 10;
        if stride == BLS_RECORD_SIZE {
            if rec[109] as usize > 100 || rec[0x483] > 1 {
                return None;
            }
            if rec[0x482] == 0x42 {
                score += 2;
            }
        }
    }
    Some(score)
}

pub fn upgrade_bls_bytes(raw: &[u8]) -> Result<Vec<u8>, String> {
    if raw.is_empty() {
        return Ok(Vec::new());
    }
    let strides = [BLS_RECORD_SIZE, BLS_LEGACY_2005_SIZE, BLS_LEGACY_OLD_SIZE];
    let stride = strides
        .iter()
        .copied()
        .filter_map(|st| bls_stride_score(raw, st).map(|sc| (sc, st)))
        .max_by_key(|&(sc, st)| (sc, st == BLS_RECORD_SIZE, st == BLS_LEGACY_2005_SIZE))
        .map(|(_, st)| st)
        .or_else(|| strides.iter().copied().find(|&st| raw.len().is_multiple_of(st)))
        .ok_or_else(|| format!("Unexpected legacy bls.dat size: {}", raw.len()))?;

    if stride == BLS_RECORD_SIZE {
        return Ok(raw.to_vec());
    }
    let neg_bytes = BLS_NEG_SENTINEL.to_le_bytes();
    let count = raw.len() / stride;
    let mut out = vec![0_u8; count * BLS_RECORD_SIZE];

    for (src, dst) in raw
        .chunks_exact(stride)
        .zip(out.as_chunks_mut::<BLS_RECORD_SIZE>().0)
    {
        let c_len = (src[0] as usize).min(7);
        dst[0] = c_len as u8;
        dst[1..1 + c_len].copy_from_slice(&src[1..1 + c_len]);

        let n_len = (src[8] as usize).min(60);
        dst[8] = n_len as u8;
        dst[9..9 + n_len].copy_from_slice(&src[9..9 + n_len]);
        dst[109] = 0;

        for k in 0..NUM_NUTRIENTS {
            dst[0x0D2 + k * 4..0x0D6 + k * 4].copy_from_slice(&neg_bytes);
        }

        if stride == BLS_LEGACY_2005_SIZE {
            for k in 0..139 {
                let s_off = 0x045 + k * 4;
                let b = &src[s_off..s_off + 4];
                let val = f32::from_le_bytes([b[0], b[1], b[2], b[3]]);
                let out_b = if k >= 134 && (!val.is_finite() || val <= 0.0) {
                    &neg_bytes[..]
                } else {
                    b
                };
                dst[0x0D2 + k * 4..0x0D6 + k * 4].copy_from_slice(out_b);
            }
            dst[0x452..0x482].copy_from_slice(&src[0x271..0x2A1]);
        } else {
            // 708-byte (0x2C4) BLS remap from TFKonvert__BitBtn7Click (0x54b266)
            for (dst_start, src_start, len) in [(0, 0, 44), (44, 45, 4), (48, 50, 9), (57, 60, 28), (85, 90, 48)] {
                for i in 0..len {
                    let s_off = 0x045 + (src_start + i) * 4;
                    let d_off = 0x0D2 + (dst_start + i) * 4;
                    dst[d_off..d_off + 4].copy_from_slice(&src[s_off..s_off + 4]);
                }
            }
            dst[0x2E6..0x2EA].copy_from_slice(&src[0x271..0x275]);
            dst[0x452..0x482].copy_from_slice(&src[0x294..0x2C4]);
        }
        dst[0x482] = 0x42;
        dst[0x483] = 0;
    }
    Ok(out)
}

fn rcd_stride_score(raw: &[u8], stride: usize) -> Option<usize> {
    if !raw.len().is_multiple_of(stride) {
        return None;
    }
    let sample_n = (raw.len() / stride).min(16);
    let mut score = 0_usize;
    for rec in raw.chunks_exact(stride).take(sample_n) {
        let n = rec[0] as usize;
        if n > 60 {
            return None;
        }
        if n > 0 && rec[1..=n].iter().all(|&b| !b.is_ascii_control()) {
            score += 10;
        }
        if stride == RCD_RECORD_SIZE {
            let tail_sentinel = &rec[0x03D + 139 * 4..0x03D + 140 * 4];
            if tail_sentinel == RCD_NEG_SENTINEL.to_le_bytes() {
                score += 4;
            }
        }
    }
    Some(score)
}

pub fn upgrade_rcd_bytes(raw: &[u8]) -> Result<Vec<u8>, String> {
    if raw.is_empty() {
        return Ok(Vec::new());
    }
    let strides = [RCD_RECORD_SIZE, RCD_LEGACY_2005_SIZE];
    let stride = strides
        .iter()
        .copied()
        .filter_map(|st| rcd_stride_score(raw, st).map(|sc| (sc, st)))
        .max_by_key(|&(sc, st)| (sc, st == RCD_RECORD_SIZE))
        .map(|(_, st)| st)
        .or_else(|| strides.iter().copied().find(|&st| raw.len().is_multiple_of(st)))
        .ok_or_else(|| format!("Unexpected .rcd size: {}", raw.len()))?;

    if stride == RCD_RECORD_SIZE {
        return Ok(raw.to_vec());
    }
    let count = raw.len() / RCD_LEGACY_2005_SIZE;
    let neg_bytes = RCD_NEG_SENTINEL.to_le_bytes();
    let mut out = vec![0_u8; count * RCD_RECORD_SIZE];
    for (src, dst) in raw
        .as_chunks::<RCD_LEGACY_2005_SIZE>()
        .0
        .iter()
        .zip(out.as_chunks_mut::<RCD_RECORD_SIZE>().0)
    {
        let n = (src[0] as usize).min(60);
        dst[0] = n as u8;
        dst[1..1 + n].copy_from_slice(&src[1..1 + n]);
        dst[0x03D..0x03D + 139 * 4].copy_from_slice(&src[0x03D..0x03D + 139 * 4]);
        for k in 139..NUM_NUTRIENTS {
            dst[0x03D + k * 4..0x041 + k * 4].copy_from_slice(&neg_bytes);
        }
    }
    Ok(out)
}

fn is_fixed_rez_end_marker(line: &str) -> bool {
    let t = line.trim();
    if t.is_empty() || matches!(t, "///" | "---" | "***") {
        return true;
    }
    let chars: Vec<char> = line.chars().collect();
    if !chars.iter().take(5).all(|c| c.is_whitespace()) {
        return false;
    }
    chars.len() == 13
        || (chars.len() > 12 && matches!((chars[5], chars[12]), ('_' | 'X' | 'Y', ' ')))
}

pub fn upgrade_rezepte_bytes(raw: &[u8]) -> Vec<u8> {
    let text = decode_cp1252(raw);
    if text.lines().any(|l| l.contains('\t')) {
        return raw.to_vec();
    }
    enum State {
        SeekHeader,
        ExpectComposition,
        InIngredients,
        InNotes,
    }
    let mut state = State::SeekHeader;
    let mut out = String::new();
    for line in text.lines() {
        match state {
            State::SeekHeader => {
                if is_fixed_rez_end_marker(line) {
                    continue;
                }
                let g = char_slice_range(line, 0, Some(5)).trim();
                let code = char_slice_range(line, 5, Some(7)).trim();
                let name = char_slice_range(line, 13, None).trim_end();
                out.push_str(&format!("{g}\t{code}\t{name}\r\n"));
                state = State::ExpectComposition;
            }
            State::ExpectComposition => {
                out.push_str(line.trim_end());
                out.push_str("\r\n");
                state = State::InIngredients;
            }
            State::InIngredients => {
                if is_fixed_rez_end_marker(line) {
                    out.push_str("\r\n");
                    state = State::SeekHeader;
                } else {
                    let g = char_slice_range(line, 0, Some(5)).trim();
                    let code = char_slice_range(line, 5, Some(7)).trim();
                    if !g.is_empty() && !code.is_empty() && g.replace(',', ".").parse::<f32>().is_ok() {
                        let name = char_slice_range(line, 13, None).trim_end().replacen('@', "\t", 1);
                        out.push_str(&format!("{g}\t{code}\t{name}\r\n"));
                    } else {
                        out.push_str(line.trim_end());
                        out.push_str("\r\n");
                        state = State::InNotes;
                    }
                }
            }
            State::InNotes => {
                if is_fixed_rez_end_marker(line) {
                    out.push_str("\r\n");
                    state = State::SeekHeader;
                } else {
                    out.push_str(line.trim_end());
                    out.push_str("\r\n");
                }
            }
        }
    }
    encode_cp1252(&out)
}

pub fn upgrade_foodfreq_bytes(raw: &[u8]) -> Vec<u8> {
    let text = decode_cp1252(raw);
    if text.lines().any(|l| l.contains('\t')) {
        return raw.to_vec();
    }
    let mut out = String::new();
    for line in text.lines() {
        let c0 = char_slice_range(line, 0, Some(5)).trim();
        let c1 = char_slice_range(line, 5, Some(7)).trim();
        let c2 = char_slice_range(line, 13, None).trim();
        if c0.is_empty() && !c2.is_empty() {
            out.push_str(&format!("\t\t{c2}\r\n"));
        } else if c0 == "0" {
            out.push_str(&format!("0\t{c1}\t{c2}\r\n"));
        } else if c0.is_empty() && c1.is_empty() && c2.is_empty() {
            out.push_str("\t\t\r\n");
        } else if line.starts_with('a') {
            out.push_str(line.trim_end());
            out.push_str("\r\n");
        }
    }
    encode_cp1252(&out)
}

pub fn upgrade_deckung_sections(
    sections: Vec<(String, Vec<String>)>,
    meta: &[NutrientMeta],
) -> Vec<(String, Vec<String>)> {
    sections
        .into_iter()
        .map(|(title, codes)| {
            let trimmed = title.trim();
            let already_full = meta.iter().any(|m| !m.name.trim().is_empty() && m.name.trim().eq_ignore_ascii_case(trimmed));
            let next_title = if already_full {
                trimmed.to_string()
            } else {
                meta.iter()
                    .find(|m| {
                        !m.short_name.trim().is_empty()
                            && m.short_name.trim().eq_ignore_ascii_case(trimmed)
                            && !m.name.trim().is_empty()
                    })
                    .map(|m| m.name.trim().to_string())
                    .unwrap_or_else(|| trimmed.to_string())
            };
            (next_title, codes)
        })
        .collect()
}

pub fn import_previous_version(
    src_dir: &Path,
    dst_dir: &Path,
    meta: &[NutrientMeta],
    opts: ImportPrevOpts,
) -> Result<Vec<String>, String> {
    if !opts.import_foods && !opts.import_def && !opts.import_rcd && !opts.import_ffq {
        return Err(SP_635_NO_SELECTION.to_string());
    }
    let src_bls = if src_dir.is_dir() { find_ci_file(src_dir, "bls.dat") } else { None };
    if src_bls.is_none() || is_same_directory(src_dir, dst_dir) {
        return Err(SP_634_INVALID_DIR.to_string());
    }
    let mut imported = Vec::new();
    if opts.import_foods {
        let bls_path = src_bls.expect("checked Some");
        let raw_bls = fs::read(&bls_path).map_err(|e| format!("Failed reading bls.dat: {e}"))?;
        let up_bls = upgrade_bls_bytes(&raw_bls)?;
        write_dat_with_backup(&resolve_data_file(dst_dir, "bls.dat"), &up_bls, "bls.dat")?;
        imported.push("bls.dat".to_string());

        if let Some(rez_path) = find_ci_file(src_dir, "rezepte.dat") {
            let raw_rez = fs::read(&rez_path).map_err(|e| format!("Failed reading rezepte.dat: {e}"))?;
            let up_rez = upgrade_rezepte_bytes(&raw_rez);
            write_dat_with_backup(&resolve_data_file(dst_dir, "rezepte.dat"), &up_rez, "rezepte.dat")?;
            imported.push("rezepte.dat".to_string());
        }
    }
    if opts.import_def {
        let src_dek = resolve_deckung_path(src_dir);
        if src_dek.is_file() {
            let sections = upgrade_deckung_sections(parse_deckung(&src_dek)?, meta);
            let dst_dek = resolve_deckung_path(dst_dir);
            save_deckung(&dst_dek, &sections)?;
            imported.push(
                dst_dek
                    .file_name()
                    .and_then(|s| s.to_str())
                    .unwrap_or("DECKUNG.DAT")
                    .to_string(),
            );
        }
    }
    if opts.import_rcd {
        let mut rcd_files: Vec<(String, PathBuf)> = fs::read_dir(src_dir)
            .map_err(|e| format!("Failed reading source directory: {e}"))?
            .flatten()
            .filter_map(|e| {
                let p = e.path();
                if p.is_file() && p.extension().is_some_and(|ext| ext.eq_ignore_ascii_case("rcd")) {
                    let name = p.file_name()?.to_str()?.to_string();
                    Some((name, p))
                } else {
                    None
                }
            })
            .collect();
        rcd_files.sort_by_key(|a| a.0.to_lowercase());
        for (fname, src_path) in rcd_files {
            validate_rcd_filename(&fname)?;
            let raw_rcd = fs::read(&src_path).map_err(|e| format!("Failed reading {fname}: {e}"))?;
            let up_rcd = upgrade_rcd_bytes(&raw_rcd)?;
            let dst_path = dst_dir.join(&fname);
            clear_readonly_attr(&dst_path);
            fs::write(&dst_path, &up_rcd).map_err(|e| format!("Failed writing {fname}: {e}"))?;
            imported.push(fname);
        }
    }
    if opts.import_ffq {
        if let Some(ffq_path) = find_ci_file(src_dir, "foodfreq.dat") {
            let raw_ffq = fs::read(&ffq_path).map_err(|e| format!("Failed reading foodfreq.dat: {e}"))?;
            let up_ffq = upgrade_foodfreq_bytes(&raw_ffq);
            let dst_ffq = resolve_data_file(dst_dir, "foodfreq.dat");
            clear_readonly_attr(&dst_ffq);
            fs::write(&dst_ffq, &up_ffq).map_err(|e| format!("Failed writing foodfreq.dat: {e}"))?;
            imported.push("foodfreq.dat".to_string());
        }
    }
    Ok(imported)
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InterviewNode {
    pub level: u8,
    pub code: String,
    pub name: String,
    pub freq_per_week: f32,
    #[serde(default)]
    pub portion_g: f32,
    #[serde(default)]
    pub default_portion_g: f32,
}

pub fn parse_interview(
    path: &Path,
    foods_by_code: &HashMap<String, usize>,
    foods: &[FoodRecord],
) -> Result<Vec<InterviewNode>, String> {
    let raw = fs::read(path).map_err(|e| format!("Failed reading {}: {e}", path.display()))?;
    let text = decode_cp1252(&raw);
    let mut nodes = Vec::new();
    for line in text.lines() {
        let tabs = line.bytes().take_while(|&b| b == b'\t').count() as u8;
        let t = line.trim();
        if t.is_empty() {
            continue;
        }
        let mut parts = t.splitn(2, ' ');
        let first = parts.next().unwrap_or("");
        let rest = parts.next().unwrap_or("").trim();
        let has_code = first.len() == 7 && first.chars().next().is_some_and(|c| c.is_ascii_uppercase() || c == '_');
        if !has_code {
            nodes.push(InterviewNode {
                level: tabs,
                code: String::new(),
                name: t.to_string(),
                freq_per_week: 0.0,
                portion_g: 0.0,
                default_portion_g: 0.0,
            });
            continue;
        }
        let code = first.to_string();
        let db_idx = foods_by_code.get(&code).copied();
        let default_portion_g = db_idx.map(|i| foods[i].default_portion_g).unwrap_or(0.0);
        let chars: Vec<char> = t.chars().collect();
        let parsed_marked = if chars.len() > 40 {
            let freq_end = chars.len().min(44);
            let freq_str: String = chars[40..freq_end].iter().collect();
            freq_str
                .trim()
                .replace(',', ".")
                .parse::<f32>()
                .ok()
                .filter(|&f| f > 0.0)
                .map(|freq| {
                    let raw_name: String = chars[8..40].iter().collect();
                    let port = if chars.len() > 44 {
                        let port_str: String = chars[44..].iter().collect();
                        port_str.trim().replace(',', ".").parse::<f32>().unwrap_or(0.0)
                    } else {
                        0.0
                    };
                    let full_name = db_idx.map(|i| foods[i].name.clone()).unwrap_or_else(|| raw_name.trim().to_string());
                    (full_name, freq, port)
                })
        } else {
            None
        };
        let (name, freq_per_week, portion_g) = parsed_marked.unwrap_or_else(|| {
            let nm = if !rest.is_empty() { rest.to_string() } else { t.to_string() };
            (nm, 0.0, 0.0)
        });
        nodes.push(InterviewNode {
            level: tabs,
            code,
            name,
            freq_per_week,
            portion_g,
            default_portion_g,
        });
    }
    Ok(nodes)
}

pub fn export_interview(nodes: &[InterviewNode]) -> String {
    let mut out = String::new();
    for n in nodes {
        let indent = "\t".repeat(n.level as usize);
        if n.code.trim().is_empty() {
            out.push_str(&format!("{indent}{}\r\n", n.name.trim()));
        } else if n.freq_per_week > 0.0 {
            let raw_label = format!("{} {}", n.code.trim(), n.name.trim());
            let mut label: String = raw_label.chars().take(40).collect();
            while label.chars().count() < 40 {
                label.push(' ');
            }
            let freq_str = if (n.freq_per_week - n.freq_per_week.round()).abs() > 0.01 {
                format!("{:.2}", n.freq_per_week)
            } else {
                format!("{:<4}", n.freq_per_week.round() as i32)
            };
            let port_i = n.portion_g.round_ties_even() as i32;
            out.push_str(&format!("{indent}{label}{freq_str}{port_i:>5}\r\n"));
        } else {
            out.push_str(&format!("{indent}{} {}\r\n", n.code.trim(), n.name.trim()));
        }
    }
    out
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AnthroVisit {
    pub date: String,
    pub weight_kg: f32,
    pub height_cm: f32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AnthroChild {
    pub name: String,
    pub sex: String,
    pub birthdate: String,
    pub info: String,
    pub visits: Vec<AnthroVisit>,
}

pub fn parse_anthro_children(path: &Path) -> Result<Vec<AnthroChild>, String> {
    if !path.exists() {
        return Ok(Vec::new());
    }
    let raw = fs::read(path).map_err(|e| format!("Failed reading anthro_data.dat: {e}"))?;
    let text = decode_cp1252(&raw);
    let blocks: Vec<&str> = text.split('¥').collect();
    let is_mdy = blocks
        .first()
        .and_then(|hdr| hdr.lines().next())
        .map(|l| l.trim().eq_ignore_ascii_case("mdy"))
        .unwrap_or(false);
    let norm_date = |s: &str| -> String {
        if !is_mdy {
            return s.to_string();
        }
        let sep = if s.contains('/') { '/' } else if s.contains('.') { '.' } else { return s.to_string(); };
        let p: Vec<&str> = s.split(sep).collect();
        if p.len() == 3 { format!("{}{}{}{}{}", p[1], sep, p[0], sep, p[2]) } else { s.to_string() }
    };
    let strip_ai = |s: &str| -> String {
        let t = s.trim();
        t.strip_prefix("AI: ")
            .or_else(|| t.strip_prefix("AI:"))
            .unwrap_or(t)
            .trim()
            .to_string()
    };
    let mut out = Vec::new();
    for blk in blocks.iter().skip(1) {
        let raw_lines: Vec<&str> = blk
            .lines()
            .skip_while(|l| l.trim().is_empty())
            .collect();
        if raw_lines.len() < 3 {
            continue;
        }
        let name = raw_lines[0].trim().to_string();
        let sex = raw_lines[1].trim().to_string();
        let birthdate = norm_date(raw_lines[2].trim());
        if name.is_empty() && sex.is_empty() && birthdate.is_empty() {
            continue;
        }
        let mut visits = Vec::new();
        let (info, visit_start) = match raw_lines.get(3) {
            Some(l) if !l.contains('\t') => (strip_ai(l), 4_usize),
            _ => (String::new(), 3_usize),
        };
        for l in raw_lines.iter().skip(visit_start) {
            let t = l.trim();
            if t.is_empty() {
                continue;
            }
            let cols: Vec<&str> = l.split('\t').collect();
            if cols.len() >= 3 {
                let w = cols[1].trim().replace(',', ".").parse::<f32>().unwrap_or(0.0);
                let h = cols[2].trim().replace(',', ".").parse::<f32>().unwrap_or(0.0);
                visits.push(AnthroVisit { date: norm_date(cols[0].trim()), weight_kg: w, height_cm: h });
            }
        }
        out.push(AnthroChild { name, sex, birthdate, info, visits });
    }
    Ok(out)
}

fn fmt_anthro_num(v: f32) -> String {
    let r = (v as f64 * 10.0).round_ties_even() / 10.0;
    let s = format!("{:.1}", r);
    s.strip_suffix(".0").unwrap_or(&s).replace('.', ",")
}

pub fn save_anthro_children(path: &Path, children: &[AnthroChild]) -> Result<(), String> {
    let mut out = String::from("dmy\r\n");
    for ch in children {
        let sex = if ch.sex.eq_ignore_ascii_case("m")
            || ch.sex.eq_ignore_ascii_case("b")
            || ch.sex.eq_ignore_ascii_case("boy")
        {
            "m"
        } else {
            "f"
        };
        let info_flat = ch.info.replace(['\r', '\n'], " ");
        let info_trim = info_flat.trim();
        out.push_str("¥\r\n");
        out.push_str(&format!(
            "{}\r\n{}\r\n{}\r\nAI: {}\r\n",
            ch.name.trim(),
            sex,
            ch.birthdate.trim(),
            info_trim
        ));
        for v in &ch.visits {
            let dt = v.date.trim();
            if dt.is_empty() || (v.weight_kg <= 0.0 && v.height_cm <= 0.0) {
                continue;
            }
            out.push_str(&format!(
                "{}\t{}\t{}\r\n",
                dt,
                fmt_anthro_num(v.weight_kg),
                fmt_anthro_num(v.height_cm)
            ));
        }
    }
    write_dat_with_backup(path, &encode_cp1252(&out), "anthro_data.dat")
}

#[derive(Debug, Clone, Copy)]
pub struct LmsRow {
    pub x: f32,
    pub l: f32,
    pub m: f32,
    pub s: f32,
}

#[derive(Debug, Clone, Copy)]
pub struct WhoLmsRow {
    pub l: f64,
    pub m: f64,
    pub s: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AnthroResult {
    pub age_months: f32,
    pub bmi: f32,
    pub waz: Option<f32>,
    pub haz: Option<f32>,
    pub whz: Option<f32>,
    pub bmiz: Option<f32>,
    pub w_pct_med: Option<f32>,
    pub h_pct_med: Option<f32>,
    pub wh_pct_med: Option<f32>,
    pub w_pct: Option<f32>,
    pub h_pct: Option<f32>,
    pub wh_pct: Option<f32>,
    pub bmiz_pct: Option<f32>,
}

pub fn parse_ant_new(path: &Path) -> Result<Vec<LmsRow>, String> {
    let data = fs::read(path).map_err(|e| format!("Failed reading ant_new.dat: {e}"))?;
    if data.len() % 16 != 0 || data.len() < 1604 * 16 {
        return Err(format!("Unexpected ant_new.dat size: {}", data.len()));
    }
    Ok(data
        .as_chunks::<16>()
        .0
        .iter()
        .map(|c| LmsRow {
            x: read_f32_le(c, 0),
            l: read_f32_le(c, 4),
            m: read_f32_le(c, 8),
            s: read_f32_le(c, 12),
        })
        .collect())
}

pub fn parse_anthro_who2005(path: &Path) -> Result<Vec<WhoLmsRow>, String> {
    if !path.exists() {
        return Ok(Vec::new());
    }
    let data = fs::read(path).map_err(|e| format!("Failed reading anthro_who2005.dat: {e}"))?;
    if data.len() < 13546 * 24 {
        return Err(format!("Unexpected anthro_who2005.dat size: {}", data.len()));
    }
    Ok(data[..13546 * 24]
        .as_chunks::<24>()
        .0
        .iter()
        .map(|c| WhoLmsRow {
            l: f64::from_le_bytes(c[0..8].try_into().unwrap()),
            m: f64::from_le_bytes(c[8..16].try_into().unwrap()),
            s: f64::from_le_bytes(c[16..24].try_into().unwrap()),
        })
        .collect())
}

fn lms_z_and_pct_med(l: f64, m: f64, s: f64, val: f64, sd23_extrap: bool) -> Option<(f32, f32)> {
    if m <= 0.0 || s <= 0.0 || val <= 0.0 {
        return None;
    }
    let sd_val = |z: f64| -> f64 {
        if l.abs() < 1e-5 { m * (s * z).exp() } else { m * (1.0 + l * s * z).powf(1.0 / l) }
    };
    let mut z = if l.abs() < 1e-5 { (val / m).ln() / s } else { ((val / m).powf(l) - 1.0) / (l * s) };
    // WHO 2006/2007 restricted SD23/SD3 linear extrapolation for |z| > 3 (0x492544..0x493361)
    if sd23_extrap && z < -3.0 {
        let sd3n = sd_val(-3.0);
        let sd2n = sd_val(-2.0);
        if (sd2n - sd3n).abs() > 1e-9 {
            z = -3.0 - (sd3n - val) / (sd2n - sd3n);
        }
    } else if sd23_extrap && z > 3.0 {
        let sd2p = sd_val(2.0);
        let sd3p = sd_val(3.0);
        if (sd3p - sd2p).abs() > 1e-9 {
            z = 3.0 + (val - sd3p) / (sd3p - sd2p);
        }
    }
    Some((z as f32, ((val / m) * 100.0) as f32))
}

fn lms_interp_z(slice: &[LmsRow], x: f32, val: f32) -> Option<(f32, f32)> {
    if slice.is_empty() || val <= 0.0 || x < slice[0].x || x > slice.last()?.x {
        return None;
    }
    let pos = slice.partition_point(|r| r.x < x);
    let (l, m, s) = if pos == 0 {
        (slice[0].l, slice[0].m, slice[0].s)
    } else if pos >= slice.len() {
        let last = slice.last()?;
        (last.l, last.m, last.s)
    } else {
        let a = &slice[pos - 1];
        let b = &slice[pos];
        let t = if (b.x - a.x).abs() > 1e-6 { (x - a.x) / (b.x - a.x) } else { 0.0 };
        (a.l + (b.l - a.l) * t, a.m + (b.m - a.m) * t, a.s + (b.s - a.s) * t)
    };
    lms_z_and_pct_med(l as f64, m as f64, s as f64, val as f64, true)
}

fn who2005_day(who: &[WhoLmsRow], base: usize, day: usize, val: f64) -> Option<(f32, f32)> {
    let r = who.get(base + day)?;
    lms_z_and_pct_med(r.l, r.m, r.s, val, true)
}

fn who2005_wh(who: &[WhoLmsRow], base: usize, h_min: f64, count: usize, h_cm: f64, wt_kg: f64) -> Option<(f32, f32)> {
    let h_max = h_min + ((count - 1) as f64) * 0.1;
    if h_cm < h_min || h_cm > h_max {
        return None;
    }
    let pos_f = (h_cm - h_min) * 10.0;
    let idx = (pos_f.floor() as usize).min(count - 1);
    let a = who.get(base + idx)?;
    let (l, m, s) = if idx + 1 < count {
        let b = &who[base + idx + 1];
        let t = pos_f - (idx as f64);
        (a.l + (b.l - a.l) * t, a.m + (b.m - a.m) * t, a.s + (b.s - a.s) * t)
    } else {
        (a.l, a.m, a.s)
    };
    lms_z_and_pct_med(l, m, s, wt_kg, true)
}

#[allow(clippy::type_complexity)]
const NCHS_WAZ_M: &[(f32, f32, f32, [f64; 4], [f64; 4], [f64; 4])] = &[
    (0.0, 6.0, 0.0, [2.4974, 0.4620560000000003, 0.048112500000000225, -0.004588900000000192], [3.26804, 1.0879500000000004, -0.06776569999999982, 0.0022656999999997782], [4.20915, 1.4591000000000005, -0.12421199999999999, 0.005466999999999815]),
    (6.0, 18.0, 6.0, [6.01058, 0.5438, -0.034488500000000144, 0.0009736000000001669], [7.84554, 0.5194499999999987, -0.026984000000000563, 0.0007380000000004235], [9.67299, 0.5589890000000004, -0.025806700000000404, 0.0006444999999999368]),
    (18.0, 24.0, 18.0, [9.25227, 0.1366840000000004, 0.0005620999999997878, -2.360000000016053e-05], [11.4685, 0.1906549999999987, -0.00041550000000079024, -1.3399999999386125e-05], [13.7784, 0.21804299999999888, -0.002605400000000202, 0.00010680000000018453]),
    (24.0, 96.0, 24.0, [10.2271, 0.11060500000000051, 0.0005027000000001891, -3.600000000325565e-06], [12.3424, 0.20244499999999999, -0.0011641000000004453, 1.1800000000228295e-05], [15.4874, 0.21998600000000104, -0.0008412999999993787, 1.8999999999399126e-05]),
    (96.0, 156.0, 96.0, [19.4677, 0.12761899999999868, -0.00026640000000099917, 2.3400000000487847e-05], [25.2964, 0.21867599999999854, 0.0013895000000019309, 7.09999999948252e-06], [34.0501, 0.39404799999999557, 0.0032587999999975636, -1.6399999997436982e-05]),
    (156.0, 204.0, 156.0, [31.2284, 0.3487800000000014, 0.003952399999999301, -6.750000000010914e-05], [44.9515, 0.4620320000000054, 0.002666400000002511, -6.300000000199664e-05], [65.8807, 0.6079040000000072, 0.0003054000000020096, -3.780000000356646e-05]),
    (204.0, 216.0, 204.0, [49.6166, 0.2619859999999979, -0.005760600000002114, 3.340000000188562e-05], [66.3061, 0.28261000000001246, -0.0064043999999938706, 6.199999999267902e-05], [91.5854, 0.3760780000000139, -0.005135100000003945, -1.780000000195514e-05]),
];
#[allow(clippy::type_complexity)]
const NCHS_WAZ_W: &[(f32, f32, f32, [f64; 4], [f64; 4], [f64; 4])] = &[
    (0.0, 6.0, 0.0, [2.30235, 0.5457150000000001, 0.013116099999999964, -0.0022140000000000124], [3.22751, 0.7688169999999998, -0.012413000000000007, -0.0008574999999998815], [3.91945, 1.1542600000000007, -0.06357329999999939, 0.0017657999999995215]),
    (6.0, 18.0, 6.0, [5.57059, 0.46399400000000046, -0.026736299999999602, 0.0007729999999996906], [7.20834, 0.5272559999999995, -0.02784709999999979, 0.0007521999999999807], [8.93781, 0.582091999999999, -0.0317886000000005, 0.0009303000000005687]),
    (18.0, 24.0, 18.0, [8.62425, 0.15626100000000184, 0.0010919000000004786, -8.980000000076889e-05], [10.8252, 0.18387499999999957, -0.0007680000000007681, 7.100000000370699e-06], [12.9529, 0.2210490000000019, 0.0017016999999999172, -9.070000000062824e-05]),
    (24.0, 84.0, 24.0, [9.58878, 0.16216799999999973, -0.0015879000000005306, 1.4200000000445337e-05], [11.7963, 0.2196619999999987, -0.0026279000000002384, 2.9300000000453963e-05], [14.4385, 0.3228349999999998, -0.00438369999999999, 5.400000000014652e-05]),
    (84.0, 144.0, 84.0, [16.6639, 0.12469099999999973, 0.0009632000000010521, 3.099999999515527e-06], [21.8409, 0.2205780000000009, 0.0026431000000002314, -1.4200000000149279e-05], [29.6945, 0.3801520000000007, 0.005338900000001701, -4.490000000068051e-05]),
    (144.0, 192.0, 144.0, [28.2771, 0.27348500000000264, 0.0015166999999998154, -3.700000000073089e-05], [41.5319, 0.3848079999999925, 9.399999999715192e-05, -3.919999999624224e-05], [62.0215, 0.5357089999999983, -0.002746299999998314, -2.0600000000333314e-05]),
    (192.0, 216.0, 192.0, [40.8042, 0.16317300000000046, -0.003814800000000673, 3.1599999999798456e-05], [55.8876, 0.12310100000000428, -0.005546199999997725, 7.01999999973187e-05], [79.128, 0.12955800000000295, -0.005715199999997367, 6.4899999998147e-05]),
];
#[allow(clippy::type_complexity)]
const NCHS_HAZ_M: &[(f32, f32, f32, [f64; 4], [f64; 4], [f64; 4])] = &[
    (0.0, 9.0, 0.0, [46.1824, 4.01257, -0.2554489999999987, 0.007899699999999399], [50.4849, 4.38154999999999, -0.3120880000000028, 0.010551400000004207], [54.7862, 4.752199999999999, -0.3688450000000003, 0.01320419999999937]),
    (9.0, 24.0, 9.0, [67.363, 1.3341000000000183, -0.042158299999996984, 0.0010157999999928318], [72.3318, 1.3279700000000005, -0.027198999999995976, 0.0004484999999974093], [77.3055, 1.3216300000000014, -0.012330399999996189, -0.00011370000000236284]),
    (24.0, 138.0, 24.0, [79.6017, 0.7250049999999936, -0.0039455999999944424, 1.4899999998855643e-05], [85.5931, 0.8377950000000046, -0.005337900000000673, 2.339999999871149e-05], [91.5767, 0.9508950000000004, -0.006733499999995729, 3.189999999856733e-05]),
    (138.0, 168.0, 138.0, [133.056, 0.40648499999997983, 0.0011515999999858195, 2.720000001469695e-05], [146.374, 0.5324320000000095, 0.002659300000004805, -5.990000000603383e-05], [159.692, 0.6583320000000062, 0.004167099999989432, -0.00014709999999714304]),
    (168.0, 204.0, 168.0, [147.022, 0.5490839999999745, 0.00360169999999016, -0.00016259999999116795], [163.122, 0.5301310000000257, -0.0027359999999987394, -5.230000000722157e-05], [179.222, 0.5113160000000031, -0.009067700000002787, 5.779999999807236e-05]),
    (204.0, 216.0, 204.0, [163.87, 0.17616100000003124, -0.013960599999990109, 0.00025739999998582636], [176.222, 0.1299240000000026, -0.008380799999997635, 0.00014339999999890551], [188.574, 0.08311100000000238, -0.002826900000002297, 3.829999999993561e-05]),
];
const NCHS_HAZ_W_LO: &[(f32, f32, f32, [f64; 4])] = &[
    (0.0, 9.0, 0.0, [45.7829, 3.6732300000000087, -0.23721199999999953, 0.007793299999998264]),
    (9.0, 24.0, 9.0, [65.3091, 1.297190000000003, -0.02679220000000271, 0.00046600000000059555]),
    (24.0, 60.0, 24.0, [78.4609, 0.7699690000000009, -0.0057907000000057, 2.990000000361685e-05]),
    (60.0, 132.0, 60.0, [100.071, 0.46936999999998835, -0.0025593000000014854, 2.980000000244824e-05]),
    (132.0, 156.0, 132.0, [131.726, 0.5644900000000254, 0.003880400000014106, -0.0002117000000131005]),
    (156.0, 192.0, 156.0, [144.582, 0.3848790000000027, -0.011364200000002711, 0.000132299999999456]),
    (192.0, 216.0, 192.0, [149.882, 0.0810577999999964, 0.002924699999994118, -7.379999999557185e-05]),
];
const NCHS_HAZ_W_MED: &[(f32, f32, f32, [f64; 4])] = &[
    (0.0, 9.0, 0.0, [49.8644, 3.937459999999998, -0.26299900000000065, 0.008847800000001627]),
    (9.0, 24.0, 9.0, [70.4487, 1.3534999999999993, -0.024108600000005254, 0.0003396000000014017]),
    (23.99, 54.0, 24.0, [84.4872, 0.8773850000000133, -0.008541899999997327, 7.269999999455952e-05]),
    (54.0, 132.0, 54.0, [105.083, 0.5610609999999786, -0.0020022000000068374, 1.7100000010354204e-05]),
    (132.0, 156.0, 132.0, [144.783, 0.5609609999999966, 0.0020009000000129618, -0.00016420000000512877]),
    (156.0, 192.0, 156.0, [157.128, 0.3731999999999971, -0.009824299999991126, 9.819999999649554e-05]),
    (192.0, 216.0, 192.0, [162.413, 0.04771049999997009, 0.0007828999999901498, -2.1799999989487635e-05]),
];
const NCHS_HAZ_W_HI: &[(f32, f32, f32, [f64; 4])] = &[
    (0.0, 9.0, 0.0, [53.9292, 4.2110199999999915, -0.2900550000000024, 0.009953700000002877]),
    (9.0, 24.0, 9.0, [75.5903, 1.4088000000000065, -0.02130409999999472, 0.0002100999999967712]),
    (23.99, 54.0, 24.0, [90.5784, 0.973526000000021, -0.010837199999997438, 0.00010999999999228294]),
    (54.0, 132.0, 54.0, [112.999, 0.6201690000000065, -0.0009412999999938165, 4.599999994544153e-06]),
    (132.0, 156.0, 132.0, [157.837, 0.5576000000000269, 0.00013920000000666732, -0.00011740000001244273]),
    (156.0, 192.0, 156.0, [169.676, 0.36140100000001024, -0.008314100000006874, 6.490000000288394e-05]),
    (192.0, 216.0, 192.0, [174.939, 0.015084999999980179, -0.001305800000011459, 2.6900000013559595e-05]),
];
#[allow(clippy::type_complexity)]
const NCHS_WHZ_STAND_W: &[(f32, f32, f32, [f64; 4], [f64; 4], [f64; 4])] = &[
    (55.0, 85.0, 55.0, [3.03896, 0.2760980000000002, -0.0022693000000000296, 2.0099999999967366e-05], [4.30208, 0.36466699999999985, -0.006294500000000092, 8.359999999996148e-05], [6.58206, 0.36397000000000085, -0.006098599999999621, 8.84999999996398e-05]),
    (85.0, 108.0, 85.0, [9.82301, 0.19428599999999996, -0.0004577999999995086, 5.379999999988172e-05], [11.8341, 0.21270200000000017, 0.0012290000000003687, 2.019999999980371e-05], [14.4026, 0.23707199999999862, 0.0018686999999992793, 2.690000000082904e-05]),
    (108.0, 137.001, 108.0, [14.7037, 0.25857300000000044, 0.00325289999999967, 1.690000000002338e-05], [17.6216, 0.3012219999999992, 0.0026197000000003356, 0.00012129999999999086], [21.1715, 0.36577199999999915, 0.0037269999999978154, 0.000332200000001374]),
];
#[allow(clippy::type_complexity)]
const NCHS_WHZ_STAND_M: &[(f32, f32, f32, [f64; 4], [f64; 4], [f64; 4])] = &[
    (55.0, 80.0, 55.0, [2.88221, 0.31175700000000034, -0.003399899999999789, 3.3299999999828835e-05], [4.3126, 0.3714469999999997, -0.006331199999999981, 8.770000000006088e-05], [6.58687, 0.35263699999999876, -0.0034583000000001363, 2.9300000000453963e-05]),
    (80.0, 115.0, 80.0, [9.07104, 0.20414399999999885, -0.0009046000000001442, 4.6500000000430454e-05], [11.0122, 0.21933300000000125, 0.00024660000000054083, 3.1299999999253224e-05], [13.6997, 0.23472599999999932, -0.0012580999999993736, 8.900000000000574e-05]),
    (115.0, 145.001, 115.0, [17.1038, 0.3118930000000007, 0.00398309999999924, -2.7699999999815834e-05], [20.3336, 0.3516850000000004, 0.003534900000001784, 0.0001043999999990793], [24.1885, 0.47361999999999976, 0.008083700000000249, 0.00010329999999984334]),
];
#[allow(clippy::type_complexity)]
const NCHS_WHZ_LEN_M: &[(f32, f32, f32, [f64; 4], [f64; 4], [f64; 4])] = &[
    (49.0, 72.0, 49.0, [2.50836, 0.06817679999999975, 0.012687099999999951, -0.00025939999999994673], [3.14986, 0.14859199999999947, 0.009476799999999841, -0.00020559999999976894], [4.09354, 0.18896300000000021, 0.008739099999999667, -0.0001933999999998992]),
    (72.0, 90.0, 72.0, [7.6316, 0.2400939999999999, -0.005212399999999562, 0.00014999999999979843], [9.07905, 0.2582229999999989, -0.004710199999999887, 0.0001330000000002348], [10.709, 0.2839629999999991, -0.004608700000000354, 0.00011320000000036856]),
    (90.0, 103.001, 90.0, [11.1393, 0.1982519999999992, 0.002887899999999277, -2.0699999999429508e-05], [12.9763, 0.21788500000000077, 0.0024692000000001713, 0.00010439999999967142], [14.9874, 0.22809299999999913, 0.001504800000001083, 0.0001334999999998606]),
];
#[allow(clippy::type_complexity)]
const NCHS_WHZ_LEN_W: &[(f32, f32, f32, [f64; 4], [f64; 4], [f64; 4])] = &[
    (49.0, 72.0, 49.0, [2.60988, 0.06300369999999951, 0.011543099999999917, -0.00023159999999985045], [3.29545, 0.10365099999999994, 0.01196369999999991, -0.0002557999999999172], [3.93902, 0.20192600000000058, 0.0074638000000004645, -0.00017820000000042432]),
    (72.0, 90.0, 72.0, [7.3479, 0.22650299999999968, -0.004434500000000341, 0.0001374000000002873], [8.89598, 0.2480360000000005, -0.005686100000000138, 0.00018129999999979182], [10.3641, 0.26253000000000054, -0.0048288000000002995, 0.0001548000000000845]),
    (90.0, 101.001, 90.0, [10.7892, 0.20037300000000138, 0.002982799999999841, 8.909999999969405e-05], [12.5756, 0.21953899999999807, 0.004102899999999465, -2.0399999999180334e-05], [14.4278, 0.2391419999999993, 0.0035295000000008514, 0.00013929999999984233]),
];

fn eval_cubic(dx: f64, c: &[f64; 4]) -> f64 {
    c[0] + dx * (c[1] + dx * (c[2] + dx * c[3]))
}

fn eval_nchs1(pieces: &[(f32, f32, f32, [f64; 4])], x: f32) -> Option<f64> {
    pieces.iter().rfind(|p| x >= p.0 && x < p.1).map(|p| eval_cubic((x - p.2) as f64, &p.3))
}

fn eval_nchs_z(lo: f64, med: f64, hi: f64, val: f64) -> Option<(f32, f32)> {
    if med <= 0.0 || val <= 0.0 {
        return None;
    }
    let z = if val <= med {
        if med <= lo { return None; }
        (1.8807936 / (med - lo)) * (val - med)
    } else {
        if hi <= med { return None; }
        (1.8807936 / (hi - med)) * (val - med)
    };
    Some((z as f32, ((val / med) * 100.0) as f32))
}

#[allow(clippy::type_complexity)]
fn eval_nchs3(pieces: &[(f32, f32, f32, [f64; 4], [f64; 4], [f64; 4])], x: f32, val: f64) -> Option<(f32, f32)> {
    let p = pieces.iter().rfind(|p| x >= p.0 && x < p.1)?;
    let dx = (x - p.2) as f64;
    eval_nchs_z(eval_cubic(dx, &p.3), eval_cubic(dx, &p.4), eval_cubic(dx, &p.5), val)
}

fn norm_cdf_pct(z: f32) -> f32 {
    let x = z as f64 / std::f64::consts::SQRT_2;
    // Abramowitz & Stegun erf approximation (max error < 1.5e-7)
    let sign = if x < 0.0 { -1.0 } else { 1.0 };
    let ax = x.abs();
    let t = 1.0 / (1.0 + 0.3275911 * ax);
    let poly = t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429))));
    let erf = sign * (1.0 - poly * (-ax * ax).exp());
    (50.0 * (1.0 + erf)).clamp(0.0, 100.0) as f32
}

pub fn compute_anthro_metrics(lms: &[LmsRow], sex: &str, age_days: f32, weight_kg: f32, height_cm: f32) -> AnthroResult {
    compute_anthro_metrics_with_opts(lms, None, sex, age_days, weight_kg, height_cm, false, None, false)
}

#[allow(clippy::too_many_arguments, clippy::manual_range_contains)]
pub fn compute_anthro_metrics_with_opts(
    lms: &[LmsRow],
    who2005: Option<&[WhoLmsRow]>,
    sex: &str,
    age_days: f32,
    weight_kg: f32,
    height_cm: f32,
    edema: bool,
    measured_as: Option<&str>,
    use_nchs: bool,
) -> AnthroResult {
    let is_boy = sex.eq_ignore_ascii_case("m") || sex.eq_ignore_ascii_case("b") || sex.eq_ignore_ascii_case("boy");
    // Length vs standing height +-0.7 cm conversion around 730 days (0x2da) / 87 cm (0x49212a..0x492258)
    let mut eff_mode = match measured_as.map(|s| s.trim().to_ascii_lowercase()).as_deref() {
        Some("l") => 'l',
        Some("h") => 'h',
        _ => if age_days < 0.0 {
            if height_cm >= 87.0 { 'h' } else { 'l' }
        } else if age_days > 730.0 { 'h' } else { 'l' },
    };
    let mut adj_h = height_cm;
    if adj_h > 0.0 {
        if eff_mode == 'l' && age_days > 730.0 {
            adj_h -= 0.7;
            eff_mode = 'h';
        } else if eff_mode == 'h' && age_days >= 0.0 && age_days <= 730.0 {
            adj_h += 0.7;
            eff_mode = 'l';
        }
    }
    let bmi = if adj_h > 0.0 { weight_kg / ((adj_h / 100.0).powi(2)) } else { 0.0 };
    let age_months = age_days / 30.4375;

    let (w_res, h_res, wh_res, b_res) = if use_nchs {
        let valid_age = (0.0..6575.0).contains(&age_days);
        let wr = if !edema && valid_age && weight_kg > 0.0 {
            eval_nchs3(if is_boy { NCHS_WAZ_M } else { NCHS_WAZ_W }, age_months, weight_kg as f64)
        } else { None };
        let hr = if valid_age && adj_h > 0.0 {
            if is_boy {
                eval_nchs3(NCHS_HAZ_M, age_months, adj_h as f64)
            } else {
                match (eval_nchs1(NCHS_HAZ_W_LO, age_months), eval_nchs1(NCHS_HAZ_W_MED, age_months), eval_nchs1(NCHS_HAZ_W_HI, age_months)) {
                    (Some(lo), Some(med), Some(hi)) => eval_nchs_z(lo, med, hi, adj_h as f64),
                    _ => None,
                }
            }
        } else { None };
        let whr = if !edema && weight_kg > 0.0 && adj_h > 0.0 {
            if age_days > 730.0 || (age_days < 0.0 && adj_h >= 85.0) {
                if is_boy && age_months < 138.0 { eval_nchs3(NCHS_WHZ_STAND_M, adj_h, weight_kg as f64) }
                else if !is_boy && age_months <= 120.0 { eval_nchs3(NCHS_WHZ_STAND_W, adj_h, weight_kg as f64) }
                else { None }
            } else {
                eval_nchs3(if is_boy { NCHS_WHZ_LEN_M } else { NCHS_WHZ_LEN_W }, adj_h, weight_kg as f64)
            }
        } else { None };
        (wr, hr, whr, None)
    } else if let Some(who) = who2005.filter(|w| w.len() >= 13546 && (0.0..=1856.0).contains(&age_days)) {
        let day = age_days.round() as usize;
        let wr = if !edema && weight_kg > 0.0 {
            who2005_day(who, if is_boy { 0 } else { 1857 }, day, weight_kg as f64)
        } else { None };
        let hr = if adj_h > 0.0 {
            who2005_day(who, if is_boy { 3714 } else { 5571 }, day, adj_h as f64)
        } else { None };
        let whr = if !edema && weight_kg > 0.0 && adj_h > 0.0 {
            if eff_mode == 'l' {
                who2005_wh(who, if is_boy { 7428 } else { 8079 }, 45.0, 651, adj_h as f64, weight_kg as f64)
            } else {
                who2005_wh(who, if is_boy { 8730 } else { 9281 }, 65.0, 551, adj_h as f64, weight_kg as f64)
            }
        } else { None };
        let br = if !edema && bmi > 0.0 {
            who2005_day(who, if is_boy { 9832 } else { 11689 }, day, bmi as f64)
        } else { None };
        (wr, hr, whr, br)
    } else if lms.len() >= 1604 {
        let wfa = if is_boy { &lms[0..241] } else { &lms[241..482] };
        let hfa = if is_boy { &lms[482..723] } else { &lms[723..964] };
        let wfl = if is_boy { &lms[964..1023] } else { &lms[1023..1082] };
        let wfh = if is_boy { &lms[1082..1127] } else { &lms[1127..1172] };
        let bfa = if is_boy { &lms[1172..1388] } else { &lms[1388..1604] };

        let wr = if !edema { lms_interp_z(wfa, age_days, weight_kg) } else { None };
        let hr = lms_interp_z(hfa, age_days, adj_h);
        let whr = if edema {
            None
        } else if eff_mode == 'l' {
            lms_interp_z(wfl, adj_h, weight_kg).or_else(|| lms_interp_z(wfh, adj_h, weight_kg))
        } else {
            lms_interp_z(wfh, adj_h, weight_kg).or_else(|| lms_interp_z(wfl, adj_h, weight_kg))
        };
        let br = if !edema { lms_interp_z(bfa, age_days, bmi) } else { None };
        (wr, hr, whr, br)
    } else {
        (None, None, None, None)
    };

    AnthroResult {
        age_months,
        bmi,
        waz: w_res.map(|x| x.0),
        haz: h_res.map(|x| x.0),
        whz: wh_res.map(|x| x.0),
        bmiz: b_res.map(|x| x.0),
        w_pct_med: w_res.map(|x| x.1),
        h_pct_med: h_res.map(|x| x.1),
        wh_pct_med: wh_res.map(|x| x.1),
        w_pct: w_res.map(|x| norm_cdf_pct(x.0)),
        h_pct: h_res.map(|x| norm_cdf_pct(x.0)),
        wh_pct: wh_res.map(|x| norm_cdf_pct(x.0)),
        bmiz_pct: b_res.map(|x| norm_cdf_pct(x.0)),
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EplProfileMeta {
    pub rec_group_index: Option<usize>,
    pub name: String,
    pub energy_input: Option<EnergyInput>,
}

pub fn parse_epl_rec_and_profile(footer_lines: &[String]) -> EplProfileMeta {
    let f0 = footer_lines.first().map(String::as_str).unwrap_or("");
    let bytes = f0.as_bytes();
    if bytes.first() != Some(&b'a')
        || !bytes.get(1..3).is_some_and(|s| s.iter().all(|b| *b == b' ' || b.is_ascii_digit()))
    {
        return EplProfileMeta { rec_group_index: None, name: String::new(), energy_input: None };
    }
    let rec_group_index = f0
        .get(3..5)
        .and_then(|s| s.trim().parse::<usize>().ok())
        .and_then(|v| v.checked_sub(1));
    let mut name = String::new();
    let energy_input = (|| -> Option<EnergyInput> {
        let head = f0.split('#').next()?.trim_end();
        if head.len() < 14 {
            return None;
        }
        let height_cm = head.get(5..8)?.trim().parse::<f32>().ok()?;
        let weight_kg = head.get(8..11)?.trim().parse::<f32>().ok()?;
        let age = head.get(11..13)?.trim().parse::<u32>().ok()?;
        let sex_ch = head.as_bytes()[13].to_ascii_lowercase() as char;
        if height_cm <= 40.0 || weight_kg <= 5.0 || (sex_ch != 'w' && sex_ch != 'm') {
            return None;
        }
        let mut activity_minutes = vec![0.0_f32; 9];
        let mut activity_rates = vec![0.0, 2.0, 4.0, 8.0, 15.0, 25.0, 35.0, 45.0, 60.0];
        let segs: Vec<&str> = f0.split('#').skip(1).collect();
        for (i, seg) in segs.iter().take(9).enumerate() {
            if let Some(m) = seg.get(0..4).and_then(|s| s.trim().parse::<f32>().ok()) {
                activity_minutes[i] = m.max(0.0);
            }
            if let Some(r) = seg.get(4..6).and_then(|s| s.trim().parse::<f32>().ok()) {
                activity_rates[i] = r.max(0.0);
            }
        }
        if let Some(nm) = segs.get(10) {
            name = nm.trim().to_string();
        }
        let min_sum: f32 = activity_minutes.iter().sum();
        let pal_pct = segs.get(9).and_then(|s| s.trim().parse::<u32>().ok()).unwrap_or(100);
        let pal_index = if min_sum > 0.0 {
            99
        } else {
            match pal_pct {
                120 => 0,
                145 => 1,
                165 => 2,
                185 => 3,
                220 => 4,
                _ => 99,
            }
        };
        Some(EnergyInput {
            sex: sex_ch.to_string(),
            age,
            height_cm,
            weight_kg,
            pal_index,
            activity_rates,
            activity_minutes,
        })
    })();
    EplProfileMeta { rec_group_index, name, energy_input }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AnthroCurvePoint {
    pub x: f32,
    pub sd: [f32; 7], // -3, -2, -1, 0(Median), +1, +2, +3 SD
}

pub fn compute_anthro_curve_series(
    lms: &[LmsRow],
    who2005: Option<&[WhoLmsRow]>,
    sex: &str,
    metric: &str,
    use_nchs: bool,
) -> Vec<AnthroCurvePoint> {
    let is_boy = sex.eq_ignore_ascii_case("m") || sex.eq_ignore_ascii_case("b") || sex.eq_ignore_ascii_case("boy");
    let z_levels = [-3.0_f64, -2.0, -1.0, 0.0, 1.0, 2.0, 3.0];

    if use_nchs {
        let nchs_sd = |lo: f64, med: f64, hi: f64| -> [f32; 7] {
            let mut sd = [0.0_f32; 7];
            for (k, &z) in z_levels.iter().enumerate() {
                let v = if z <= 0.0 {
                    med + (z / 1.8807936) * (med - lo)
                } else {
                    med + (z / 1.8807936) * (hi - med)
                };
                sd[k] = v.max(0.0) as f32;
            }
            sd
        };
        if metric == "whz" {
            let len_tbl = if is_boy { NCHS_WHZ_LEN_M } else { NCHS_WHZ_LEN_W };
            let std_tbl = if is_boy { NCHS_WHZ_STAND_M } else { NCHS_WHZ_STAND_W };
            let max_h = if is_boy { 145 } else { 137 };
            return (49..=max_h)
                .step_by(2)
                .filter_map(|h_int| {
                    let h = h_int as f32;
                    let tbl = if h < 86.0 { len_tbl } else { std_tbl };
                    let p = tbl.iter().rfind(|p| h >= p.0 && h < p.1)?;
                    let dx = (h - p.2) as f64;
                    Some(AnthroCurvePoint {
                        x: h,
                        sd: nchs_sd(eval_cubic(dx, &p.3), eval_cubic(dx, &p.4), eval_cubic(dx, &p.5)),
                    })
                })
                .collect();
        }
        let mut months: Vec<f32> = (0..=213).step_by(3).map(|m| m as f32).collect();
        months.push(215.99);
        return months
            .into_iter()
            .filter_map(|m| {
                let sd = if metric == "haz" {
                    if is_boy {
                        let p = NCHS_HAZ_M.iter().rfind(|p| m >= p.0 && m < p.1)?;
                        let dx = (m - p.2) as f64;
                        nchs_sd(eval_cubic(dx, &p.3), eval_cubic(dx, &p.4), eval_cubic(dx, &p.5))
                    } else {
                        let lo = eval_nchs1(NCHS_HAZ_W_LO, m)?;
                        let med = eval_nchs1(NCHS_HAZ_W_MED, m)?;
                        let hi = eval_nchs1(NCHS_HAZ_W_HI, m)?;
                        nchs_sd(lo, med, hi)
                    }
                } else {
                    let tbl = if is_boy { NCHS_WAZ_M } else { NCHS_WAZ_W };
                    let p = tbl.iter().rfind(|p| m >= p.0 && m < p.1)?;
                    let dx = (m - p.2) as f64;
                    nchs_sd(eval_cubic(dx, &p.3), eval_cubic(dx, &p.4), eval_cubic(dx, &p.5))
                };
                Some(AnthroCurvePoint { x: m / 12.0, sd })
            })
            .collect();
    }

    let val_from_lms = |l: f64, m: f64, s: f64, z: f64| -> f32 {
        let v = if l.abs() < 1e-6 {
            m * (s * z).exp()
        } else {
            m * (1.0 + l * s * z).max(1e-6).powf(1.0 / l)
        };
        v as f32
    };

    if let Some(who) = who2005.filter(|w| w.len() >= 13546) {
        if metric == "whz" {
            let start = if is_boy { 7428 } else { 8079 };
            let slice = &who[start..start + 651];
            return (0..slice.len())
                .step_by(20)
                .map(|i| {
                    let r = &slice[i];
                    let mut sd = [0.0_f32; 7];
                    for (k, &z) in z_levels.iter().enumerate() {
                        sd[k] = val_from_lms(r.l, r.m, r.s, z);
                    }
                    AnthroCurvePoint { x: 45.0 + i as f32 * 0.1, sd }
                })
                .collect();
        }
        let start = match metric {
            "haz" => if is_boy { 3714 } else { 5571 },
            _ => if is_boy { 0 } else { 1857 },
        };
        let slice = &who[start..start + 1857];
        return (0..slice.len())
            .step_by(60)
            .map(|d| {
                let r = &slice[d];
                let mut sd = [0.0_f32; 7];
                for (k, &z) in z_levels.iter().enumerate() {
                    sd[k] = val_from_lms(r.l, r.m, r.s, z);
                }
                AnthroCurvePoint { x: d as f32 / 30.4375, sd }
            })
            .collect();
    }

    if lms.len() < 1604 {
        return Vec::new();
    }
    let (slice, is_height_x) = match metric {
        "haz" => (if is_boy { &lms[482..723] } else { &lms[723..964] }, false),
        "whz" => (if is_boy { &lms[964..1023] } else { &lms[1023..1082] }, true),
        _ => (if is_boy { &lms[0..241] } else { &lms[241..482] }, false),
    };
    slice
        .iter()
        .step_by(if is_height_x { 2 } else { 6 })
        .filter(|r| if is_height_x { r.x <= 120.0 } else { r.x <= 1856.0 })
        .map(|r| {
            let mut sd = [0.0_f32; 7];
            for (k, &z) in z_levels.iter().enumerate() {
                sd[k] = val_from_lms(r.l as f64, r.m as f64, r.s as f64, z);
            }
            AnthroCurvePoint { x: if is_height_x { r.x } else { r.x / 30.4375 }, sd }
        })
        .collect()
}

#[derive(Debug, Default, Clone, PartialEq)]
pub struct WinebisDefaults {
    pub rec_file_hint: Option<String>,
    pub use_12_30_58: Option<bool>,
    pub kcal: Option<bool>,
    pub show_portion_col: Option<bool>,
    pub print_with_diagram: Option<bool>,
    pub printout_template: Option<String>,
    pub print_indices: Option<[i32; 2]>,
    pub default_display_indices: Option<Vec<usize>>,
    pub default_presets: Option<Vec<(String, Vec<usize>)>>,
}

fn read_short_string(buf: &[u8], off: usize, max_len: usize) -> Option<String> {
    if buf.len() <= off {
        return None;
    }
    let ln = (buf[off] as usize).min(buf.len() - off - 1).min(max_len);
    Some(decode_cp1252(&buf[off + 1..off + 1 + ln]).trim().to_string())
}

fn read_nutrient_list(wb: &[u8], off: usize) -> Option<Vec<usize>> {
    if wb.len() < off + NUM_NUTRIENTS {
        return None;
    }
    let mut out = Vec::new();
    for &b in &wb[off..off + NUM_NUTRIENTS] {
        if b == 0 {
            break;
        }
        let idx = (b as usize) - 1;
        if idx < NUM_NUTRIENTS && !out.contains(&idx) {
            out.push(idx);
        }
    }
    Some(out)
}

/// Parses startup Option defaults from Native `winebis.ini` (`PTR_DAT_0057f3f4`, 4455 B per slot).
pub fn parse_winebis_defaults(wb: &[u8]) -> WinebisDefaults {
    let kcal = if wb.len() >= 0x55 {
        let f = f32::from_le_bytes([wb[0x51], wb[0x52], wb[0x53], wb[0x54]]);
        (f.is_finite() && f > 0.0).then_some(f > 2.0)
    } else {
        None
    };
    let default_display_indices = read_nutrient_list(wb, 0x57).filter(|v| !v.is_empty());
    let default_presets = (wb.len() >= 0x256 + 7 * NUM_NUTRIENTS).then(|| {
        nutrient_presets()
            .into_iter()
            .enumerate()
            .map(|(i, (def_name, def_indices))| {
                let name = read_short_string(wb, 0x137 + i * 0x29, 40)
                    .filter(|s| !s.is_empty())
                    .unwrap_or_else(|| def_name.to_string());
                let indices = read_nutrient_list(wb, 0x256 + i * NUM_NUTRIENTS)
                    .filter(|v| !v.is_empty())
                    .unwrap_or(def_indices);
                (name, indices)
            })
            .collect()
    });
    let use_12_30_58 = (wb.len() > 0x0C92).then(|| wb[0x0C92] == b'B');
    let rec_file_hint = read_short_string(wb, 0x0D9F, 50).filter(|s| !s.is_empty());
    let printout_template = read_short_string(wb, 0x0DE1, 80);
    let print_with_diagram = (wb.len() > 0x0E32).then(|| wb[0x0E32] == b'g');
    let print_indices = if wb.len() > 0x0E35 && wb[0x0E34] > 0 && wb[0x0E35] > 0 {
        let map_col = |b: u8| -> i32 {
            if (b as usize) <= NUM_NUTRIENTS {
                (b - 1) as i32
            } else {
                -1
            }
        };
        Some([map_col(wb[0x0E34]), map_col(wb[0x0E35])])
    } else {
        None
    };
    let show_portion_col = (wb.len() > 0x0ED8).then(|| wb[0x0ED8] != 0);

    WinebisDefaults {
        rec_file_hint,
        use_12_30_58,
        kcal,
        show_portion_col,
        print_with_diagram,
        printout_template,
        print_indices,
        default_display_indices,
        default_presets,
    }
}

pub fn validate_external_url(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed.len() > 2048 {
        return Err("Invalid external URL length".into());
    }
    if trimmed.chars().any(|c| c.is_control() || c.is_whitespace()) {
        return Err("External URL contains invalid whitespace or control characters".into());
    }
    let lower = trimmed.to_ascii_lowercase();
    if let Some(rest) = lower.strip_prefix("http://").or_else(|| lower.strip_prefix("https://")) {
        if rest.is_empty() || rest.starts_with('/') || rest.starts_with('?') || rest.starts_with('#') {
            return Err("External URL must include a valid host".into());
        }
        return Ok(trimmed.to_string());
    }
    if let Some(addr) = lower.strip_prefix("mailto:") {
        let Some((local, domain_part)) = addr.split_once('@') else {
            return Err("Mailto URL must include an email address".into());
        };
        let domain = domain_part.split('?').next().unwrap_or(domain_part);
        if local.is_empty() || domain.is_empty() || !domain.contains('.') || domain.starts_with('.') || domain.ends_with('.') {
            return Err("Invalid email address in mailto URL".into());
        }
        return Ok(trimmed.to_string());
    }
    Err("Unsupported URL scheme; only http://, https://, and mailto: are allowed".into())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn orig_dir() -> std::path::PathBuf {
        if let Some(p) = std::env::var_os("NUTRISURVEY_DATA_DIR") {
            return std::path::PathBuf::from(p);
        }
        for rel in [
            "../NUTRISURVEY",
            "../../NUTRISURVEY",
            "../NUTRISURVEY-RE/00-original",
            "../../NUTRISURVEY-RE/00-original",
        ] {
            let p = Path::new(rel);
            if p.join("bls.dat").exists() {
                return p.to_path_buf();
            }
        }
        std::path::PathBuf::from("NUTRISURVEY_DATA_UNSET")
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
        let (headings, occupations, sports) = parse_sprache_extras(&dir.join("sprache.dat")).unwrap();
        assert_eq!(headings[0], "BREAKFAST");
        assert!(!occupations.is_empty());
        assert!(!sports.is_empty());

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

        // FA: raw bls.dat nutrients per 100 g (FormActivate 0x55a8c0), regardless of row grams
        let fa = analyze_single_food(&rows, first_food_idx, &by_code, &foods, &meta, None, &DEFAULT_DISPLAY_INDICES, true, false, None);
        let expected_100 = f.nutrients[0] / KCAL_FACTOR;
        assert!((fa.rows[0].amount - expected_100).abs() < 0.05);

        // MA: meal block without dividing by days (TMain__Zwischenanalyse)
        let ma = analyze_meal(&rows, first_food_idx, &by_code, &foods, &meta, None, &DEFAULT_DISPLAY_INDICES, true, 1, false, None);
        assert!(ma.rows[0].amount > 0.0 && ma.rows[0].amount < 1257.5);
        let ma2 = analyze_meal(&rows, first_food_idx, &by_code, &foods, &meta, None, &DEFAULT_DISPLAY_INDICES, true, 2, false, None);
        assert!((ma2.rows[0].amount - ma.rows[0].amount).abs() < 0.05);

        // Grid roundtrip preserves food items, portions, and 3-line footer comment
        let mut footer_with_comment = footer.clone();
        while footer_with_comment.len() < 3 {
            footer_with_comment.push(String::new());
        }
        footer_with_comment[2] = "Low salt note".to_string();
        let exported = export_diet_epl_grid(&rows, &footer_with_comment);
        let tmp = std::env::temp_dir().join("nutrisurvey_grid_rt.epl");
        fs::write(&tmp, encode_cp1252(&exported)).unwrap();
        let (reloaded, rel_footer) = parse_diet_epl_grid(&tmp, &by_code, &foods).unwrap();
        let _ = fs::remove_file(&tmp);
        assert_eq!(rows_to_diet_items(&reloaded).len(), 30);
        assert_eq!(rel_footer.get(2).map(String::as_str), Some("Low salt note"));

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
        assert!(eo.recommended_kcal > 1100.0 && eo.recommended_kcal < 2600.0);
        let eo_24h = compute_energy_requirement(&EnergyInput {
            sex: "w".into(),
            age: 15,
            height_cm: 120.0,
            weight_kg: 30.0,
            pal_index: 99,
            activity_rates: vec![0.0, 2.0],
            activity_minutes: vec![420.0, 1020.0],
        });
        assert!((eo_24h.activity_kj - 1020.0).abs() < 0.1);

        let deck = parse_deckung(&dir.join("DECKUNG.DAT")).unwrap();
        assert!(!deck.is_empty());
        let hits = search_foods_advanced(&foods, "1", &[], &[], false, true, 10.0, false, &[0, 2], "none", 10);
        assert_eq!(hits[0].row_no, 1);
        assert_eq!(hits[0].extra_values.len(), 2);

        // Sort energy across full database before truncating to top 5
        let top_e = search_foods_advanced(&foods, "", &[], &[], false, true, 10.0, false, &[], "energy", 5);
        assert_eq!(top_e.len(), 5);
        assert!(top_e[0].energy_kcal >= top_e[1].energy_kcal && top_e[0].row_no > 200);

        let stats = compute_nutrient_stats(&foods);
        assert!(stats[0][0] > stats[0][1] && stats[0][1] > 0.0);
        assert!(stats[0][2] > 0.0 && stats[0][3] > 0.0);

        let recipes = parse_rezepte(&dir.join("rezepte.dat")).unwrap();
        assert!(!recipes.is_empty());

        let curve = simulate_weight_curve(&WeightCurveInput {
            profile: EnergyInput {
                sex: "w".into(),
                age: 22,
                height_cm: 165.0,
                weight_kg: 70.0,
                pal_index: 1,
                activity_rates: vec![],
                activity_minutes: vec![],
            },
            diet1_kcal: 1200.0,
            diet2_kcal: 1500.0,
            target_weight_kg: 60.0,
            is_gain: false,
        });
        assert!(curve.weeks1 > 0.0 && curve.weeks2 > curve.weeks1);
    }

    #[test]
    fn rcd_save_roundtrip_criteria_search_and_food_groups() {
        let dir = orig_dir();
        if !dir.exists() {
            return;
        }
        let (meta, units) = parse_sprache(&dir.join("sprache.dat")).unwrap();
        let foods = parse_bls(&dir.join("bls.dat"), &units).unwrap();
        let by_code: HashMap<String, usize> = foods.iter().enumerate().map(|(i, f)| (f.code.clone(), i)).collect();
        let groups_meta = parse_gruppen(&dir.join("gruppen.dat")).unwrap();
        let dge = parse_rcd(&dir.join("dge2000.rcd")).unwrap();

        // 1. save_rcd binary roundtrip
        let mut modified = dge.clone();
        modified[0].nutrients[2] = 55.5;
        let tmp_rcd = std::env::temp_dir().join("nutrisurvey_rcd_rt.rcd");
        save_rcd(&tmp_rcd, &modified).unwrap();
        let reloaded_rcd = parse_rcd(&tmp_rcd).unwrap();
        let _ = fs::remove_file(&tmp_rcd);
        assert_eq!(reloaded_rcd.len(), dge.len());
        assert_eq!(reloaded_rcd[0].label, dge[0].label);
        assert!((reloaded_rcd[0].nutrients[2] - 55.5).abs() < 0.01);

        // 2. search_foods_advanced operators: >, <, = (with tolerance), density, normal portion
        let gt_prot = search_foods_advanced(
            &foods, "", &[],
            &[NutrientCriterion { nutrient_index: 2, op: ">".into(), value: 25.0 }],
            false, true, 10.0, false, &[], "none", 20,
        );
        assert!(!gt_prot.is_empty() && gt_prot.iter().all(|h| h.protein_g > 25.0));

        let eq_kcal = search_foods_advanced(
            &foods, "", &["F".into()],
            &[NutrientCriterion { nutrient_index: 0, op: "=".into(), value: 50.0 }],
            false, true, 10.0, false, &[], "none", 50,
        );
        assert!(!eq_kcal.is_empty() && eq_kcal.iter().all(|h| (h.energy_kcal - 50.0).abs() <= 5.05));

        let dense_c = search_foods_advanced(
            &foods, "", &[],
            &[NutrientCriterion { nutrient_index: 27, op: "density".into(), value: 1.0 }],
            true, true, 10.0, true, &[], "none", 20,
        );
        assert!(!dense_c.is_empty());

        // 2b. Native 1.4.1 TSearch modes & group stats
        let f_stats = compute_nutrient_stats_for_groups(&foods, &["F".into()]);
        assert_eq!(f_stats.len(), NUM_NUTRIENTS);
        assert!(f_stats[0][0] > 0.0 && f_stats[0][1] > 0.0);

        let nat_d = search_foods_nutrients_native(
            &foods, "d", &["F".into()],
            &[NutrientCriterion { nutrient_index: 27, op: "density".into(), value: 0.0 }],
            false, true,
        );
        assert!(!nat_d.is_empty() && nat_d[0].values[0] >= nat_d.last().unwrap().values[0]);

        let nat_eq = search_foods_nutrients_native(
            &foods, "=", &["F".into()],
            &[NutrientCriterion { nutrient_index: 0, op: "=".into(), value: 50.0 }],
            false, true,
        );
        assert!(!nat_eq.is_empty() && nat_eq.iter().all(|r| r.values[0] > 0.0 && r.values[0] < 10000.0));
        assert!(nat_eq[0].values[0] <= nat_eq.last().unwrap().values[0]);

        let nat_e = search_foods_nutrients_native(
            &foods, "e", &[],
            &[NutrientCriterion { nutrient_index: 2, op: ">".into(), value: 25.0 }],
            true, true,
        );
        assert!(!nat_e.is_empty() && nat_e[0].values[0] >= nat_e.last().unwrap().values[0]);

        let nat_m = search_foods_nutrients_native(
            &foods, "m", &[],
            &[
                NutrientCriterion { nutrient_index: 2, op: ">".into(), value: 20.0 },
                NutrientCriterion { nutrient_index: 3, op: "<".into(), value: 15.0 },
            ],
            false, true,
        );
        assert!(!nat_m.is_empty() && nat_m.iter().all(|r| r.values.len() == 2 && r.values[0] > 20.0 && r.values[1] < 15.0));

        // 3. compute_food_group_distribution & use_12_30_58 target analysis
        let items = parse_diet_epl(&dir.join("diet.epl"), &by_code, &foods).unwrap();
        let dist = compute_food_group_distribution(&items, &by_code, &foods, &groups_meta, &[0, 2], true);
        assert!(!dist.is_empty());
        let sum_e_pct: f32 = dist.iter().map(|r| r.pct_values[0]).sum();
        assert!((sum_e_pct - 100.0).abs() < 0.5);

        let a_123058 = analyze_plan_with_indices(
            &items, &by_code, &foods, &meta, Some(&dge[0]), &DEFAULT_DISPLAY_INDICES, true, 1, true, Some(2000.0),
        );
        assert!((a_123058.rows[0].recommended.unwrap() - 2000.0).abs() < 0.5);
    }

    #[test]
    fn bls_save_retention_recipe_and_anthro_lms_roundtrip() {
        let dir = orig_dir();
        if !dir.exists() {
            return;
        }
        let (_meta, units) = parse_sprache(&dir.join("sprache.dat")).unwrap();
        let foods = parse_bls(&dir.join("bls.dat"), &units).unwrap();
        let by_code: HashMap<String, usize> = foods.iter().enumerate().map(|(i, f)| (f.code.clone(), i)).collect();

        // 1. save_bls lossless binary size & record roundtrip (including synonyms & has_picture 0x483)
        let mut foods_rt = foods.clone();
        foods_rt[0].synonyms = "Whole wheat bread; Vollkornbrot".into();
        foods_rt[0].has_picture = true;
        let orig_pic_count = foods.iter().filter(|f| f.has_picture).count();
        assert!(orig_pic_count > 0);
        let tmp_bls = std::env::temp_dir().join("nutrisurvey_bls_rt.dat");
        save_bls(&tmp_bls, &units, &foods_rt).unwrap();
        let bytes = fs::read(&tmp_bls).unwrap();
        assert_eq!(bytes.len(), foods_rt.len() * BLS_RECORD_SIZE);
        let reloaded_bls = parse_bls(&tmp_bls, &units).unwrap();
        let _ = fs::remove_file(&tmp_bls);
        assert_eq!(reloaded_bls[0].code, foods_rt[0].code);
        assert_eq!(reloaded_bls[0].synonyms, "Whole wheat bread; Vollkornbrot");
        assert!(reloaded_bls[0].has_picture);
        assert_eq!(reloaded_bls.iter().skip(1).filter(|f| f.has_picture).count(), foods.iter().skip(1).filter(|f| f.has_picture).count());
        assert_eq!(reloaded_bls[0].portions.len(), foods[0].portions.len());

        // 1b. lm_info.dat read/write roundtrip & rezepte.dat delete check/prune (1.4.2)
        let tmp_lmi = std::env::temp_dir().join("nutrisurvey_lm_info_test.dat");
        let _ = fs::remove_file(&tmp_lmi);
        write_lm_info_entry(&tmp_lmi, "B101000", "Wholemeal bread", "Line one\nLine two").unwrap();
        write_lm_info_entry(&tmp_lmi, "Z000001", "Extra food", "Z note").unwrap();
        assert_eq!(read_lm_info_entry(&tmp_lmi, "B101000").unwrap(), "Line one\nLine two");
        write_lm_info_entry(&tmp_lmi, "B101000", "Wholemeal bread", "Updated note").unwrap();
        assert_eq!(read_lm_info_entry(&tmp_lmi, "B101000").unwrap(), "Updated note");
        assert_eq!(read_lm_info_entry(&tmp_lmi, "Z000001").unwrap(), "Z note");
        let _ = fs::remove_file(&tmp_lmi);
        let _ = fs::remove_file(tmp_lmi.with_extension("bak"));

        let tmp_rez = std::env::temp_dir().join("nutrisurvey_rez_prune_test.dat");
        fs::write(
            &tmp_rez,
            encode_cp1252("100\t_999999\tDeleted Rec\r\nZusammensetzung:\r\n50\tF110121\tApple\r\n\r\n\r\n100\t_KEEP01\tKept Rec\r\nZusammensetzung:\r\n50\tB101000\tBread\r\n\r\n\r\n"),
        )
        .unwrap();
        assert!(is_food_code_used_in_rezepte(&tmp_rez, "F110121").unwrap());
        assert!(!is_food_code_used_in_rezepte(&tmp_rez, "F110").unwrap());
        assert!(!is_food_code_used_in_rezepte(&tmp_rez, "_999999").unwrap());
        assert!(!is_food_code_used_in_rezepte(&tmp_rez, "C101000").unwrap());
        let mut foods_keep = foods[..1].to_vec();
        let mut kept_rec = foods[0].clone();
        kept_rec.code = "_KEEP01".into();
        foods_keep.push(kept_rec);
        let pruned = prune_rezepte_against_foods(&tmp_rez, &foods_keep).unwrap();
        assert!(pruned);
        let rez_after = fs::read_to_string(&tmp_rez).unwrap();
        assert!(!rez_after.contains("_999999") && rez_after.contains("_KEEP01"));
        let _ = fs::remove_file(&tmp_rez);
        let _ = fs::remove_file(tmp_rez.with_extension("bak"));

        // 2. retention schemes + compute_recipe_nutrients
        let schemes = parse_retention_schemes(&dir.join("Naehrstoff_Erhaltung.dat")).unwrap();
        assert_eq!(schemes.len(), 15);
        assert!((schemes[0].yield_ratio - 0.9).abs() < 0.01);
        let ing = vec![RecipeIngredient { grams: 100.0, code: foods[0].code.clone(), name: foods[0].name.clone(), notes: String::new() }];
        let nuts = compute_recipe_nutrients(&ing, &by_code, &foods, schemes[0].yield_ratio, &schemes[0].factors);
        assert!(nuts[0] > 0.0);

        // 3. CDC 2000 LMS ant_new.dat & anthro_data.dat
        let lms = parse_ant_new(&dir.join("ant_new.dat")).unwrap();
        assert_eq!(lms.len(), 1604);
        let m = compute_anthro_metrics(&lms, "m", 1460.0, 16.6, 100.0);
        assert!(m.waz.is_some() && m.haz.is_some() && m.bmiz.is_some());
        assert!(m.waz.unwrap().abs() < 3.0);
    }

    fn native_dir() -> std::path::PathBuf {
        orig_dir()
    }

    #[test]
    fn scenario1_golden_master_diet_epl_per_row_and_totals() {
        let dir = native_dir();
        if !dir.exists() { return; }
        let (meta, units) = parse_sprache(&dir.join("sprache.dat")).unwrap();
        let foods = parse_bls(&dir.join("bls.dat"), &units).unwrap();
        let by_code: HashMap<String, usize> = foods.iter().enumerate().map(|(i, f)| (f.code.clone(), i)).collect();
        let (rows, _) = parse_diet_epl_grid(&dir.join("diet.epl"), &by_code, &foods).unwrap();
        let row_vals = compute_row_values(&rows, &DEFAULT_DISPLAY_INDICES, &by_code, &foods, true);

        // Anchor row: Tea (beverage) 300g
        let tea_idx = rows.iter().position(|r| r.code == "N600100").unwrap();
        assert_eq!(format!("{:.1}", row_vals[tea_idx].nutrients[0].unwrap()), "1.4");
        assert_eq!(format!("{:.1}", row_vals[tea_idx].nutrients[1].unwrap()), "299.4");
        assert_eq!(format!("{:.1}", row_vals[tea_idx].nutrients[2].unwrap()), "0.3");

        // Rust {:.1} uses IEEE round-half-to-even (matches Delphi FloatToStrF on .x5 ties)
        let apple75 = rows.iter().position(|r| r.code == "F110111" && (r.grams - 75.0).abs() < 0.01).unwrap();
        let sodium_pos = DEFAULT_DISPLAY_INDICES.iter().position(|&x| x == 28).unwrap();
        assert_eq!(format!("{:.1}", row_vals[apple75].nutrients[sodium_pos].unwrap()), "2.2");

        let dge = parse_rcd(&dir.join("dge2000.rcd")).unwrap();
        let items = rows_to_diet_items(&rows);
        let analysis = analyze_plan(&items, &by_code, &foods, &meta, Some(&dge[0]), true, 1, false, None);
        for (idx, exp) in [
            (0usize, "1257.5"), (1, "2200.7"), (2, "66.2"), (3, "38.4"),
            (4, "157.8"), (5, "32.3"), (9, "2423.1"), (28, "785.5"), (35, "12.0"), (36, "7.7"),
        ] {
            let r = analysis.rows.iter().find(|x| x.index == idx).unwrap();
            assert_eq!(format!("{:.1}", r.amount), exp, "idx={idx}");
        }
        assert_eq!(analysis.macro_pct.protein.round() as i32, 22);
        assert_eq!(analysis.macro_pct.fat.round() as i32, 27);
        assert_eq!(analysis.macro_pct.carb.round() as i32, 51);
    }

    #[test]
    fn scenario2_grid_amount_portion_and_days() {
        let dir = native_dir();
        if !dir.exists() { return; }
        let (meta, units) = parse_sprache(&dir.join("sprache.dat")).unwrap();
        let foods = parse_bls(&dir.join("bls.dat"), &units).unwrap();
        let by_code: HashMap<String, usize> = foods.iter().enumerate().map(|(i, f)| (f.code.clone(), i)).collect();
        let f_idx = by_code["B101000"]; // Wholemeal bread
        let food = &foods[f_idx];

        let rows = vec![
            GridRow { kind: GridRowKind::Heading, code: String::new(), name: "BREAKFAST".into(), grams: 0.0, portion: String::new(), meal: "BREAKFAST".into() },
            GridRow { kind: GridRowKind::Food, code: "B101000".into(), name: food.name.clone(), grams: 12.5, portion: String::new(), meal: "BREAKFAST".into() },
            GridRow { kind: GridRowKind::Food, code: "N600100".into(), name: "Tea".into(), grams: 0.0, portion: String::new(), meal: "BREAKFAST".into() },
            GridRow { kind: GridRowKind::Empty, code: String::new(), name: String::new(), grams: 0.0, portion: String::new(), meal: "BREAKFAST".into() },
        ];
        let rv = compute_row_values(&rows, &DEFAULT_DISPLAY_INDICES, &by_code, &foods, true);
        let exp_125 = (food.nutrients[0] / KCAL_FACTOR) * 0.125;
        assert!((rv[1].energy.unwrap() - exp_125).abs() < 1e-4);
        assert_eq!(rv[2].energy, Some(0.0));
        assert_eq!(rv[3].energy, None);

        // Portion multiplier: 3x default portion vs 1x, and Days=3 divisor
        let mut p_rows = rows.clone();
        p_rows[1].grams = food.default_portion_g * 3.0;
        let a_d1 = analyze_plan(&rows_to_diet_items(&p_rows), &by_code, &foods, &meta, None, true, 1, false, None);
        let a_d3 = analyze_plan(&rows_to_diet_items(&p_rows), &by_code, &foods, &meta, None, true, 3, false, None);
        assert!((a_d3.rows[0].amount * 3.0 - a_d1.rows[0].amount).abs() < 0.05);
        // FA mode reports per 100 g regardless of Days or row grams
        let fa_d3 = analyze_single_food(&p_rows, 1, &by_code, &foods, &meta, None, &DEFAULT_DISPLAY_INDICES, true, false, None);
        assert!((fa_d3.rows[0].amount - (food.nutrients[0] / KCAL_FACTOR)).abs() < 0.05);
    }

    #[test]
    fn scenario3_display_options_modes_and_rec_groups() {
        let dir = native_dir();
        if !dir.exists() { return; }
        let (meta, units) = parse_sprache(&dir.join("sprache.dat")).unwrap();
        let foods = parse_bls(&dir.join("bls.dat"), &units).unwrap();
        let by_code: HashMap<String, usize> = foods.iter().enumerate().map(|(i, f)| (f.code.clone(), i)).collect();
        let (rows, _) = parse_diet_epl_grid(&dir.join("diet.epl"), &by_code, &foods).unwrap();
        let items = rows_to_diet_items(&rows);
        let dge = parse_rcd(&dir.join("dge2000.rcd")).unwrap();

        // Group 0 (Women 19-24, 1900 kcal) vs Group 4 (Men 19-24, 2500 kcal)
        let a_w = analyze_plan(&items, &by_code, &foods, &meta, Some(&dge[0]), true, 1, false, None);
        let a_m = analyze_plan(&items, &by_code, &foods, &meta, Some(&dge[4]), true, 1, false, None);
        assert!((a_w.rows[0].pct_of_rec.unwrap() - (1257.5 / 1900.0 * 100.0)).abs() < 0.1);
        assert!((a_m.rows[0].pct_of_rec.unwrap() - (1257.5 / 2500.0 * 100.0)).abs() < 0.1);
        // Alcohol has no DGE recommendation -> None in A% ('   -')
        let alc_row = a_w.rows.iter().find(|r| r.index == 8).unwrap();
        assert_eq!(alc_row.pct_of_rec, None);

        // MA Lunch block differs from Breakfast and TA total
        let lunch_row = rows.iter().position(|r| r.code == "V416111").unwrap();
        let ma_lunch = analyze_meal(&rows, lunch_row, &by_code, &foods, &meta, Some(&dge[0]), &DEFAULT_DISPLAY_INDICES, true, 1, false, None);
        let fa_chicken = analyze_single_food(&rows, lunch_row, &by_code, &foods, &meta, Some(&dge[0]), &DEFAULT_DISPLAY_INDICES, true, false, None);
        assert!(ma_lunch.rows[0].amount > fa_chicken.rows[0].amount);
        assert!(ma_lunch.rows[0].amount < a_w.rows[0].amount);

        // 12/30/58 Calculated mode using Recommended target energy (2036 kcal)
        let a_calc = analyze_plan(&items, &by_code, &foods, &meta, Some(&dge[0]), true, 1, true, Some(2036.0));
        let prot_rec = a_calc.rows.iter().find(|r| r.index == 2).unwrap().recommended.unwrap();
        let exp_prot = ((2036.0 * KCAL_FACTOR * 12.0) / 1700.0).min(80.0);
        assert!((prot_rec - exp_prot).abs() < 0.05);
    }

    #[test]
    fn scenario4_energy_requirement_native_anchors() {
        let eo = compute_energy_requirement(&EnergyInput {
            sex: "w".into(),
            age: 37,
            height_cm: 170.0,
            weight_kg: 65.0,
            pal_index: 99,
            activity_rates: vec![0.0, 2.0, 4.0],
            activity_minutes: vec![420.0, 1020.0, 0.0],
        });
        assert_eq!(eo.bmr_kcal.round() as i32, 1469);
        assert_eq!(eo.activity_kcal.round() as i32, 528);
        assert_eq!(eo.total_kcal.round() as i32, 1997);
        assert_eq!(format!("{:.1}", eo.bmi), "22.5");
        assert_eq!(format!("{:.1}", (eo.bmi_opt_low + eo.bmi_opt_high) / 2.0), "23.2");
        assert_eq!(eo.recommended_kcal.round() as i32, 2036);

        // PAL very light (1.2x) and light (1.45x)
        let pal0 = compute_energy_requirement(&EnergyInput {
            sex: "w".into(), age: 37, height_cm: 170.0, weight_kg: 65.0, pal_index: 0,
            activity_rates: vec![], activity_minutes: vec![],
        });
        let pal1 = compute_energy_requirement(&EnergyInput {
            sex: "w".into(), age: 37, height_cm: 170.0, weight_kg: 65.0, pal_index: 1,
            activity_rates: vec![], activity_minutes: vec![],
        });
        assert_eq!(pal0.total_kcal.round() as i32, 1763);
        assert_eq!(pal1.total_kcal.round() as i32, 2130);

        // Adding 60 min [4] Light work (auto-reduces Sitting 1020 -> 960)
        let eo_walk = compute_energy_requirement(&EnergyInput {
            sex: "w".into(), age: 37, height_cm: 170.0, weight_kg: 65.0, pal_index: 99,
            activity_rates: vec![0.0, 2.0, 4.0],
            activity_minutes: vec![420.0, 960.0, 60.0],
        });
        assert_eq!(eo_walk.activity_kcal.round() as i32, 559);
        assert_eq!(eo_walk.total_kcal.round() as i32, 2028);
    }

    #[test]
    fn scenario5_calculations_recipes_search_and_anthro() {
        let dir = native_dir();
        if !dir.exists() { return; }
        let (_meta, units) = parse_sprache(&dir.join("sprache.dat")).unwrap();
        let foods = parse_bls(&dir.join("bls.dat"), &units).unwrap();
        let by_code: HashMap<String, usize> = foods.iter().enumerate().map(|(i, f)| (f.code.clone(), i)).collect();

        // Recipe with NE01 retention (yield 0.9) increases energy density by ~1/0.9
        let schemes = parse_retention_schemes(&dir.join("Naehrstoff_Erhaltung.dat")).unwrap();
        let apple_code = "F110121";
        let apple_e = foods[by_code[apple_code]].nutrients[0];
        let rec_nuts = compute_recipe_nutrients(
            &[RecipeIngredient { grams: 100.0, code: apple_code.into(), name: "Apple".into(), notes: String::new() }],
            &by_code, &foods, schemes[0].yield_ratio, &schemes[0].factors,
        );
        assert!((rec_nuts[0] - (apple_e * schemes[0].factors[0] / schemes[0].yield_ratio)).abs() < 0.05);

        // Normal portion Food Search scales energy_kcal/protein_g/fat_g/carb_g consistently
        let hits_100 = search_foods_advanced(&foods, "C133001", &[], &[], false, true, 10.0, false, &[0], "none", 5);
        let hits_por = search_foods_advanced(&foods, "C133001", &[], &[], true, true, 10.0, false, &[0], "none", 5);
        let sc = hits_100[0].default_portion_g / 100.0;
        assert!((hits_por[0].energy_kcal - hits_100[0].energy_kcal * sc).abs() < 0.05);
        assert!((hits_por[0].energy_kcal - hits_por[0].extra_values[0].unwrap()).abs() < 0.05);

        // Anthro LMS Girl (f) & Boy (m) from anthro_data.dat
        let children = parse_anthro_children(&dir.join("anthro_data.dat")).unwrap();
        assert_eq!(children.len(), 2);
        let lms = parse_ant_new(&dir.join("ant_new.dat")).unwrap();
        let girl = compute_anthro_metrics(&lms, &children[1].sex, 735.0, 11.9, 83.5);
        assert!(girl.waz.is_some() && girl.whz.is_some());
    }

    #[test]
    fn scenario6_epl_roundtrip_preserves_decimals_meals_and_footers() {
        let dir = native_dir();
        if !dir.exists() { return; }
        let (_meta, units) = parse_sprache(&dir.join("sprache.dat")).unwrap();
        let foods = parse_bls(&dir.join("bls.dat"), &units).unwrap();
        let by_code: HashMap<String, usize> = foods.iter().enumerate().map(|(i, f)| (f.code.clone(), i)).collect();

        let rows = vec![
            GridRow { kind: GridRowKind::Heading, code: String::new(), name: "BREAKFAST".into(), grams: 0.0, portion: String::new(), meal: "BREAKFAST".into() },
            GridRow { kind: GridRowKind::Food, code: "B601011".into(), name: foods[by_code["B601011"]].name.clone(), grams: 0.25, portion: "1 Slice thin".into(), meal: "BREAKFAST".into() },
            GridRow { kind: GridRowKind::Heading, code: String::new(), name: "1. BREAK".into(), grams: 0.0, portion: String::new(), meal: "1. BREAK".into() },
            GridRow { kind: GridRowKind::Food, code: "F110111".into(), name: foods[by_code["F110111"]].name.clone(), grams: 12.5, portion: String::new(), meal: "1. BREAK".into() },
            GridRow { kind: GridRowKind::Heading, code: String::new(), name: "LUNCH".into(), grams: 0.0, portion: String::new(), meal: "LUNCH".into() },
            GridRow { kind: GridRowKind::Food, code: "N600100".into(), name: foods[by_code["N600100"]].name.clone(), grams: 300.0, portion: String::new(), meal: "LUNCH".into() },
        ];
        // Test 1: footer without 'a ' line (Record Info comment only)
        let footer_no_a = vec!["\t\t".to_string(), "\t\t".to_string(), "Patient note CP1252 ü".to_string()];
        let exp1 = export_diet_epl_grid(&rows, &footer_no_a);
        let tmp1 = std::env::temp_dir().join("ns_sc6_noa.epl");
        fs::write(&tmp1, encode_cp1252(&exp1)).unwrap();
        let (rel1, rf1) = parse_diet_epl_grid(&tmp1, &by_code, &foods).unwrap();
        let _ = fs::remove_file(&tmp1);
        assert_eq!(rel1.len(), 6);
        assert!((rel1[1].grams - 0.25).abs() < 1e-4);
        assert_eq!(rel1[1].portion, "1 Slice thin");
        assert_eq!(rf1.get(2).map(String::as_str), Some("Patient note CP1252 ü"));

        // Test 2: parse_epl_days with both single-digit and 2-digit fixed width ('a 1' and 'a12')
        assert_eq!(parse_epl_days(&["a 1 1170...".to_string()]), 1);
        assert_eq!(parse_epl_days(&["a12 1170...".to_string()]), 12);
    }

    #[test]
    fn scenario7_edge_cases_empty_missing_comma_and_over_1440() {
        let dir = native_dir();
        if !dir.exists() { return; }
        let (meta, units) = parse_sprache(&dir.join("sprache.dat")).unwrap();
        let foods = parse_bls(&dir.join("bls.dat"), &units).unwrap();
        let by_code: HashMap<String, usize> = foods.iter().enumerate().map(|(i, f)| (f.code.clone(), i)).collect();

        // 1. Empty table across TA / MA / FA
        let ta0 = analyze_plan(&[], &by_code, &foods, &meta, None, true, 1, false, None);
        let ma0 = analyze_meal(&[], 0, &by_code, &foods, &meta, None, &DEFAULT_DISPLAY_INDICES, true, 1, false, None);
        let fa0 = analyze_single_food(&[], 0, &by_code, &foods, &meta, None, &DEFAULT_DISPLAY_INDICES, true, false, None);
        assert_eq!(ta0.rows[0].amount, 0.0);
        assert_eq!(ma0.rows[0].amount, 0.0);
        assert_eq!(fa0.rows[0].amount, 0.0);
        assert_eq!(ta0.macro_pct.protein, 0.0);

        // 2. Missing nutrient sentinel (< 0) -> None in grid, propagates -1.16955e-7 sentinel when total == 0.0
        let food_missing = foods.iter().position(|f| f.nutrients[131] < 0.0).unwrap();
        let r_miss = vec![GridRow { kind: GridRowKind::Food, code: foods[food_missing].code.clone(), name: foods[food_missing].name.clone(), grams: 100.0, portion: String::new(), meal: "BREAKFAST".into() }];
        let rv_miss = compute_row_values(&r_miss, &[131], &by_code, &foods, true);
        assert_eq!(rv_miss[0].nutrients[0], None);
        let tot_miss = calculate_totals(&rows_to_diet_items(&r_miss), &by_code, &foods, true, 1);
        assert_eq!(tot_miss[131], -1.16955e-7);

        // 3. Comma decimal and alpha garbage in .epl
        let tmp_edge = std::env::temp_dir().join("ns_sc7_edge.epl");
        fs::write(&tmp_edge, "12,5\tN600100\tTea\t\r\nabc\tN600100\tTea\t\r\n\t\t\r\n\t\t\r\n\r\n").unwrap();
        let (rel_edge, _) = parse_diet_epl_grid(&tmp_edge, &by_code, &foods).unwrap();
        let _ = fs::remove_file(&tmp_edge);
        assert!((rel_edge[0].grams - 12.5).abs() < 1e-4);
        assert_eq!(rel_edge[1].grams, 0.0);

        // 4. Total activity minutes > 1440 min stays finite and exact
        let eo_over = compute_energy_requirement(&EnergyInput {
            sex: "m".into(), age: 30, height_cm: 180.0, weight_kg: 75.0, pal_index: 99,
            activity_rates: vec![0.0, 2.0, 8.0],
            activity_minutes: vec![600.0, 0.0, 1200.0], // 1800 min > 1440
        });
        assert!(eo_over.total_kcal.is_finite() && eo_over.activity_kj == (1200.0 / 60.0) * 8.0 * 75.0);
    }

    #[test]
    fn scenario8_re_audit_parity_fixes() {
        let dir = native_dir();
        if !dir.exists() { return; }
        let (_meta, units) = parse_sprache(&dir.join("sprache.dat")).unwrap();
        let mut foods = parse_bls(&dir.join("bls.dat"), &units).unwrap();
        let by_code: HashMap<String, usize> = foods.iter().enumerate().map(|(i, f)| (f.code.clone(), i)).collect();

        // 1. Kitchen waste read as f32 LE at 0x47E (not padding byte 0x483)
        assert!(foods.iter().all(|f| f.kitchen_waste == 0.0));
        foods[0].kitchen_waste = 12.5;
        let tmp_w = std::env::temp_dir().join("ns_sc8_waste.dat");
        save_bls(&tmp_w, &units, &foods[..2]).unwrap();
        let reloaded = parse_bls(&tmp_w, &units).unwrap();
        let _ = fs::remove_file(&tmp_w);
        assert!((reloaded[0].kitchen_waste - 12.5).abs() < 1e-4);

        // 2. Recipe water mass balance: 100 - sum(prot, fat, carb, fiber, minerals, org.acids, alcohol, kpon)
        let schemes = parse_retention_schemes(&dir.join("Naehrstoff_Erhaltung.dat")).unwrap();
        let rec_nuts = compute_recipe_nutrients(
            &[RecipeIngredient { grams: 100.0, code: "B601011".into(), name: "Roll".into(), notes: String::new() }],
            &by_code, &foods, schemes[0].yield_ratio, &schemes[0].factors,
        );
        let dry: f32 = [2, 3, 4, 5, 6, 7, 8, 54].iter().filter(|&&k| rec_nuts[k] > 0.0).map(|&k| rec_nuts[k]).sum();
        assert!((rec_nuts[1] - (100.0 - dry).max(0.0)).abs() < 1e-3);

        // 3. Anthropometry parity: bmiz_pct, SD23/SD3 extrap, +-0.7 cm, edema suppression, NCHS 1977
        let lms = parse_ant_new(&dir.join("ant_new.dat")).unwrap();
        let norm = compute_anthro_metrics_with_opts(&lms, None, "m", 1460.0, 16.6, 100.0, false, None, false);
        assert!(norm.bmiz_pct.is_some());
        let extrap = compute_anthro_metrics_with_opts(&lms, None, "m", 1460.0, 45.0, 100.0, false, None, false);
        assert!(extrap.waz.unwrap() > 3.0);
        let ed = compute_anthro_metrics_with_opts(&lms, None, "m", 1460.0, 16.6, 100.0, true, None, false);
        assert!(ed.waz.is_none() && ed.whz.is_none() && ed.bmiz.is_none() && ed.haz.is_some());
        let len_gt2 = compute_anthro_metrics_with_opts(&lms, None, "m", 800.0, 12.0, 88.0, false, Some("l"), false);
        let st_gt2 = compute_anthro_metrics_with_opts(&lms, None, "m", 800.0, 12.0, 87.3, false, Some("h"), false);
        assert!((len_gt2.haz.unwrap() - st_gt2.haz.unwrap()).abs() < 1e-4);
        let nchs = compute_anthro_metrics_with_opts(&lms, None, "m", 1460.0, 16.6, 100.0, false, None, true);
        assert!(nchs.waz.is_some() && nchs.haz.is_some() && nchs.whz.is_some() && nchs.waz.unwrap().abs() < 2.0);
    }

    #[test]
    fn food_group_tree_and_detailed_distribution() {
        let path = std::env::temp_dir().join(format!("ns_gruppen_tree_{}.dat", std::process::id()));
        let mut text = String::new();
        for c in "BCDEFGHJKLMNPQRSTUVWXYZ".chars() {
            text.push_str(&format!("({c}) Group {c}\n\n"));
            for i in 0..10 {
                text.push_str(&format!("{c}{i} Sub {c}{i}\n"));
            }
            text.push('\n');
        }
        fs::write(&path, text).unwrap();
        let tree = parse_gruppen_tree(&path).unwrap();
        let _ = fs::remove_file(&path);

        assert_eq!(tree.len(), 23);
        assert_eq!(tree[0].code, "B");
        assert_eq!(tree[0].label, "(B) Group B");
        assert_eq!(tree[0].subgroups.len(), 10);
        assert_eq!(tree[0].subgroups[0].0, "B0");
        assert_eq!(tree[0].subgroups[9].0, "B9");

        let mk = |code: &str, energy: f32, protein: f32| FoodRecord {
            code: code.into(),
            name: code.into(),
            synonyms: String::new(),
            nutrients: {
                let mut n = vec![0.0_f32; NUM_NUTRIENTS];
                n[0] = energy;
                n[2] = protein;
                n
            },
            default_portion_g: 100.0,
            portions: Vec::new(),
            kitchen_waste: 0.0,
            has_picture: false,
        };
        let foods = vec![mk("B1", 627.6, 10.0), mk("Z999999", 418.4, -1.0)];
        let by_code: HashMap<String, usize> = foods.iter().enumerate().map(|(i, f)| (f.code.clone(), i)).collect();
        let items = vec![
            DietItem { meal: "BREAKFAST".into(), grams: 100.0, code: "B1".into(), name: "B1".into() },
            DietItem { meal: "BREAKFAST".into(), grams: 50.0, code: "Z999999".into(), name: "Z".into() },
        ];
        let report = compute_food_group_distribution_detailed(&items, &by_code, &foods, &tree, &[0, 2], true);
        assert!(report.has_energy);
        assert_eq!(report.groups.len(), 23);

        let b = &report.groups[0];
        assert_eq!(b.subgroups.len(), 1);
        assert_eq!(b.subgroups[0].sub_code, "B1");
        assert!((b.subgroups[0].total_grams - 100.0).abs() < 1e-4);
        assert!((b.subgroups[0].pct_values[0] - 75.0).abs() < 0.05);
        assert!((b.subgroups[0].pct_values[1] - 100.0).abs() < 0.05);
        assert!(b.has_sum);

        let z = report.groups.iter().find(|g| g.group_code == "Z").unwrap();
        assert_eq!(z.subgroups.len(), 1);
        assert_eq!(z.subgroups[0].sub_code, "Z0");
        assert!((z.subgroups[0].total_grams - 50.0).abs() < 1e-4);
        assert!((z.subgroups[0].pct_values[0] - 25.0).abs() < 0.05);
        assert_eq!(z.subgroups[0].pct_values[1], 0.0); // -1 unknown ignored
        assert!(z.has_sum);

        let c = report.groups.iter().find(|g| g.group_code == "C").unwrap();
        assert!(!c.has_sum && c.subgroups.is_empty());

        let rows = vec![
            GridRow { kind: GridRowKind::Heading, code: String::new(), name: "1. BREAK".into(), grams: 0.0, portion: String::new(), meal: "1. BREAK".into() },
            GridRow { kind: GridRowKind::Empty, code: String::new(), name: String::new(), grams: 0.0, portion: String::new(), meal: "1. BREAK".into() },
            GridRow { kind: GridRowKind::Food, code: "B1".into(), name: "Bread".into(), grams: 100.0, portion: String::new(), meal: "1. BREAK".into() },
            GridRow { kind: GridRowKind::Empty, code: String::new(), name: String::new(), grams: 0.0, portion: String::new(), meal: "BREAKFAST".into() },
            GridRow { kind: GridRowKind::Heading, code: String::new(), name: "LUNCH".into(), grams: 0.0, portion: String::new(), meal: "LUNCH".into() },
            GridRow { kind: GridRowKind::Food, code: "Z999999".into(), name: "Z food".into(), grams: 50.0, portion: String::new(), meal: "LUNCH".into() },
        ];
        let (blocks, total_daily) =
            compute_single_nutrients_report(&rows, &by_code, &foods, &[0, 2], true, 1);
        assert_eq!(blocks.len(), 2);
        assert_eq!(blocks[0].headings, vec!["1. BREAK"]);
        assert_eq!(blocks[0].items.len(), 1);
        assert_eq!(blocks[0].items[0].name, "Bread");
        assert!((blocks[0].items[0].values[0].unwrap() - 150.0).abs() < 0.01);
        assert!((blocks[0].items[0].values[1].unwrap() - 10.0).abs() < 0.01);
        assert!((blocks[0].sum_values[0] - 150.0).abs() < 0.01);
        assert!((blocks[0].pct_values[0] - 75.0).abs() < 0.01);
        assert!((blocks[0].pct_values[1] - 100.0).abs() < 0.01);
        assert_eq!(blocks[0].has_pct_den, vec![true, true]);
        assert_eq!(blocks[1].headings, vec!["LUNCH"]);
        assert_eq!(blocks[1].items[0].values[1], None); // -1 unknown -> empty cell
        assert!((blocks[1].sum_values[0] - 50.0).abs() < 0.01);
        assert_eq!(blocks[1].sum_values[1], 0.0);
        assert!((total_daily[0] - 200.0).abs() < 0.01);
        assert!((total_daily[1] - 10.0).abs() < 0.01);

        let mut rolls_food = mk("R1", 0.0, 0.0);
        rolls_food.nutrients[1] = 9.0;
        rolls_food.nutrients[2] = 451.0;
        rolls_food.nutrients[3] = 21.0;
        let rolls_foods = vec![rolls_food];
        let rolls_by_code: HashMap<String, usize> =
            rolls_foods.iter().enumerate().map(|(i, f)| (f.code.clone(), i)).collect();
        let rolls_rows = vec![GridRow {
            kind: GridRowKind::Food,
            code: "R1".into(),
            name: "Rolls".into(),
            grams: 45.0,
            portion: String::new(),
            meal: "1. BREAK".into(),
        }];
        let (rolls_blocks, _) =
            compute_single_nutrients_report(&rolls_rows, &rolls_by_code, &rolls_foods, &[1, 2, 3], false, 1);
        let vals = &rolls_blocks[0].items[0].values;
        let v0 = vals[0].unwrap() as f64;
        let v1 = vals[1].unwrap() as f64;
        let v2 = vals[2].unwrap() as f64;
        assert!(v0 >= 4.05);
        assert!(v1 > 202.0 && v1 < 202.95);
        assert!(v2 > 9.0 && v2 < 9.45);

        let empty = compute_food_group_distribution_detailed(&[], &by_code, &foods, &tree, &[0, 2], true);
        assert!(!empty.has_energy && empty.groups.is_empty());
    }

    #[test]
    fn nutrient_sorting_native_parity() {
        let mk_food = |code: &str, name: &str, raw: f32| {
            let mut nutrients = vec![0.0_f32; NUM_NUTRIENTS];
            nutrients[2] = raw;
            FoodRecord {
                code: code.into(),
                name: name.into(),
                synonyms: String::new(),
                nutrients,
                default_portion_g: 100.0,
                portions: Vec::new(),
                kitchen_waste: 0.0,
                has_picture: false,
            }
        };
        let foods = vec![
            mk_food("B1", "Bread official", 10.0),
            mk_food("B2", "Bread B2", 10.0),
            mk_food("B3", "Recipe flour", 20.0),
            mk_food("C1", "Cereal unknown", -1.0),
            mk_food("Z1", "Z food", 10.0),
        ];
        let by_code: HashMap<String, usize> =
            foods.iter().enumerate().map(|(i, f)| (f.code.clone(), i)).collect();
        let mut recipes = HashMap::new();
        recipes.insert(
            "X1".to_string(),
            RecipeEntry {
                code: "X1".into(),
                name: "Recipe".into(),
                yield_grams: 100.0,
                ingredients: vec![RecipeIngredient {
                    grams: 50.0,
                    code: "B3".into(),
                    name: "Flour ingredient".into(),
                    notes: String::new(),
                }],
                notes: String::new(),
            },
        );
        let groups = vec![
            ("B".to_string(), "Bread and rolls".to_string()),
            ("Z".to_string(), "Added foods".to_string()),
        ];
        let food_row = |code: &str, grams: f32, name: &str| GridRow {
            kind: GridRowKind::Food,
            code: code.into(),
            name: name.into(),
            grams,
            portion: String::new(),
            meal: "1. BREAK".into(),
        };
        let rows = vec![
            food_row("B1", -10.0, "negative"),
            food_row("B1", 50.0, "row B1"),
            food_row("B2", 50.0, "row B2"),
            food_row("C1", 10.0, "unknown"),
            food_row("X1", 50.0, "recipe row"),
            food_row("X9", 10.0, "missing recipe"),
            food_row("B3", 0.0, "zero"),
            food_row("B3", 50.0, "flour row"),
            food_row("Z1", 10.0, "z row"),
        ];

        let bars = compute_nutrient_sorting(&foods, &by_code, &recipes, &groups, &rows, 2, false, true, 1);
        assert_eq!(bars.len(), 4);
        assert_eq!(bars[0].sublabel, "B3");
        assert_eq!(bars[0].label, "Recipe flour");
        assert!((bars[0].amount - 15.0).abs() < 1e-4);
        assert_eq!(bars[1].sublabel, "B1");
        assert_eq!(bars[1].label, "Bread official");
        assert!((bars[1].amount - 5.0).abs() < 1e-4);
        assert_eq!(bars[2].sublabel, "B2");
        assert!((bars[2].amount - 5.0).abs() < 1e-4);
        assert_eq!(bars[3].sublabel, "Z1");
        assert!(bars.iter().all(|b| b.sublabel != "C1" && b.sublabel != "X9"));
        assert!((bars[0].pct_of_total - 57.69231).abs() < 0.01);
        assert!((bars.iter().map(|b| b.pct_of_total).sum::<f32>() - 100.0).abs() < 0.01);

        let group_bars = compute_nutrient_sorting(&foods, &by_code, &recipes, &groups, &rows, 2, true, true, 1);
        assert_eq!(group_bars.len(), 2);
        assert_eq!(group_bars[0].label, "(B) Bread and rolls");
        assert_eq!(group_bars[0].sublabel, "");
        assert!((group_bars[0].amount - 25.0).abs() < 1e-4);
        assert!((group_bars[0].pct_of_total - 96.15385).abs() < 0.01);
        assert_eq!(group_bars[1].label, "(Z) Added foods");
        assert!((group_bars[1].amount - 1.0).abs() < 1e-4);

        let half_day = compute_nutrient_sorting(&foods, &by_code, &recipes, &groups, &rows, 2, false, true, 2);
        assert!((half_day[0].amount - 7.5).abs() < 1e-4);
        assert!((half_day[1].amount - 2.5).abs() < 1e-4);
        assert!((half_day[3].amount - 0.5).abs() < 1e-4);
        assert!((half_day[0].pct_of_total - 57.69231).abs() < 0.01);
    }

    #[test]
    fn ffq_print_lines_match_native_columns_and_skip_last() {
        let tmp = std::env::temp_dir().join(format!("nutrisurvey_ffq_print_{}.dat", std::process::id()));
        let sample = "\t       \tBREAKFAST\n\
0\tB101000\tMixed sausage\tMixed sausage (30 g)\n\
0\tV416111\tLettuce salad with dressing (R)\tLettuce salad with dressing (R) (70 g)\n\
0\t       \tLUNCH\n\
0\tP123456\tPotato crisps\tPotato crisps (25 g)\n";
        fs::write(&tmp, sample.as_bytes()).unwrap();
        let foods = vec![
            FoodRecord { code: "B101000".into(), name: "Mixed sausage".into(), synonyms: String::new(), nutrients: vec![], default_portion_g: 30.0, portions: vec![], kitchen_waste: 0.0, has_picture: false },
            FoodRecord { code: "V416111".into(), name: "Lettuce salad with dressing (R)".into(), synonyms: String::new(), nutrients: vec![], default_portion_g: 65.0, portions: vec![], kitchen_waste: 0.0, has_picture: false },
            FoodRecord { code: "P123456".into(), name: "Potato crisps".into(), synonyms: String::new(), nutrients: vec![], default_portion_g: 25.0, portions: vec![], kitchen_waste: 0.0, has_picture: false },
        ];
        let by_code: HashMap<String, usize> = foods.iter().enumerate().map(|(i, f)| (f.code.clone(), i)).collect();
        let lines = parse_foodfreq_print_lines(&tmp, &by_code, &foods).unwrap();
        let _ = fs::remove_file(&tmp);

        assert_eq!(lines.len(), 4);
        assert_eq!(lines[0].kind, "heading");
        assert_eq!(lines[0].text, "BREAKFAST");
        assert_eq!(lines[1].kind, "food");
        assert_eq!(lines[1].text, "Mixed sausage (30 g)");
        assert!((lines[1].portion_g - 30.0).abs() < 1e-6);
        assert_eq!(lines[2].text, "Lettuce salad with dressing (R) (70 g)");
        assert!((lines[2].portion_g - 65.0).abs() < 1e-6);
        assert_eq!(lines[3].kind, "heading");
        assert_eq!(lines[3].text, "LUNCH");
        assert!(lines.iter().all(|l| !l.text.contains("Potato crisps")));
    }

    #[test]
    fn fta_flags_cross_reference_and_gesamter_bls_import_with_recipes() {
        let dir = std::env::temp_dir().join(format!("nutrisurvey_fta_143_{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();

        let mut units = HashMap::new();
        units.insert(100_u8, "g".to_string());
        units.insert(102_u8, "Portion".to_string());

        let mk_food = |code: &str, name: &str, syn: &str, kj: f32, waste: f32| -> FoodRecord {
            let mut n = vec![0.0_f32; NUM_NUTRIENTS];
            n[0] = kj;
            n[2] = 5.5;
            FoodRecord {
                code: code.into(),
                name: name.into(),
                synonyms: syn.into(),
                nutrients: n,
                default_portion_g: 100.0,
                portions: vec![PortionOption { grams: 45.0, label: "g".into(), unit_code: None }],
                kitchen_waste: waste,
                has_picture: false,
            }
        };

        let mut active_bls = vec![
            mk_food("B101000", "Wholemeal bread", "", 900.0, 0.0),
            mk_food("F110121", "Apple fresh", "", 218.0, 10.0),
            mk_food("_014800", "Apple sauce (R)", "", 350.0, 0.0),
        ];
        save_bls(&dir.join("bls.dat"), &units, &active_bls).unwrap();
        fs::write(dir.join("deckung.dat"), encode_cp1252("þCalcium\r\nB101000\r\n")).unwrap();
        fs::write(
            dir.join("rezepte.dat"),
            encode_cp1252("1825\t_014800\tApple sauce (R)\r\nZusammensetzung:\r\n1500\tF110121\tApple fresh\r\n\r\n"),
        ).unwrap();
        fs::write(
            dir.join("intervie.dat"),
            encode_cp1252("Breakfast\r\n\tBeverages\r\n\t\t\tB101000 Wholemeal bread\r\n\t\t\tZ100002 Oat porridge\r\n"),
        ).unwrap();

        let fta_path = dir.join("gesamter_bls_test.fta");
        let fta_foods = vec![
            mk_food("B101000", "Wholemeal bread dup", "bread", 999.0, 5.0),
            mk_food("Z100002", "Oat porridge   ", "oats;porridge", 1400.0, 3.5),
            mk_food("X900001", "Custom Stew (R)  ", "", 620.0, 0.0),
            mk_food("Z100001", "Missing Stew Ing  ", "secret ing", 410.0, 2.0),
            mk_food("_014800", "Apple sauce (R)", "", 350.0, 0.0),
        ];
        save_bls(&fta_path, &units, &fta_foods).unwrap();
        fs::write(
            dir.join("rezeptebls.dat"),
            encode_cp1252("500\tX900001\tCustom Stew (R)\r\nZusammensetzung:\r\n250\tZ100001\tMissing Stew Ing\r\n\r\n"),
        ).unwrap();

        let items = load_fta_items_with_flags(&dir, &fta_path, &units, &active_bls).unwrap();
        assert_eq!(items.len(), 5);
        assert_eq!(items[0].use_flags, "ndi");
        assert_eq!(items[1].use_flags, "i");
        assert_eq!(items[1].food.name, "Oat porridge");
        assert_eq!(items[2].use_flags, "");
        assert_eq!(items[4].use_flags, "r"); // '_' skipped from 'n' (c:L95521)

        // Try importing idx 0 ('n'-protected duplicate!), 1 (Z100002), and 2 (X900001 -> drags Z100001)
        let (_cnt, rez_updated) = import_fta_records(&dir, &fta_path, &units, &mut active_bls, &[0, 1, 2]).unwrap();
        assert!(rez_updated);
        // Must not overwrite B101000, must insert X900001, Z100001, Z100002, trimmed & sorted ascending by code
        let codes: Vec<&str> = active_bls.iter().map(|f| f.code.as_str()).collect();
        assert_eq!(codes, vec!["B101000", "F110121", "X900001", "Z100001", "Z100002", "_014800"]);
        let b101 = active_bls.iter().find(|f| f.code == "B101000").unwrap();
        assert_eq!(b101.name, "Wholemeal bread");
        assert!((b101.nutrients[0] - 900.0).abs() < 1e-4);
        let z2 = active_bls.iter().find(|f| f.code == "Z100002").unwrap();
        assert_eq!(z2.name, "Oat porridge");
        assert_eq!(z2.synonyms, "oats;porridge");
        assert!((z2.kitchen_waste - 3.5).abs() < 1e-4);

        let reloaded_rez = parse_rezepte(&dir.join("rezepte.dat")).unwrap();
        assert!(reloaded_rez.contains_key("X900001"));
        assert_eq!(reloaded_rez["X900001"].ingredients[0].code, "Z100001");
        assert!(dir.join("bls.bak").exists());
        assert!(dir.join("rezepte.bak").exists());

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn save_bls_skips_invalid_or_empty_portions_without_unit102_corruption() {
        let tmp = std::env::temp_dir().join(format!("nutrisurvey_portions_144_{}.dat", std::process::id()));
        let mut units = HashMap::new();
        units.insert(1_u8, "Little wine glass".to_string());
        units.insert(41_u8, "Glass".to_string());
        units.insert(102_u8, "Piece little".to_string());

        let mut portions = vec![
            PortionOption { label: "Bogus free text".into(), grams: 50.0, unit_code: None },
            PortionOption { label: "Glass".into(), grams: 0.0, unit_code: None },
        ];
        for i in 0..9 {
            portions.push(PortionOption {
                label: if i % 2 == 0 { "Glass".into() } else { "Little wine glass".into() },
                grams: (100 + i) as f32,
                unit_code: None,
            });
        }
        let food = FoodRecord {
            code: "B101000".into(),
            name: "Bread".into(),
            synonyms: String::new(),
            nutrients: vec![0.0; NUM_NUTRIENTS],
            default_portion_g: 45.0,
            portions,
            kitchen_waste: 0.0,
            has_picture: false,
        };
        save_bls(&tmp, &units, &[food]).unwrap();
        let reloaded = parse_bls(&tmp, &units).unwrap();
        let _ = fs::remove_file(&tmp);
        let _ = fs::remove_file(tmp.with_extension("bak"));

        assert_eq!(reloaded[0].portions.len(), 8);
        assert!(reloaded[0].portions.iter().all(|p| p.label != "Piece little" && p.label != "Bogus free text"));
        assert_eq!(reloaded[0].portions[0].label, "Glass");
        assert!((reloaded[0].portions[0].grams - 100.0).abs() < 1e-4);
        assert!((reloaded[0].portions[7].grams - 107.0).abs() < 1e-4);
        assert!((reloaded[0].default_portion_g - 45.0).abs() < 1e-4);
    }

    #[test]
    fn save_record_as_recipe_generates_native_code_weighted_water_and_sorts_bls() {
        let mut existing = std::collections::HashSet::new();
        assert_eq!(generate_native_recipe_code("Apple Sauce", &existing).unwrap(), "_014800");
        existing.insert("_014800");
        assert_eq!(generate_native_recipe_code("Apple Pie", &existing).unwrap(), "_014801");
        existing.insert("_000000");
        assert_eq!(generate_native_recipe_code("12", &existing).unwrap(), "_000001");
        let mut full = std::collections::HashSet::new();
        let all_99: Vec<String> = (0..=99).map(|i| format!("_2037{i:02}")).collect();
        for c in &all_99 {
            full.insert(c.as_str());
        }
        assert!(generate_native_recipe_code("Tea", &full).unwrap_err().contains("first two letters"));

        let dir = std::env::temp_dir().join(format!("nutrisurvey_rec_145_{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let mut units = HashMap::new();
        units.insert(41_u8, "Glass".to_string());

        let mut nut_a = vec![-1.16955e-7_f32; NUM_NUTRIENTS];
        nut_a[0] = 200.0;
        nut_a[1] = 80.0; // Water
        nut_a[2] = 10.0; // Protein
        let mut nut_b = vec![-1.16955e-7_f32; NUM_NUTRIENTS];
        nut_b[0] = 400.0;
        nut_b[1] = 20.0; // Water
        // nut_b[2] remains sentinel -1.16955e-7, nut_b[10] & nut_a[10] both sentinel

        let mut foods = vec![
            FoodRecord {
                code: "B100000".into(),
                name: "Item B".into(),
                synonyms: String::new(),
                nutrients: nut_b,
                default_portion_g: 50.0,
                portions: Vec::new(),
                kitchen_waste: 0.0,
                has_picture: false,
            },
            FoodRecord {
                code: "A100000".into(),
                name: "Item A".into(),
                synonyms: String::new(),
                nutrients: nut_a,
                default_portion_g: 100.0,
                portions: Vec::new(),
                kitchen_waste: 0.0,
                has_picture: false,
            },
            FoodRecord {
                code: "Z900000".into(),
                name: "Item Z".into(),
                synonyms: String::new(),
                nutrients: vec![0.0; NUM_NUTRIENTS],
                default_portion_g: 10.0,
                portions: Vec::new(),
                kitchen_waste: 0.0,
                has_picture: false,
            },
            FoodRecord {
                code: "_014800".into(),
                name: "Existing Recipe".into(),
                synonyms: String::new(),
                nutrients: vec![0.0; NUM_NUTRIENTS],
                default_portion_g: 0.0,
                portions: Vec::new(),
                kitchen_waste: 0.0,
                has_picture: false,
            },
        ];
        save_bls(&dir.join("bls.dat"), &units, &foods).unwrap();
        fs::write(
            dir.join("rezepte.dat"),
            b"100\t_014800\tExisting Recipe\r\nZusammensetzung:\r\n100\tA100000\tItem A\r\n\r\n",
        )
        .unwrap();

        let mut by_code: HashMap<String, usize> = foods.iter().enumerate().map(|(i, f)| (f.code.clone(), i)).collect();
        let mut recipes = parse_rezepte(&dir.join("rezepte.dat")).unwrap();

        let ings = vec![
            RecipeIngredient { grams: 100.0, code: "A100000".into(), name: "Item A".into(), notes: "1 Glass".into() },
            RecipeIngredient { grams: 200.0, code: "B100000".into(), name: "Item B".into(), notes: String::new() },
        ];
        let created = save_record_as_recipe_to_disk(
            &dir,
            &units,
            &mut foods,
            &mut by_code,
            &mut recipes,
            "Apple Sauce",
            &ings,
        )
        .unwrap();

        assert_eq!(created.code, "_014801");
        assert!((created.default_portion_g - 0.0).abs() < 1e-6);
        assert!((created.nutrients[0] - 333.33334).abs() < 1e-3); // (200 + 800) / 3
        assert!((created.nutrients[1] - 40.0).abs() < 1e-4); // Water = (80 + 40) / 3 directly, no evaporation math
        assert!((created.nutrients[2] - 3.3333333).abs() < 1e-4); // (10 + 0) / 3
        assert!((created.nutrients[10] - (-1.16955e-7)).abs() < 1e-10); // Sentinel preserved

        // Duplicate name rejected (sp[498]) and nested _/X/Y or >99999 rejected (sp[101])
        assert!(save_record_as_recipe_to_disk(&dir, &units, &mut foods, &mut by_code, &mut recipes, "Apple Sauce", &ings)
            .unwrap_err()
            .contains("dabase"));
        let err_nested = save_record_as_recipe_to_disk(
            &dir,
            &units,
            &mut foods,
            &mut by_code,
            &mut recipes,
            "Nested",
            &[RecipeIngredient { grams: 10.0, code: "X123456".into(), name: "R".into(), notes: String::new() }],
        )
        .unwrap_err();
        assert!(err_nested.contains("10000 g"));
        let err_huge = save_record_as_recipe_to_disk(
            &dir,
            &units,
            &mut foods,
            &mut by_code,
            &mut recipes,
            "Huge",
            &[RecipeIngredient { grams: 99999.5, code: "A100000".into(), name: "A".into(), notes: String::new() }],
        )
        .unwrap_err();
        assert!(err_huge.contains("10000 g"));

        // Verify bls.dat sorted ascending by Code and rezepte.dat preserved old + appended new
        let reloaded_bls = parse_bls(&dir.join("bls.dat"), &units).unwrap();
        let codes: Vec<&str> = reloaded_bls.iter().map(|f| f.code.as_str()).collect();
        assert_eq!(codes, vec!["A100000", "B100000", "Z900000", "_014800", "_014801"]);
        let reloaded_rez = parse_rezepte(&dir.join("rezepte.dat")).unwrap();
        assert_eq!(reloaded_rez["_014800"].name, "Existing Recipe");
        assert_eq!(reloaded_rez["_014801"].name, "Apple Sauce");
        assert_eq!(reloaded_rez["_014801"].ingredients[0].notes, "1 Glass");
        assert!(dir.join("rezepte.bak").exists());
        assert!(dir.join("bls.bak").exists());

        // Regression test: pre-installed ReadOnly attributes on bls.dat/.bak and rezepte.dat/.bak must not fail with Access Denied
        for fname in ["bls.dat", "bls.bak", "rezepte.dat", "rezepte.bak"] {
            let p = dir.join(fname);
            let mut perms = fs::metadata(&p).unwrap().permissions();
            perms.set_readonly(true);
            fs::set_permissions(&p, perms).unwrap();
        }
        let created_ro = save_record_as_recipe_to_disk(
            &dir,
            &units,
            &mut foods,
            &mut by_code,
            &mut recipes,
            "Apple ReadOnly",
            &ings,
        )
        .unwrap();
        assert_eq!(created_ro.code, "_014802");

        // Cleanup ReadOnly flags before removing temp dir on Windows
        for fname in ["bls.dat", "bls.bak", "rezepte.dat", "rezepte.bak"] {
            clear_readonly_attr(&dir.join(fname));
        }
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn change_recipe_preserves_portions_persists_ausbeute_and_recalculates_all() {
        let dir = std::env::temp_dir().join(format!("nutrisurvey_trez_146_{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let mut units = HashMap::new();
        units.insert(41_u8, "Glass".to_string());

        let mut nut_a = vec![-1.16955e-7_f32; NUM_NUTRIENTS];
        nut_a[0] = 400.0;
        nut_a[2] = 10.0;
        let mut nut_rec = vec![-1.16955e-7_f32; NUM_NUTRIENTS];
        nut_rec[0] = 400.0;
        nut_rec[2] = 10.0;

        let mut foods = vec![
            FoodRecord {
                code: "A100000".into(),
                name: "Item A".into(),
                synonyms: String::new(),
                nutrients: nut_a,
                default_portion_g: 50.0,
                portions: Vec::new(),
                kitchen_waste: 0.0,
                has_picture: false,
            },
            FoodRecord {
                code: "_014800".into(),
                name: "Existing Recipe".into(),
                synonyms: "AltName".into(),
                nutrients: nut_rec,
                default_portion_g: 150.0,
                portions: vec![PortionOption { label: "Glass".into(), grams: 200.0, unit_code: None }],
                kitchen_waste: 5.0,
                has_picture: true,
            },
        ];
        save_bls(&dir.join("bls.dat"), &units, &foods).unwrap();
        fs::write(
            dir.join("rezepte.dat"),
            b"100.00\t_014800\tExisting Recipe\r\nZusammensetzung:\r\n100\tA100000\tItem A\t\r\n\r\n",
        )
        .unwrap();

        let mut by_code: HashMap<String, usize> = foods.iter().enumerate().map(|(i, f)| (f.code.clone(), i)).collect();
        let mut recipes = parse_rezepte(&dir.join("rezepte.dat")).unwrap();

        // 1. Save with decimal yield 0.9 and factor 0.8 at nutrient[2] preserves portions/synonyms/default_portion_g
        let mut factor_texts = vec![String::new(); NUM_NUTRIENTS];
        factor_texts[2] = "0.8".to_string();
        let edited = RecipeEntry {
            code: "_014800".into(),
            name: "Existing Recipe".into(),
            yield_grams: 100.0,
            ingredients: vec![RecipeIngredient {
                grams: 100.0,
                code: "A100000".into(),
                name: "Item A".into(),
                notes: "2 Glass".into(),
            }],
            notes: "Boil gently".into(),
        };
        let saved_opt = save_changed_recipe_to_disk(
            &dir,
            &units,
            &mut foods,
            &mut by_code,
            &mut recipes,
            edited.clone(),
            "0.9",
            &factor_texts,
        )
        .unwrap();
        let saved = saved_opt.unwrap();
        assert!((saved.default_portion_g - 150.0).abs() < 1e-4);
        assert_eq!(saved.synonyms, "AltName");
        assert_eq!(saved.portions.len(), 1);
        assert_eq!(saved.portions[0].label, "Glass");
        assert!((saved.nutrients[0] - (400.0 / 0.9)).abs() < 1e-2);
        assert!((saved.nutrients[2] - ((10.0 / 0.9) * 0.8)).abs() < 1e-3);
        assert!((saved.nutrients[10] - (-1.16955e-7)).abs() < 1e-10);

        let ws = build_recipe_workspace(&dir, &foods, &recipes).unwrap();
        assert_eq!(ws.items.len(), 1);
        assert_eq!(ws.items[0].yield_text, "0.9");
        assert_eq!(ws.items[0].factor_texts[2], "0.8");
        assert_eq!(ws.items[0].notes, "Boil gently");
        assert_eq!(ws.items[0].ingredients[0].notes, "2 Glass");

        // 2. Reject nested X/Y/_ or > 99999 g with sp[101]
        let mut bad = edited.clone();
        bad.ingredients[0].code = "Y123456".into();
        assert!(save_changed_recipe_to_disk(&dir, &units, &mut foods, &mut by_code, &mut recipes, bad, "", &factor_texts)
            .unwrap_err()
            .contains("10000 g"));
        let mut huge = edited;
        huge.ingredients[0].grams = 100000.0;
        assert!(save_changed_recipe_to_disk(&dir, &units, &mut foods, &mut by_code, &mut recipes, huge, "", &factor_texts)
            .unwrap_err()
            .contains("10000 g"));

        // 3. Recalculate after ingredient update & check rezfehler.txt + vergleich.txt
        foods[by_code["A100000"]].nutrients[0] = 500.0;
        // Inject header-weight mismatch > 4.05 g and FTA for vergleich.txt
        fs::write(
            dir.join("rezepte.dat"),
            b"200.00\t_014800\tExisting Recipe\r\nZusammensetzung:\r\n100\tA100000\tItem A\t\r\n\r\n",
        )
        .unwrap();
        save_bls(&dir.join("gesamter_bls.fta"), &units, &[foods[0].clone()]).unwrap();
        let meta = vec![NutrientMeta { index: 0, name: "Energy".into(), short_name: "kcal".into(), unit: "kJ".into(), code: "E".into(), decimals: 1 }];
        let recalc = recalculate_all_recipes_to_disk(&dir, &units, &meta, &mut foods, &by_code, &[0]).unwrap();
        assert_eq!(recalc.updated_recipes, 1);
        assert!(recalc.has_errors);
        assert!(recalc.error_text.contains("Weight of recipe not identical"));
        assert!(recalc.vergleich_written);
        assert!(dir.join("rezfehler.txt").exists());
        assert!(dir.join("vergleich.txt").exists());
        assert!((foods[by_code["_014800"]].nutrients[0] - (500.0 / 0.9)).abs() < 1e-2);

        // 4. Regression: single-blank-line separation between blocks must not swallow next recipe on edit
        let single_gap = "100.00\t_014800\tExisting Recipe\r\nZusammensetzung:\r\n100\tA100000\tItem A\t\r\n\r\n100.00\t_023700\tOther\r\nZusammensetzung:\r\n100\tA100000\tItem A\t\r\n";
        let updated = update_rezepte_block_text(single_gap, "_014800", None);
        assert!(!updated.contains("_014800") && updated.contains("_023700"));

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn export_foods_txt_matches_native_layout_precision_and_raw_units() {
        let dir = std::env::temp_dir().join("ns_m1_export_foods_txt_test");
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();

        let mut spr = String::new();
        for k in 0..NUM_NUTRIENTS {
            let (nm, sh, un) = match k {
                0 => ("energy", "energy", "kJ"),
                1 => ("water", "water", " g"),
                9 => ("Vit. A", "Vit. A", "µg"),
                _ => ("", "", ""),
            };
            spr.push_str(&format!("{nm}\r\n{sh}\r\n{un}\r\n\r\n0\r\n"));
        }
        spr.push_str("¥\r\nPiece\r\nCup\r\n¥\r\n");
        let spr_path = dir.join("sprache.dat");
        fs::write(&spr_path, encode_cp1252(&spr)).unwrap();
        let (mut meta, units) = parse_sprache(&spr_path).unwrap();
        meta[0].unit = "kcal".to_string(); // Verify Line 3 still writes raw "kJ" & raw " g" despite AppState kcal/trimmed meta.

        let mut nuts = vec![-1.16955e-7; NUM_NUTRIENTS];
        nuts[0] = 498.5;
        nuts[1] = 0.0625; // IEEE binary exact 1/16 -> banker's rounding => 0.062
        nuts[2] = 0.1875; // IEEE binary exact 3/16 -> banker's rounding => 0.188
        nuts[3] = 0.0;
        let foods = vec![FoodRecord {
            code: "F100000".into(),
            name: "Apple fresh".into(),
            synonyms: "Malus".into(),
            nutrients: nuts,
            default_portion_g: 150.0,
            portions: vec![
                PortionOption { label: "Cup".into(), grams: 240.0, unit_code: None },
                PortionOption { label: "Portion 1".into(), grams: 125.0, unit_code: None },
            ],
            kitchen_waste: 12.5,
            has_picture: false,
        }];

        let out_path = dir.join("lebensmittel.txt");
        fs::write(&out_path, b"old content").unwrap();
        let mut perms = fs::metadata(&out_path).unwrap().permissions();
        perms.set_readonly(true);
        fs::set_permissions(&out_path, perms).unwrap();

        export_foods_txt(&out_path, &foods, &meta, &units, Some(&spr_path)).unwrap();

        let raw_bytes = fs::read(&out_path).unwrap();
        let decoded = decode_cp1252(&raw_bytes);
        assert!(decoded.contains("\r\n"));
        let lines: Vec<&str> = decoded.split("\r\n").collect();
        assert_eq!(lines[0], "Tabulated listing of all foods");

        let hdr2: Vec<&str> = lines[1].split('\t').collect();
        assert_eq!(hdr2[0], "Code");
        assert_eq!(hdr2[1], "Foods");
        assert_eq!(hdr2[2], "Synonyms");
        assert_eq!(hdr2[3], "energy");
        assert_eq!(hdr2[4], "water");
        assert_eq!(hdr2[3 + NUM_NUTRIENTS], "Kitchen waste");
        assert_eq!(hdr2[3 + NUM_NUTRIENTS + 1], "Standard portion:");

        let hdr3: Vec<&str> = lines[2].split('\t').collect();
        assert_eq!(&hdr3[0..5], &["", "", "", "kJ", " g"]);
        assert_eq!(hdr3[3 + 9], "µg");

        let row: Vec<&str> = lines[3].split('\t').collect();
        assert_eq!(row[0], "F100000");
        assert_eq!(row[1], "Apple fresh");
        assert_eq!(row[2], "Malus");
        assert_eq!(row[3], "      498,500");
        assert_eq!(row[4], "        0,063");
        assert_eq!(row[5], "        0,188");
        assert_eq!(row[6], "        0,000");
        assert_eq!(row[7], ""); // -1.16955e-7 sentinel omitted
        assert_eq!(row[3 + NUM_NUTRIENTS], "       12,500");
        assert_eq!(row[3 + NUM_NUTRIENTS + 1], "      150,000");
        // Portion slot 0 & 1 populated, slots 2..7 padded with 0,000 \t 0
        assert_eq!(row[3 + NUM_NUTRIENTS + 2], "      240,000");
        assert_eq!(row[3 + NUM_NUTRIENTS + 3], "2");
        assert_eq!(row[3 + NUM_NUTRIENTS + 4], "      125,000");
        assert_eq!(row[3 + NUM_NUTRIENTS + 5], "1");
        assert_eq!(row[3 + NUM_NUTRIENTS + 6], "        0,000");
        assert_eq!(row[3 + NUM_NUTRIENTS + 7], "0");
        assert_eq!(row.len(), 3 + NUM_NUTRIENTS + 2 + 16 + 1); // trailing \t

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn import_foods_txt_roundtrips_native_validates_sp275_and_preserves_commas() {
        let dir = std::env::temp_dir().join("ns_m1_import_foods_txt_test");
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();

        let mut spr = String::new();
        for k in 0..NUM_NUTRIENTS {
            let (nm, sh, un) = match k {
                0 => ("energy", "energy", "kJ"),
                1 => ("water", "water", " g"),
                2 => ("protein", "protein", " g"),
                _ => ("", "", ""),
            };
            spr.push_str(&format!("{nm}\r\n{sh}\r\n{un}\r\n\r\n0\r\n"));
        }
        spr.push_str("¥\r\nPiece\r\nCup\r\n¥\r\n");
        let spr_path = dir.join("sprache.dat");
        fs::write(&spr_path, encode_cp1252(&spr)).unwrap();
        let (meta, units) = parse_sprache(&spr_path).unwrap();

        let txt_path = dir.join("lebensmittel.txt");
        // 1. Missing file -> exact Native "File not found"
        assert_eq!(
            import_foods_txt(&txt_path, &units, Some(&meta)).unwrap_err(),
            "File not found"
        );

        // 2. Round-trip export -> import (including comma in English name, Excel comma decimal & quotes, sentinel, portions)
        let mut nuts = vec![-1.16955e-7; NUM_NUTRIENTS];
        nuts[0] = 498.5;
        nuts[1] = 84.25;
        nuts[2] = 0.0;
        let orig = FoodRecord {
            code: "M111311".into(),
            name: "Cow's milk liquid milk, min. 45% fat (dry matter)".into(),
            synonyms: "Whole milk, fresh".into(),
            nutrients: nuts,
            default_portion_g: 200.0,
            portions: vec![
                PortionOption { label: "Cup".into(), grams: 240.0, unit_code: None },
                PortionOption { label: "Portion 9".into(), grams: 50.0, unit_code: None },
            ],
            kitchen_waste: 5.5,
            has_picture: false,
        };
        export_foods_txt(&txt_path, std::slice::from_ref(&orig), &meta, &units, Some(&spr_path)).unwrap();

        // Simulate Excel editing: wrap header/cells in quotes, comma decimal "498,500", negative nutrient "-3.0" -> sentinel, trailing blank lines
        let exported = decode_cp1252(&fs::read(&txt_path).unwrap());
        let mut lines: Vec<String> = exported.lines().map(ToString::to_string).collect();
        lines[1] = lines[1].replacen("Code\tFoods\t", "\"Code\"\t\"Foods\"\t", 1);
        let mut cols: Vec<String> = lines[3].split('\t').map(ToString::to_string).collect();
        cols[1] = format!("\"{}\"", cols[1]);
        cols[3] = "\"498,500\"".into();
        cols[6] = "-3.5".into(); // Negative nutrient becomes sentinel -1.16955e-7
        lines[3] = cols.join("\t");
        lines.push(String::new());
        lines.push("   \t\t".into());
        fs::write(&txt_path, encode_cp1252(&format!("{}\r\n", lines.join("\r\n")))).unwrap();

        let parsed = import_foods_txt(&txt_path, &units, Some(&meta)).unwrap();
        assert_eq!(parsed.len(), 1);
        let imp = &parsed[0];
        assert_eq!(imp.code, "M111311");
        // Native FUN_00489714 replaces '.' with ',' in exported lebensmittel.txt rows
        assert_eq!(imp.name, "Cow's milk liquid milk, min, 45% fat (dry matter)");
        assert_eq!(imp.synonyms, "Whole milk, fresh");
        assert!((imp.nutrients[0] - 498.5).abs() < 1e-4);
        assert!((imp.nutrients[1] - 84.25).abs() < 1e-4);
        assert!((imp.nutrients[2] - 0.0).abs() < 1e-6);
        assert!((imp.nutrients[3] - (-1.16955e-7)).abs() < 1e-10);
        assert!((imp.nutrients[4] - (-1.16955e-7)).abs() < 1e-10);
        assert!((imp.kitchen_waste - 5.5).abs() < 1e-4);
        assert!((imp.default_portion_g - 200.0).abs() < 1e-4);
        assert_eq!(imp.portions.len(), 2);
        assert_eq!(imp.portions[0].label, "Cup");
        assert!((imp.portions[0].grams - 240.0).abs() < 1e-4);
        assert_eq!(imp.portions[1].label, "Portion 9");
        assert!((imp.portions[1].grams - 50.0).abs() < 1e-4);

        // 3. Header-only (0 valid foods) rejected with sp[275]
        let hdr_only = format!("{}\r\n{}\r\n{}\r\n", lines[0], lines[1], lines[2]);
        fs::write(&txt_path, encode_cp1252(&hdr_only)).unwrap();
        assert!(import_foods_txt(&txt_path, &units, Some(&meta)).unwrap_err().contains("variable names"));

        // 4. Mutated header column rejected with sp[275]
        let bad_hdr = format!("{}\r\n{}\r\n{}\r\n{}\r\n", lines[0], lines[1].replace("Synonyms", "Alt"), lines[2], lines[3]);
        fs::write(&txt_path, encode_cp1252(&bad_hdr)).unwrap();
        assert!(import_foods_txt(&txt_path, &units, Some(&meta)).unwrap_err().contains("variable names"));

        // 5. BLS REPLACE ALL save + reload keeps portions & doesn't touch rezepte.dat
        let bls_path = dir.join("bls.dat");
        save_bls(&bls_path, &units, std::slice::from_ref(&orig)).unwrap();
        save_bls(&bls_path, &units, &parsed).unwrap();
        assert!(dir.join("bls.bak").exists());
        let reloaded = parse_bls(&bls_path, &units).unwrap();
        assert_eq!(reloaded.len(), 1);
        assert_eq!(reloaded[0].name, "Cow's milk liquid milk, min, 45% fat (dry matter)");
        assert_eq!(reloaded[0].synonyms, orig.synonyms);
        assert_eq!(reloaded[0].portions.len(), 2);

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn parse_winebis_defaults_reads_all_options_and_no_sentinel() {
        let mut wb = vec![0u8; 0x1167];
        wb[0x51..0x55].copy_from_slice(&1.0_f32.to_le_bytes()); // kJ
        wb[0x0C92] = b'D'; // Fix values
        wb[0x0D9F] = 7;
        wb[0x0DA0..0x0DA7].copy_from_slice(b"rda.rcd");
        wb[0x0DE1] = 12;
        wb[0x0DE2..0x0DEE].copy_from_slice(b"template.dot");
        wb[0x0E32] = b'g'; // print with diagram
        wb[0x0E34] = 0xE1; // "no"
        wb[0x0E35] = 0xE1; // "no"
        wb[0x0ED8] = 100; // Column for portion measures enabled

        let d = parse_winebis_defaults(&wb);
        assert_eq!(d.kcal, Some(false));
        assert_eq!(d.use_12_30_58, Some(false));
        assert_eq!(d.rec_file_hint.as_deref(), Some("rda.rcd"));
        assert_eq!(d.printout_template.as_deref(), Some("template.dot"));
        assert_eq!(d.print_with_diagram, Some(true));
        assert_eq!(d.print_indices, Some([-1, -1]));
        assert_eq!(d.show_portion_col, Some(true));

        // Verify empty template & kcal & Calculated defaults
        wb[0x51..0x55].copy_from_slice(&4.184_f32.to_le_bytes());
        wb[0x0C92] = b'B';
        wb[0x0DE1] = 0;
        wb[0x0E32] = b'n';
        wb[0x0E34] = 1;
        wb[0x0E35] = 5;
        wb[0x0ED8] = 0;
        let d2 = parse_winebis_defaults(&wb);
        assert_eq!(d2.kcal, Some(true));
        assert_eq!(d2.use_12_30_58, Some(true));
        assert_eq!(d2.printout_template.as_deref(), Some(""));
        assert_eq!(d2.print_with_diagram, Some(false));
        assert_eq!(d2.print_indices, Some([0, 4]));
        assert_eq!(d2.show_portion_col, Some(false));

        // Truncated buffers return safe None without panicking
        assert_eq!(parse_winebis_defaults(&[]), WinebisDefaults::default());
        let short = vec![0u8; 100];
        assert_eq!(parse_winebis_defaults(&short).use_12_30_58, None);
    }

    #[test]
    fn parse_winebis_view_files_and_sanitize_named_nutrients() {
        let mut wb = vec![0u8; 0x0876];
        // Active nutrients at 0x57 (1-based): 1 (energy), 3 (protein), 135 (unnamed slot), 0-terminated
        wb[0x57] = 1;
        wb[0x58] = 3;
        wb[0x59] = 135;
        wb[0x5A] = 1; // duplicate skipped
        wb[0x5B] = 0;
        wb[0x5C] = 9; // ignored after 0 terminator
        // Custom view name[1] at 0x137 + 0x29 = 0x160
        wb[0x160] = 6;
        wb[0x161..0x167].copy_from_slice(b"Custom");
        // Custom view list[1] at 0x256 + 0xE0 = 0x336
        wb[0x336] = 1;
        wb[0x337] = 10;

        let d = parse_winebis_defaults(&wb);
        assert_eq!(d.default_display_indices.as_deref(), Some(&[0, 2, 134][..]));
        let presets = d.default_presets.expect("7 presets");
        assert_eq!(presets.len(), 7);
        assert_eq!(presets[0].0, "Standard");
        assert_eq!(presets[1].0, "Custom");
        assert_eq!(presets[1].1, vec![0, 9]);

        // Truncated 1 byte before end of preset block returns None without panicking
        assert_eq!(parse_winebis_defaults(&wb[..0x0875]).default_presets, None);

        // sanitize_display_indices and analyze_plan_with_indices strip empty-named slots
        let mut meta = vec![
            NutrientMeta {
                index: 0,
                name: String::new(),
                short_name: String::new(),
                unit: String::new(),
                code: String::new(),
                decimals: 1,
            };
            NUM_NUTRIENTS
        ];
        meta[0].name = "energy".into();
        meta[0].short_name = "Energy".into();
        meta[0].unit = "kJ".into();
        meta[2].name = "protein".into();
        meta[2].short_name = "Protein".into();
        meta[2].unit = "g".into();

        let sanitized = sanitize_display_indices(&[2, 134, 999, 0, 2], &meta);
        assert_eq!(sanitized, vec![0, 2]);

        let mut food_vals = vec![0.0_f32; NUM_NUTRIENTS];
        food_vals[0] = 100.0;
        food_vals[2] = 5.0;
        food_vals[134] = 9.0;
        let foods = vec![FoodRecord {
            code: "F1".into(),
            name: "Test".into(),
            synonyms: String::new(),
            nutrients: food_vals,
            default_portion_g: 100.0,
            portions: Vec::new(),
            kitchen_waste: 0.0,
            has_picture: false,
        }];
        let mut by_code = HashMap::new();
        by_code.insert("F1".into(), 0);
        let plan = analyze_plan_with_indices(
            &[DietItem {
                meal: String::new(),
                grams: 100.0,
                code: "F1".into(),
                name: "Test".into(),
            }],
            &by_code,
            &foods,
            &meta,
            None,
            &[0, 134, 2],
            false,
            1,
            false,
            None,
        );
        let row_indices: Vec<usize> = plan.rows.iter().map(|r| r.index).collect();
        assert_eq!(row_indices, vec![0, 2]);
    }

    #[test]
    fn rcd_save_clears_readonly_and_reset_reads_stem_org_or_errors() {
        let dir = std::env::temp_dir().join("nutrisurvey_rcd_153_test");
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();

        let mut orig_vals = vec![-1.0_f32; NUM_NUTRIENTS];
        orig_vals[0] = 7950.0;
        orig_vals[37] = 1.25;
        let orig = vec![RecGroup {
            label: "Women 19-24 years".into(),
            nutrients: orig_vals,
        }];
        let mut mod_vals = vec![f32::NAN; NUM_NUTRIENTS];
        mod_vals[0] = 9000.0;
        mod_vals[2] = -5.0;
        let modified = vec![RecGroup {
            label: "A".repeat(70),
            nutrients: mod_vals,
        }];

        let rcd_path = dir.join("dge2000.rcd");
        save_rcd(&rcd_path, &modified).unwrap();
        let mut perms = fs::metadata(&rcd_path).unwrap().permissions();
        perms.set_readonly(true);
        fs::set_permissions(&rcd_path, perms).unwrap();

        // save_rcd_file clears ReadOnly, truncates label <= 60, normalizes negative/NaN -> -1.0
        save_rcd_file(&dir, "dge2000.rcd", &modified).unwrap();
        let reloaded = parse_rcd(&rcd_path).unwrap();
        assert_eq!(reloaded[0].label.len(), 60);
        assert_eq!(reloaded[0].nutrients[2], -1.0);
        assert_eq!(reloaded[0].nutrients[3], -1.0);

        // Missing .org returns explicit error without touching modified file
        let err = reset_rcd_from_org(&dir, "dge2000.rcd").unwrap_err();
        assert_eq!(err, "Original file dge2000.org could not be found!");

        // Primary <stem>.org restores & overwrites ReadOnly target
        save_rcd(&dir.join("dge2000.org"), &orig).unwrap();
        let mut ro = fs::metadata(&rcd_path).unwrap().permissions();
        ro.set_readonly(true);
        fs::set_permissions(&rcd_path, ro).unwrap();
        let restored = reset_rcd_from_org(&dir, "dge2000.rcd").unwrap();
        assert_eq!(restored.len(), 1);
        assert_eq!(restored[0].label, "Women 19-24 years");
        assert!((restored[0].nutrients[37] - 1.25).abs() < 1e-6);
        assert_eq!(parse_rcd(&rcd_path).unwrap()[0].label, "Women 19-24 years");

        // Rejects path traversal
        assert!(reset_rcd_from_org(&dir, "../dge2000.rcd").is_err());

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn sprache_and_deckung_roundtrip_and_readonly_reset() {
        let dir = std::env::temp_dir().join("nutrisurvey_sprache_deckung_test");
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();

        let mut lines: Vec<String> = Vec::new();
        for i in 0..NUM_NUTRIENTS {
            if i == 0 {
                lines.extend(["energy".into(), "energy".into(), "kJ".into(), "EN".into(), "1".into()]);
            } else if i == 2 {
                lines.extend(["protein".into(), "protein".into(), "g".into(), "PR".into(), "3".into()]);
            } else {
                lines.extend([String::new(), String::new(), String::new(), "X1".into(), "0".into()]);
            }
        }
        lines.extend([
            "¥".into(),
            "Little wine glass".into(),
            "¥".into(),
            "BREAKFAST".into(),
            "¥".into(),
            "[ 4] Writing".into(),
            "¥".into(),
            "[10] Billiard".into(),
            "¥".into(),
            "0001 Women 19-24 years".into(),
        ]);
        let orig_bytes = encode_cp1252(&format!("{}\r\n", lines.join("\r\n")));
        let spr_path = dir.join("sprache.dat");
        fs::write(&spr_path, &orig_bytes).unwrap();
        let mut ro = fs::metadata(&spr_path).unwrap().permissions();
        ro.set_readonly(true);
        fs::set_permissions(&spr_path, ro).unwrap();

        // Missing sprache.org returns explicit error
        assert_eq!(
            reset_sprache_from_org(&dir).unwrap_err(),
            "Original file sprache.org could not be found!"
        );
        fs::write(dir.join("sprache.org"), &orig_bytes).unwrap();

        // Edit custom nutrient slot 135 (index 134), add heading, occupation, and sport
        let (mut meta, _) = parse_sprache(&spr_path).unwrap();
        meta[134].name = "Taurine".into();
        meta[134].short_name = "Taur".into();
        meta[134].unit = "mg".into();
        meta[134].decimals = 2;

        save_sprache_full(
            &spr_path,
            &meta,
            &["BREAKFAST".into(), "SUPPER".into()],
            &[(4, "Writing".into()), (12, "Walking".into())],
            &[(10, "Billiard".into()), (40, "Cycling".into())],
        )
        .unwrap();

        let saved_text = decode_cp1252(&fs::read(&spr_path).unwrap());
        let saved_lines: Vec<&str> = saved_text.lines().collect();
        let delim_count = saved_lines.iter().filter(|l| **l == "¥").count();
        assert_eq!(delim_count, 5);
        assert_eq!(saved_lines.iter().filter(|l| l.contains("Billiard")).count(), 1);
        assert_eq!(saved_lines.last().copied(), Some("0001 Women 19-24 years"));

        let (re_meta, _) = parse_sprache(&spr_path).unwrap();
        assert_eq!(re_meta[0].code, "EN");
        assert_eq!(re_meta[134].name, "Taurine");
        assert_eq!(re_meta[134].code, "X1");
        let (re_head, re_occ, re_spr) = parse_sprache_extras(&spr_path).unwrap();
        assert_eq!(re_head, vec!["BREAKFAST", "SUPPER"]);
        assert_eq!(re_occ, vec![(4, "Writing".into()), (12, "Walking".into())]);
        assert_eq!(re_spr, vec![(10, "Billiard".into()), (40, "Cycling".into())]);

        // Reset restores ReadOnly sprache.dat back to sprache.org
        let mut ro2 = fs::metadata(&spr_path).unwrap().permissions();
        ro2.set_readonly(true);
        fs::set_permissions(&spr_path, ro2).unwrap();
        reset_sprache_from_org(&dir).unwrap();
        assert_eq!(fs::read(&spr_path).unwrap(), orig_bytes);

        // DECKUNG.DAT ReadOnly write + parse roundtrip
        let dek_path = resolve_deckung_path(&dir);
        save_deckung(
            &dek_path,
            &[
                ("protein".into(), vec!["J381011".into(), "M713100".into()]),
                ("empty".into(), vec![]),
                ("Vit. C (ascorbic acid)".into(), vec!["F301111".into()]),
            ],
        )
        .unwrap();
        let mut ro_dek = fs::metadata(&dek_path).unwrap().permissions();
        ro_dek.set_readonly(true);
        fs::set_permissions(&dek_path, ro_dek).unwrap();
        save_deckung(
            &dek_path,
            &[("protein".into(), vec!["J381011".into()])],
        )
        .unwrap();
        let re_dek = parse_deckung(&dek_path).unwrap();
        assert_eq!(re_dek, vec![("protein".into(), vec!["J381011".into()])]);

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn import_previous_version_validates_and_upgrades_legacy_formats() {
        let base = std::env::temp_dir().join("nutrisurvey_import_prev_test");
        let _ = fs::remove_dir_all(&base);
        let src = base.join("old_2005");
        let dst = base.join("new_2007");
        let empty_dir = base.join("no_bls");
        fs::create_dir_all(&src).unwrap();
        fs::create_dir_all(&dst).unwrap();
        fs::create_dir_all(&empty_dir).unwrap();

        let mut meta = vec![NutrientMeta {
            index: 0,
            name: "energy".into(),
            short_name: "ENER".into(),
            unit: "kJ".into(),
            code: "ENER".into(),
            decimals: 1,
        }];
        meta.push(NutrientMeta {
            index: 2,
            name: "protein".into(),
            short_name: "PROT".into(),
            unit: "g".into(),
            code: "PROT".into(),
            decimals: 3,
        });

        // 1. Validation: no checkbox -> sp[635]; same dir or missing bls.dat -> sp[634]
        let all_opts = ImportPrevOpts { import_foods: true, import_def: true, import_rcd: true, import_ffq: true };
        assert_eq!(import_previous_version(&src, &dst, &meta, ImportPrevOpts::default()).unwrap_err(), SP_635_NO_SELECTION);
        assert_eq!(import_previous_version(&empty_dir, &dst, &meta, all_opts).unwrap_err(), SP_634_INVALID_DIR);

        // 2. Legacy 673-B bls.dat (2005) + ReadOnly destination + backup .bak
        let mut bls_2005 = vec![0_u8; 673];
        write_short_str(&mut bls_2005[0..8], 7, "F110111");
        write_short_str(&mut bls_2005[8..69], 60, "Apple legacy");
        bls_2005[0x045..0x049].copy_from_slice(&217.0_f32.to_le_bytes()); // energy
        bls_2005[0x045 + 135 * 4..0x049 + 135 * 4].copy_from_slice(&0.0_f32.to_le_bytes()); // clamp <=0 -> -1e-7
        bls_2005[0x271..0x275].copy_from_slice(&125.0_f32.to_le_bytes());
        bls_2005[0x275..0x279].copy_from_slice(&150.0_f32.to_le_bytes());
        bls_2005[0x295] = 1;
        bls_2005[0x29D..0x2A1].copy_from_slice(&10.0_f32.to_le_bytes());
        fs::write(src.join("bls.dat"), &bls_2005).unwrap();
        assert_eq!(import_previous_version(&src, &src, &meta, all_opts).unwrap_err(), SP_634_INVALID_DIR);

        // Pre-existing ReadOnly targets in dst (including bls.bak & custom.rcd)
        let dst_bls = dst.join("bls.dat");
        fs::write(&dst_bls, [0_u8; 1156]).unwrap();
        let mut p_bls = fs::metadata(&dst_bls).unwrap().permissions();
        p_bls.set_readonly(true);
        fs::set_permissions(&dst_bls, p_bls).unwrap();
        fs::write(dst.join("bls.bak"), b"oldbak").unwrap();
        let mut p_bak = fs::metadata(dst.join("bls.bak")).unwrap().permissions();
        p_bak.set_readonly(true);
        fs::set_permissions(dst.join("bls.bak"), p_bak).unwrap();

        // 3. Legacy fixed-width rezepte.dat with '@' note + separator line
        let rez_old = " 1825_014800 Apple sauce (R)\r\nZusammensetzung:\r\n 1500F110111 Apple fresh@cored\r\nNote line 1\r\n     _       \r\n";
        fs::write(src.join("rezepte.dat"), encode_cp1252(rez_old)).unwrap();

        // 4. Legacy 617-B custom.rcd + ReadOnly destination
        let mut rcd_old = vec![0_u8; 617];
        write_short_str(&mut rcd_old[0..61], 60, "Adult custom");
        rcd_old[0x03D..0x041].copy_from_slice(&8500.0_f32.to_le_bytes());
        fs::write(src.join("custom_plan.rcd"), &rcd_old).unwrap();
        let dst_rcd = dst.join("custom_plan.rcd");
        fs::write(&dst_rcd, vec![0_u8; 957]).unwrap();
        let mut p_rcd = fs::metadata(&dst_rcd).unwrap().permissions();
        p_rcd.set_readonly(true);
        fs::set_permissions(&dst_rcd, p_rcd).unwrap();

        // 5. DECKUNG.DAT old short_name -> full name
        fs::write(src.join("deckung.dat"), encode_cp1252("þPROT\r\n\r\nF110111\r\n")).unwrap();

        // 6. Legacy fixed-width foodfreq.dat
        let ffq_old = "             BREAKFAST\r\n\r\n0    F110111 Apple fresh (125 g)\r\n";
        fs::write(src.join("foodfreq.dat"), encode_cp1252(ffq_old)).unwrap();

        let imported = import_previous_version(&src, &dst, &meta, all_opts).unwrap();
        assert!(imported.contains(&"bls.dat".to_string()));
        assert!(imported.contains(&"rezepte.dat".to_string()));
        assert!(imported.contains(&"DECKUNG.DAT".to_string()) || imported.contains(&"deckung.dat".to_string()));
        assert!(imported.contains(&"custom_plan.rcd".to_string()));
        assert!(imported.contains(&"foodfreq.dat".to_string()));
        assert_eq!(fs::read(dst.join("bls.bak")).unwrap(), vec![0_u8; 1156]);

        let mut units = HashMap::new();
        units.insert(1_u8, "g".to_string());
        let foods = parse_bls(&dst_bls, &units).unwrap();
        assert_eq!(foods.len(), 1);
        assert_eq!(foods[0].code, "F110111");
        assert_eq!(foods[0].name, "Apple legacy");
        assert!((foods[0].nutrients[0] - 217.0).abs() < 1e-4);
        assert!(foods[0].nutrients[135] < 0.0 && foods[0].nutrients[223] < 0.0);
        assert_eq!(foods[0].kitchen_waste, 10.0);

        let recipes = parse_rezepte(&dst.join("rezepte.dat")).unwrap();
        let r = recipes.get("_014800").unwrap();
        assert_eq!(r.ingredients.len(), 1);
        assert_eq!(r.ingredients[0].name, "Apple fresh");
        assert_eq!(r.ingredients[0].notes, "cored");
        assert_eq!(r.notes, "Note line 1");

        let rec_groups = parse_rcd(&dst_rcd).unwrap();
        assert_eq!(rec_groups.len(), 1);
        assert_eq!(rec_groups[0].label, "Adult custom");
        assert!((rec_groups[0].nutrients[0] - 8500.0).abs() < 1e-4);
        assert_eq!(rec_groups[0].nutrients[200], -1.0);

        let dek = parse_deckung(&resolve_deckung_path(&dst)).unwrap();
        assert_eq!(dek, vec![("protein".into(), vec!["F110111".into()])]);

        let mut by_code = HashMap::new();
        by_code.insert("F110111".into(), 0_usize);
        let (ffq_rows, _) = parse_diet_epl_grid_opts(&dst.join("foodfreq.dat"), &by_code, &foods, true).unwrap();
        assert!(ffq_rows.len() >= 3);

        // Also test 708-B (0x2C4) remap spot-check
        let mut bls_708 = vec![0_u8; 708];
        write_short_str(&mut bls_708[0..8], 7, "A000001");
        write_short_str(&mut bls_708[8..69], 60, "Very old food");
        bls_708[0x045 + 45 * 4..0x045 + 46 * 4].copy_from_slice(&12.5_f32.to_le_bytes()); // -> dst[44]
        bls_708[0x271..0x275].copy_from_slice(&77.0_f32.to_le_bytes()); // -> dst[133]
        bls_708[0x294..0x298].copy_from_slice(&100.0_f32.to_le_bytes()); // default portion
        let up_708 = upgrade_bls_bytes(&bls_708).unwrap();
        assert_eq!(up_708.len(), 1156);
        assert_eq!(read_f32_le(&up_708, 0x0D2 + 44 * 4), 12.5);
        assert_eq!(read_f32_le(&up_708, 0x0D2 + 133 * 4), 77.0);
        assert_eq!(read_f32_le(&up_708, 0x452), 100.0);

        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn anthro_nchs_and_data_roundtrip_preserve_ai_commas_and_bak() {
        let base = std::env::temp_dir().join("ns_anthro_156_test");
        let _ = fs::remove_dir_all(&base);
        fs::create_dir_all(&base).unwrap();
        let dat = base.join("anthro_data.dat");

        // Write native-like file with ReadOnly attribute
        let sample = "dmy\r\n¥\r\nKofi Kwanza\r\nf\r\n25/10/2001\r\nAI: Additional information\r\n25/10/2005\t16,6\t100\r\n";
        fs::write(&dat, encode_cp1252(sample)).unwrap();
        let mut p = fs::metadata(&dat).unwrap().permissions();
        p.set_readonly(true);
        fs::set_permissions(&dat, p).unwrap();

        let mut parsed = parse_anthro_children(&dat).unwrap();
        assert_eq!(parsed.len(), 1);
        assert_eq!(parsed[0].name, "Kofi Kwanza");
        assert_eq!(parsed[0].info, "Additional information");
        assert!((parsed[0].visits[0].weight_kg - 16.6).abs() < 1e-4);
        assert_eq!(parsed[0].visits[0].height_cm, 100.0);

        // Include empty row (should be pruned) & save (should create .bak & clear ReadOnly)
        parsed[0].visits.push(AnthroVisit { date: "".into(), weight_kg: 0.0, height_cm: 0.0 });
        parsed[0].sex = "boy".into();
        save_anthro_children(&dat, &parsed).unwrap();

        assert!(base.join("anthro_data.bak").exists());
        let saved_text = decode_cp1252(&fs::read(&dat).unwrap());
        assert!(saved_text.contains("\r\nm\r\n25/10/2001\r\nAI: Additional information\r\n25/10/2005\t16,6\t100\r\n"));
        assert_eq!(parse_anthro_children(&dat).unwrap()[0].visits.len(), 1);

        // NCHS 1977 metrics & curves work without ant_new.dat / who2005
        let m = compute_anthro_metrics_with_opts(&[], None, "f", 1461.0, 16.6, 100.0, false, None, true);
        assert!(m.waz.is_some() && m.haz.is_some() && m.whz.is_some() && m.bmiz.is_none());
        let c_wa = compute_anthro_curve_series(&[], None, "w", "waz", true);
        assert!(c_wa.first().unwrap().x == 0.0 && (c_wa.last().unwrap().x - 18.0).abs() < 0.05);
        let c_wh = compute_anthro_curve_series(&[], None, "w", "whz", true);
        assert!(c_wh.first().unwrap().x == 49.0 && c_wh.last().unwrap().x == 137.0);

        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn validate_external_url_enforces_scheme_whitelist_and_safety() {
        assert_eq!(validate_external_url("https://www.nutrisurvey.de").unwrap(), "https://www.nutrisurvey.de");
        assert_eq!(validate_external_url("https://github.com/Adikafazaa").unwrap(), "https://github.com/Adikafazaa");
        assert_eq!(validate_external_url("mailto:mail@nutrisurvey.de").unwrap(), "mailto:mail@nutrisurvey.de");
        assert_eq!(validate_external_url("mailto:adikafaza21@gmail.com").unwrap(), "mailto:adikafaza21@gmail.com");
        assert!(validate_external_url("javascript:alert(1)").is_err());
        assert!(validate_external_url("file:///C:/Windows/win.ini").is_err());
        assert!(validate_external_url("www.nutrisurvey.de").is_err());
        assert!(validate_external_url("https://example.com & calc").is_err());
        assert!(validate_external_url("mailto:invalid").is_err());
    }

    fn make_test_meta_4() -> Vec<NutrientMeta> {
        vec![
            NutrientMeta { index: 0, name: "Energy".into(), short_name: "ENER".into(), unit: "kJ".into(), code: "ENER".into(), decimals: 1 },
            NutrientMeta { index: 1, name: "Water".into(), short_name: "WATER".into(), unit: "g".into(), code: "WATER".into(), decimals: 1 },
            NutrientMeta { index: 2, name: "Protein".into(), short_name: "PROT".into(), unit: "g".into(), code: "PROT".into(), decimals: 1 },
            NutrientMeta { index: 3, name: "Fat".into(), short_name: "FAT".into(), unit: "g".into(), code: "FAT".into(), decimals: 1 },
        ]
    }

    fn make_test_food(code: &str, name: &str, vals: &[(usize, f32)]) -> FoodRecord {
        let mut nutrients = vec![0.0_f32; NUM_NUTRIENTS];
        for &(idx, v) in vals {
            nutrients[idx] = v;
        }
        FoodRecord {
            code: code.into(),
            name: name.into(),
            synonyms: String::new(),
            nutrients,
            default_portion_g: 100.0,
            portions: Vec::new(),
            kitchen_waste: 0.0,
            has_picture: false,
        }
    }

    #[test]
    fn fa_marks_negative_sentinel_unavailable_preserving_zero_amount() {
        let meta = make_test_meta_4();
        let foods = vec![make_test_food("F1", "Test food", &[(0, 418.4), (1, 0.0), (2, -1.0), (3, -1e-7)])];
        let by_code: HashMap<String, usize> = [("F1".into(), 0)].into_iter().collect();
        let rows = vec![
            GridRow { kind: GridRowKind::Heading, code: String::new(), name: "BREAKFAST".into(), grams: 0.0, portion: String::new(), meal: "BREAKFAST".into() },
            GridRow { kind: GridRowKind::Food, code: "F1".into(), name: "Test food".into(), grams: 50.0, portion: String::new(), meal: "BREAKFAST".into() },
            GridRow { kind: GridRowKind::Empty, code: String::new(), name: String::new(), grams: 0.0, portion: String::new(), meal: String::new() },
        ];

        let fa = analyze_single_food(&rows, 1, &by_code, &foods, &meta, None, &[0, 1, 2, 3], true, false, None);
        assert!((fa.rows[0].amount - 100.0).abs() < 1e-4);
        assert!(!fa.rows[0].unavailable);
        assert_eq!(fa.rows[1].amount, 0.0);
        assert!(!fa.rows[1].unavailable);
        assert_eq!(fa.rows[2].amount, -1.16955e-7);
        assert!(fa.rows[2].unavailable);
        assert_eq!(fa.rows[3].amount, -1.16955e-7);
        assert!(fa.rows[3].unavailable);

        let fa_heading = analyze_single_food(&rows, 0, &by_code, &foods, &meta, None, &[0, 1, 2, 3], true, false, None);
        assert!(fa_heading.rows.iter().all(|r| r.amount == 0.0 && !r.unavailable));

        let ta = analyze_plan_with_indices(&rows_to_diet_items(&rows), &by_code, &foods, &meta, None, &[0, 1, 2, 3], true, 1, false, None);
        assert!(!ta.rows[0].unavailable && !ta.rows[1].unavailable);
        assert!(ta.rows[2].unavailable && ta.rows[3].unavailable);
        assert_eq!(ta.rows[2].amount, -1.16955e-7);
        assert_eq!(ta.rows[2].pct_of_rec, None);
    }

    #[test]
    fn ma_splits_on_empty_rows_and_zeros_non_food_cursor() {
        let meta = make_test_meta_4();
        let foods = vec![
            make_test_food("F1", "Food 1", &[(0, 418.4)]), // 100 kcal / 100g
            make_test_food("F2", "Food 2", &[(0, 836.8)]), // 200 kcal / 100g
        ];
        let by_code: HashMap<String, usize> = [("F1".into(), 0), ("F2".into(), 1)].into_iter().collect();
        let rows = vec![
            GridRow { kind: GridRowKind::Heading, code: String::new(), name: "BREAKFAST".into(), grams: 0.0, portion: String::new(), meal: "BREAKFAST".into() },
            GridRow { kind: GridRowKind::Food, code: "F1".into(), name: "Food 1".into(), grams: 100.0, portion: String::new(), meal: "BREAKFAST".into() },
            GridRow { kind: GridRowKind::Food, code: "F1".into(), name: "Food 1".into(), grams: 50.0, portion: String::new(), meal: "BREAKFAST".into() },
            GridRow { kind: GridRowKind::Empty, code: String::new(), name: String::new(), grams: 0.0, portion: String::new(), meal: "BREAKFAST".into() },
            GridRow { kind: GridRowKind::Food, code: "F2".into(), name: "Food 2".into(), grams: 100.0, portion: String::new(), meal: "BREAKFAST".into() },
            GridRow { kind: GridRowKind::Food, code: String::new(), name: String::new(), grams: 50.0, portion: String::new(), meal: "BREAKFAST".into() },
            GridRow { kind: GridRowKind::Empty, code: String::new(), name: String::new(), grams: 0.0, portion: String::new(), meal: "BREAKFAST".into() },
        ];

        assert_eq!(analyze_meal(&rows, 0, &by_code, &foods, &meta, None, &[0], true, 1, false, None).rows[0].amount, 0.0);
        // Empty row immediately before a food block analyzes that enclosing meal block (TMain__Zwischenanalyse)
        let before_f2 = analyze_meal(&rows, 3, &by_code, &foods, &meta, None, &[0], true, 1, false, None).rows[0].amount;
        assert!((before_f2 - 200.0).abs() < 1e-4);
        assert_eq!(analyze_meal(&rows, 5, &by_code, &foods, &meta, None, &[0], true, 1, false, None).rows[0].amount, 0.0);
        assert_eq!(analyze_meal(&rows, 6, &by_code, &foods, &meta, None, &[0], true, 1, false, None).rows[0].amount, 0.0);

        let block1_a = analyze_meal(&rows, 1, &by_code, &foods, &meta, None, &[0], true, 1, false, None).rows[0].amount;
        let block1_b = analyze_meal(&rows, 2, &by_code, &foods, &meta, None, &[0], true, 1, false, None).rows[0].amount;
        assert!((block1_a - 150.0).abs() < 1e-4);
        assert!((block1_b - 150.0).abs() < 1e-4);

        let block2 = analyze_meal(&rows, 4, &by_code, &foods, &meta, None, &[0], true, 1, false, None).rows[0].amount;
        assert!((block2 - 200.0).abs() < 1e-4);
    }

    #[test]
    fn portion_unit_code_93_94_and_tsearch_cutoff_10000_parity() {
        let dir = std::env::temp_dir().join(format!("ns_m1_q135_parity_{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();

        let mut units = HashMap::new();
        units.insert(93_u8, "Bar".to_string());
        units.insert(94_u8, "Bar".to_string());

        let food = FoodRecord {
            code: "S900001".into(),
            name: "Candy bar".into(),
            synonyms: String::new(),
            nutrients: vec![0.0; NUM_NUTRIENTS],
            default_portion_g: 50.0,
            portions: vec![
                PortionOption { label: "Bar".into(), grams: 25.0, unit_code: Some(93) },
                PortionOption { label: "Bar".into(), grams: 50.0, unit_code: Some(94) },
            ],
            kitchen_waste: 0.0,
            has_picture: false,
        };
        let bls_path = dir.join("bls.dat");
        save_bls(&bls_path, &units, std::slice::from_ref(&food)).unwrap();
        let reloaded = parse_bls(&bls_path, &units).unwrap();
        assert_eq!(reloaded[0].portions[0].unit_code, Some(93));
        assert_eq!(reloaded[0].portions[1].unit_code, Some(94));

        let meta = make_test_meta_4();
        let txt_path = dir.join("lebensmittel.txt");
        export_foods_txt(&txt_path, &[food], &meta, &units, None).unwrap();
        let imported = import_foods_txt(&txt_path, &units, None).unwrap();
        assert_eq!(imported[0].portions[0].unit_code, Some(93));
        assert_eq!(imported[0].portions[1].unit_code, Some(94));
        let _ = fs::remove_dir_all(&dir);

        // TSearch '=' includes exact g_needed == 10000.0 (e.g. 10g protein with 0.1g/100g)
        let f_exact = make_test_food("P200000", "Wine", &[(0, 270.0), (2, 0.1)]);
        let f_over = make_test_food("P200001", "TooLow", &[(0, 270.0), (2, 0.09)]);
        let hits = search_foods_nutrients_native(
            &[f_exact, f_over],
            "=",
            &[],
            &[NutrientCriterion { nutrient_index: 2, op: "=".into(), value: 10.0 }],
            false,
            true,
        );
        assert_eq!(hits.len(), 1);
        assert_eq!(hits[0].code, "P200000");
        assert!((hits[0].values[0] - 10000.0).abs() < 1e-2);
    }

    #[test]
    fn search_foods_advanced_populates_synonyms_and_has_picture() {
        let mut f1 = make_test_food("F100", "Apple raw", &[(0, 217.6)]);
        f1.synonyms = "Pomme; Apfel".into();
        f1.has_picture = true;
        let f2 = make_test_food("F200", "Apple juice", &[(0, 192.5)]);
        let foods = vec![f1, f2];

        let hits = search_foods_advanced(&foods, "Apple", &[], &[], false, true, 10.0, false, &[], "none", 10);
        assert_eq!(hits.len(), 2);
        assert_eq!(hits[0].synonyms, "Pomme; Apfel");
        assert!(hits[0].has_picture);
        assert_eq!(hits[1].synonyms, "");
        assert!(!hits[1].has_picture);

        let j0 = serde_json::to_value(&hits[0]).unwrap();
        assert_eq!(j0["synonyms"], "Pomme; Apfel");
        assert_eq!(j0["hasPicture"], true);
        let j1 = serde_json::to_value(&hits[1]).unwrap();
        assert_eq!(j1["synonyms"], "");
        assert_eq!(j1["hasPicture"], false);
    }

    #[test]
    #[allow(clippy::excessive_precision)]
    fn x87_totals_accumulation_and_diet_footer_244e3_roundtrip() {
        // 1. Synthetic x87 FADD check: accumulating in f64 before FSTP f32 preserves exact LSB parity
        let f1 = make_test_food("T100001", "ItemA", &[(0, 418.4001)]);
        let f2 = make_test_food("T100002", "ItemB", &[(0, 418.4001)]);
        let foods_syn = vec![f1, f2];
        let mut by_syn = HashMap::new();
        by_syn.insert("T100001".to_string(), 0);
        by_syn.insert("T100002".to_string(), 1);
        let items_syn = vec![
            DietItem { meal: "BREAKFAST".into(), grams: 100.0, code: "T100001".into(), name: "ItemA".into() },
            DietItem { meal: "BREAKFAST".into(), grams: 100.0, code: "T100002".into(), name: "ItemB".into() },
        ];
        let tot_syn = calculate_totals(&items_syn, &by_syn, &foods_syn, false, 1);
        assert_eq!(tot_syn[0], (418.4001_f32 as f64 + 418.4001_f32 as f64) as f32);

        // 2. Synthetic L53/L54 ('2,44E3') footer round-trip + safe profile parse
        let dir = std::env::temp_dir().join(format!("ns_m1_diet_244e3_{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let l53 = "a 1 1170 6537w# 420 0[0] Sleeping#1020 2[2] Eating or sitting#   0 4[4] Light work#   0 8[8] Walking#   015[15] Cycling 15 km/h#   025[25] Swimming light#   035[35] Running 8 km/h#   045[45] Running 10 km/h#   060[60] Running 14 km/h#100## 0#  0#  0";
        let l54 = "1\t4\t2003\t5\t4\t2005\t125000\t21100\tm\t2,44E3\t";
        let epl_path = dir.join("diet_244e3.epl");
        let body = format!("\t\tBREAKFAST\r\n\t\t\r\n100\tT100001\tItemA\t\r\n{l53}\r\n{l54}\r\n\r\n");
        fs::write(&epl_path, encode_cp1252(&body)).unwrap();
        let (rows_rt, footers_rt) = parse_diet_epl_grid(&epl_path, &by_syn, &foods_syn).unwrap();
        assert_eq!(footers_rt.len(), 3);
        assert_eq!(footers_rt[0], l53);
        assert_eq!(footers_rt[1], l54);
        assert_eq!(footers_rt[2], "");
        assert_eq!(parse_epl_days(&footers_rt), 1);
        let prof_rt = parse_epl_rec_and_profile(&footers_rt);
        assert_eq!(prof_rt.rec_group_index, Some(0));
        let ei = prof_rt.energy_input.expect("valid energy profile on L53");
        assert_eq!((ei.age, ei.height_cm, ei.weight_kg, ei.sex.as_str()), (37, 170.0, 65.0, "w"));
        let exported = export_diet_epl_grid(&rows_rt, &footers_rt);
        let exp_lines: Vec<&str> = exported.lines().collect();
        assert_eq!(exp_lines[exp_lines.len() - 3], l53);
        assert_eq!(exp_lines[exp_lines.len() - 2], l54);
        let _ = fs::remove_dir_all(&dir);

        // 3. Real native fixtures (tktp_3days_case.epl & diet.epl) when available
        let ndir = native_dir();
        if !ndir.exists() { return; }
        let (_meta, units) = parse_sprache(&ndir.join("sprache.dat")).unwrap();
        let foods = parse_bls(&ndir.join("bls.dat"), &units).unwrap();
        let by_code: HashMap<String, usize> = foods.iter().enumerate().map(|(i, f)| (f.code.clone(), i)).collect();

        let tktp_path = ndir.join("tktp_3days_case.epl");
        if tktp_path.exists() {
            let (t_rows, t_foot) = parse_diet_epl_grid(&tktp_path, &by_code, &foods).unwrap();
            let t_days = parse_epl_days(&t_foot);
            assert_eq!(t_days, 3);
            let t_tot = calculate_totals(&rows_to_diet_items(&t_rows), &by_code, &foods, true, t_days);
            assert_eq!(t_tot[0], 2188.23486328125_f32);
        }

        let diet_path = ndir.join("diet.epl");
        if diet_path.exists() {
            let (d_rows, d_foot) = parse_diet_epl_grid(&diet_path, &by_code, &foods).unwrap();
            assert_eq!(d_foot.first().map(String::as_str), Some(l53));
            assert_eq!(d_foot.get(1).map(String::as_str), Some(l54));
            let d_prof = parse_epl_rec_and_profile(&d_foot);
            assert!(d_prof.energy_input.is_some());
            let d_exp = export_diet_epl_grid(&d_rows, &d_foot);
            assert!(d_exp.contains(l54));
        }
    }

    #[test]
    fn autosum_row_deserializes_as_empty_no_double_count_and_epl_parity() {
        let json_rows = serde_json::json!([
            { "kind": "heading", "code": "", "name": "BREAKFAST", "grams": 0.0, "portion": "", "meal": "BREAKFAST" },
            { "kind": "food", "code": "F1", "name": "Apple", "grams": 100.0, "portion": "", "meal": "BREAKFAST" },
            { "kind": "autosum", "code": "", "name": "Σ SUM", "grams": 100.0, "portion": "", "meal": "BREAKFAST" },
            { "kind": "heading", "code": "", "name": "LUNCH", "grams": 0.0, "portion": "", "meal": "LUNCH" },
            { "kind": "food", "code": "F2", "name": "Bread", "grams": 50.0, "portion": "", "meal": "LUNCH" },
            { "kind": "autosum", "code": "", "name": "Σ SUM", "grams": 50.0, "portion": "", "meal": "LUNCH" }
        ]);
        let rows: Vec<GridRow> = serde_json::from_value(json_rows).expect("deserialize rows with autosum");
        assert_eq!(rows[2].kind, GridRowKind::Empty);
        assert_eq!(rows[5].kind, GridRowKind::Empty);

        let diet_items = rows_to_diet_items(&rows);
        assert_eq!(diet_items.len(), 2);
        assert_eq!(diet_items[0].code, "F1");
        assert_eq!(diet_items[1].code, "F2");

        let exported = export_diet_epl_grid(&rows, &[]);
        assert!(!exported.contains("SUM"));
        let lines: Vec<&str> = exported.lines().collect();
        assert_eq!(lines[0], "\t\tBREAKFAST");
        assert_eq!(lines[2], "\t\t");
        assert_eq!(lines[3], "\t\tLUNCH");
        assert_eq!(lines.len(), 8); // 5 interior lines (heading, food, blank, heading, food) + 3 default footer lines; trailing autosum stripped
    }

    #[test]
    fn validate_fta_filename_and_case_insensitive_resolvers() {
        assert!(validate_fta_filename("extra.fta").is_ok());
        assert!(validate_fta_filename("GESAMTER_BLS.FTA").is_ok());
        assert!(validate_fta_filename("").is_err());
        assert!(validate_fta_filename("bls.dat").is_err());
        assert!(validate_fta_filename("../x.fta").is_err());
        assert!(validate_fta_filename("sub/x.fta").is_err());
        assert!(validate_fta_filename("sub\\x.fta").is_err());

        let base = std::env::temp_dir().join(format!("ns_m1_ci_resolver_{}", std::process::id()));
        let _ = fs::remove_dir_all(&base);
        fs::create_dir_all(base.join("BILDER")).unwrap();
        fs::write(base.join("BLS.DAT"), b"test").unwrap();

        let resolved_file = resolve_data_file(&base, "bls.dat");
        assert!(resolved_file.is_file());
        assert_eq!(fs::read(&resolved_file).unwrap(), b"test");
        assert!(resolved_file
            .file_name()
            .and_then(|n| n.to_str())
            .is_some_and(|n| n.eq_ignore_ascii_case("BLS.DAT")));
        assert_eq!(resolve_data_file(&base, "missing.dat"), base.join("missing.dat"));

        let resolved_dir = resolve_data_dir(&base, "bilder").expect("bilder dir resolved");
        assert!(resolved_dir.is_dir());
        assert!(resolved_dir
            .file_name()
            .and_then(|n| n.to_str())
            .is_some_and(|n| n.eq_ignore_ascii_case("BILDER")));
        assert_eq!(resolve_data_dir(&base, "missing_dir"), None);

        let _ = fs::remove_dir_all(&base);
    }
}
