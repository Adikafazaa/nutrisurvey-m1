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
pub struct MacroPct {
    pub protein: f32,
    pub fat: f32,
    pub carb: f32,
    pub alcohol: f32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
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

// Default 24 displayed nutrients observed in live TMain ListBox
pub const DEFAULT_DISPLAY_INDICES: [usize; 24] = [
    0, 1, 2, 3, 4, 5, 8, 126, 131, 9, 11, 13, 16, 17, 21, 24, 27, 28, 29, 30, 31, 32, 35, 36,
];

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
    let totals = calculate_totals(items, foods_by_code, foods, kcal, days);
    let macro_pct = macro_energy_pct(&totals);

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

    let rows = DEFAULT_DISPLAY_INDICES
        .iter()
        .map(|&idx| {
            let m = &meta[idx];
            let amount = totals[idx];
            let rec = if rec_vals[idx] >= 0.0 { Some(rec_vals[idx]) } else { None };
            let pct_of_rec = rec.filter(|&r| r > 0.0).map(|r| (100.0 / r) * amount);
            let unit = if idx == 0 && kcal { "kcal".to_string() } else { m.unit.clone() };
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
}
