use crate::core::{
    analyze_plan_with_indices, rows_to_diet_items, search_foods_advanced, FoodRecord, GridRow,
    GridRowKind, NutrientMeta, RecGroup, DEFAULT_DISPLAY_INDICES, KCAL_FACTOR,
};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::{BTreeSet, HashMap};

const MAX_PROPOSED_ITEMS: usize = 30;

fn default_days() -> u32 {
    1
}

fn default_true() -> bool {
    true
}

fn default_display_mode() -> String {
    "TA".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct AiWorksheetRowSnap {
    pub row_index: usize,
    pub kind: String,
    #[serde(default)]
    pub code: String,
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub grams: f32,
    #[serde(default)]
    pub grams_text: Option<String>,
    #[serde(default)]
    pub portion: String,
    #[serde(default)]
    pub meal: String,
    #[serde(default)]
    pub sum_scope: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct AiWorksheetSnapshot {
    #[serde(default)]
    pub loaded: bool,
    #[serde(default)]
    pub current_file_path: Option<String>,
    #[serde(default = "default_days")]
    pub days: u32,
    #[serde(default)]
    pub rec_file: String,
    #[serde(default)]
    pub rec_group_index: usize,
    #[serde(default = "default_true")]
    pub kcal: bool,
    #[serde(default = "default_true")]
    pub use_12_30_58: bool,
    #[serde(default)]
    pub target_energy_kcal: Option<f32>,
    #[serde(default = "default_display_mode")]
    pub display_mode: String,
    #[serde(default)]
    pub display_indices: Vec<usize>,
    #[serde(default)]
    pub active_row: usize,
    #[serde(default)]
    pub rows: Vec<AiWorksheetRowSnap>,
}

impl Default for AiWorksheetSnapshot {
    fn default() -> Self {
        Self {
            loaded: false,
            current_file_path: None,
            days: 1,
            rec_file: String::new(),
            rec_group_index: 0,
            kcal: true,
            use_12_30_58: true,
            target_energy_kcal: None,
            display_mode: default_display_mode(),
            display_indices: Vec::new(),
            active_row: 0,
            rows: Vec::new(),
        }
    }
}

pub struct AiAppDataRef<'a> {
    pub foods: &'a [FoodRecord],
    pub by_code: &'a HashMap<String, usize>,
    pub meta: &'a [NutrientMeta],
    pub rec_files: &'a HashMap<String, Vec<RecGroup>>,
    pub headings: &'a [String],
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct AiToolLog {
    pub tool: String,
    pub label: String,
    pub detail: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct AiProposedFoodItem {
    pub code: String,
    pub food_name: String,
    pub amount_g: f32,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub meal_heading: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum AiPendingAction {
    InsertFoods {
        items: Vec<AiProposedFoodItem>,
    },
    UpdateAmount {
        #[serde(rename = "rowIndex")]
        row_index: usize,
        #[serde(rename = "foodName")]
        food_name: String,
        #[serde(rename = "oldAmountG")]
        old_amount_g: f32,
        #[serde(rename = "newAmountG")]
        new_amount_g: f32,
    },
    DeleteRows {
        #[serde(rename = "rowIndices")]
        row_indices: Vec<usize>,
        #[serde(rename = "rowLabels")]
        row_labels: Vec<String>,
    },
    TriggerAutosum {
        scope: String,
    },
    SwitchDisplayMode {
        mode: String,
        #[serde(rename = "internalMode")]
        internal_mode: String,
    },
}

pub fn openrouter_tool_definitions() -> Vec<Value> {
    vec![
        json!({
            "type": "function",
            "function": {
                "name": "search_food_db",
                "description": "Cari bahan pangan pada database bls.dat yang sedang dimuat berdasarkan nama, kata kunci, atau kode. Wajib dipanggil sebelum mengusulkan penambahan makanan agar nama dan kode makanan akurat.",
                "parameters": {
                    "type": "object",
                    "properties": {
                        "query": {
                            "type": "string",
                            "description": "Kata kunci atau kode bahan makanan (mis. 'apel', 'nasi putih', 'telur ayam')."
                        },
                        "limit": {
                            "type": "integer",
                            "description": "Maksimal jumlah hasil yang dikembalikan (1..25, default 10)."
                        }
                    },
                    "required": ["query"]
                }
            }
        }),
        json!({
            "type": "function",
            "function": {
                "name": "get_worksheet_state",
                "description": "Membaca isi worksheet NutriSurvey saat ini: daftar baris makanan beserta rowIndex (0-based), jumlah gram, waktu makan (heading), baris Auto SUM, hari, serta daftar heading tersedia.",
                "parameters": {
                    "type": "object",
                    "properties": {}
                }
            }
        }),
        json!({
            "type": "function",
            "function": {
                "name": "get_nutrition_analysis",
                "description": "Menghitung dan membaca ringkasan analisis gizi deterministik (TA & % kecukupan/A%) harian, persentase energi makronutrien, serta target rekomendasi aktif berdasarkan isi worksheet saat ini.",
                "parameters": {
                    "type": "object",
                    "properties": {}
                }
            }
        }),
        json!({
            "type": "function",
            "function": {
                "name": "propose_insert_foods",
                "description": "Mengusulkan penambahan satu atau beberapa bahan makanan beserta gramasi (dan waktu makan opsional) ke worksheet. Aksi tidak langsung mengubah worksheet sebelum pengguna menekan tombol Terapkan.",
                "parameters": {
                    "type": "object",
                    "properties": {
                        "items": {
                            "type": "array",
                            "minItems": 1,
                            "maxItems": 30,
                            "items": {
                                "type": "object",
                                "properties": {
                                    "food_name": {
                                        "type": "string",
                                        "description": "Nama persis (atau kode) bahan makanan dari hasil search_food_db."
                                    },
                                    "amount_g": {
                                        "type": "number",
                                        "description": "Berat bahan dalam gram (> 0)."
                                    },
                                    "meal_heading": {
                                        "type": "string",
                                        "description": "Opsional heading waktu makan (mis. 'BREAKFAST', 'LUNCH', 'DINNER')."
                                    }
                                },
                                "required": ["food_name", "amount_g"]
                            }
                        }
                    },
                    "required": ["items"]
                }
            }
        }),
        json!({
            "type": "function",
            "function": {
                "name": "propose_update_amount",
                "description": "Mengusulkan perubahan gramasi (amount_g) pada baris makanan tertentu berdasarkan row_index dari get_worksheet_state. Menunggu konfirmasi pengguna.",
                "parameters": {
                    "type": "object",
                    "properties": {
                        "row_index": {
                            "type": "integer",
                            "description": "Indeks baris (0-based) makanan di worksheet."
                        },
                        "new_amount_g": {
                            "type": "number",
                            "description": "Nilai berat baru dalam gram (> 0)."
                        }
                    },
                    "required": ["row_index", "new_amount_g"]
                }
            }
        }),
        json!({
            "type": "function",
            "function": {
                "name": "propose_delete_rows",
                "description": "Mengusulkan penghapusan baris makanan/heading tertentu di worksheet berdasarkan row_indices (0-based). Menunggu konfirmasi pengguna.",
                "parameters": {
                    "type": "object",
                    "properties": {
                        "row_indices": {
                            "type": "array",
                            "minItems": 1,
                            "items": { "type": "integer" },
                            "description": "Daftar indeks baris (0-based) yang akan dihapus."
                        }
                    },
                    "required": ["row_indices"]
                }
            }
        }),
        json!({
            "type": "function",
            "function": {
                "name": "propose_trigger_autosum",
                "description": "Mengusulkan penambahan baris Auto SUM (subtotal blok waktu makan 'block' atau total seluruh makanan 'all'). Menunggu konfirmasi pengguna.",
                "parameters": {
                    "type": "object",
                    "properties": {
                        "scope": {
                            "type": "string",
                            "enum": ["block", "all"],
                            "description": "'block' untuk subtotal blok terakhir, 'all' untuk Σ TOTAL seluruh waktu makan."
                        }
                    },
                    "required": ["scope"]
                }
            }
        }),
        json!({
            "type": "function",
            "function": {
                "name": "propose_switch_display_mode",
                "description": "Mengusulkan pergantian mode tampilan tabel NutriSurvey (TA, A%, FA, MA, NC). Menunggu konfirmasi pengguna.",
                "parameters": {
                    "type": "object",
                    "properties": {
                        "mode": {
                            "type": "string",
                            "enum": ["TA", "A%", "FA", "MA", "NC"],
                            "description": "Mode tampilan target."
                        }
                    },
                    "required": ["mode"]
                }
            }
        }),
    ]
}

fn round1(v: f32) -> f32 {
    if !v.is_finite() {
        return 0.0;
    }
    (v * 10.0).round() / 10.0
}

fn parse_lenient_usize(v: &Value) -> Option<usize> {
    if let Some(u) = v.as_u64() {
        return usize::try_from(u).ok();
    }
    if let Some(f) = v.as_f64() {
        if f.is_finite() && f >= 0.0 && f.fract().abs() < 1e-6 {
            return usize::try_from(f as u64).ok();
        }
    }
    if let Some(s) = v.as_str() {
        return s.trim().parse::<usize>().ok();
    }
    None
}

fn parse_lenient_f64(v: &Value) -> Option<f64> {
    if let Some(f) = v.as_f64() {
        return Some(f);
    }
    if let Some(s) = v.as_str() {
        return s.trim().replace(',', ".").parse::<f64>().ok();
    }
    None
}

fn multi_token_search<'a>(foods: &'a [FoodRecord], query: &str, limit: usize) -> Vec<&'a FoodRecord> {
    let tokens: Vec<String> = query
        .split_whitespace()
        .map(|t| t.trim().to_lowercase())
        .filter(|t| !t.is_empty())
        .collect();
    if tokens.is_empty() {
        return Vec::new();
    }
    let mut matches: Vec<&'a FoodRecord> = foods
        .iter()
        .filter(|f| {
            let hay = format!("{} {} {}", f.name, f.synonyms, f.code).to_lowercase();
            tokens.iter().all(|tok| hay.contains(tok.as_str()))
        })
        .collect();
    matches.truncate(limit);
    matches
}

fn search_food_candidates(foods: &[FoodRecord], query: &str, limit: usize) -> Vec<Value> {
    let cap = limit.clamp(1, 25);
    let hits = search_foods_advanced(foods, query, &[], &[], false, true, 10.0, false, &[], "none", cap);
    if !hits.is_empty() {
        return hits
            .into_iter()
            .map(|h| {
                json!({
                    "code": h.code,
                    "name": h.name,
                    "energyKcalPer100g": round1(h.energy_kcal),
                    "proteinGPer100g": round1(h.protein_g),
                    "fatGPer100g": round1(h.fat_g),
                    "carbGPer100g": round1(h.carb_g),
                    "defaultPortionG": round1(h.default_portion_g),
                })
            })
            .collect();
    }
    multi_token_search(foods, query, cap)
        .into_iter()
        .map(|f| {
            let e_kj = f.nutrients.first().copied().unwrap_or(0.0).max(0.0);
            let p_g = f.nutrients.get(2).copied().unwrap_or(0.0).max(0.0);
            let fat_g = f.nutrients.get(3).copied().unwrap_or(0.0).max(0.0);
            let c_g = f.nutrients.get(4).copied().unwrap_or(0.0).max(0.0);
            json!({
                "code": f.code,
                "name": f.name,
                "energyKcalPer100g": round1(e_kj / KCAL_FACTOR),
                "proteinGPer100g": round1(p_g),
                "fatGPer100g": round1(fat_g),
                "carbGPer100g": round1(c_g),
                "defaultPortionG": round1(f.default_portion_g),
            })
        })
        .collect()
}

fn resolve_food_record<'a>(data: &AiAppDataRef<'a>, name_or_code: &str) -> Result<&'a FoodRecord, String> {
    let clean = name_or_code.trim();
    if clean.is_empty() {
        return Err("Nama bahan makanan tidak boleh kosong.".to_string());
    }
    if let Some(&idx) = data.by_code.get(clean) {
        if let Some(f) = data.foods.get(idx) {
            return Ok(f);
        }
    }
    if let Some(f) = data
        .foods
        .iter()
        .find(|f| f.code.eq_ignore_ascii_case(clean) || f.name.trim().eq_ignore_ascii_case(clean))
    {
        return Ok(f);
    }

    let q_low = clean.to_lowercase();
    let prefix_matches: Vec<&'a FoodRecord> = data
        .foods
        .iter()
        .filter(|f| f.name.to_lowercase().starts_with(&q_low))
        .take(6)
        .collect();
    if prefix_matches.len() == 1 {
        return Ok(prefix_matches[0]);
    }

    let adv_hits =
        search_foods_advanced(data.foods, clean, &[], &[], false, true, 10.0, false, &[], "none", 6);
    if adv_hits.len() == 1 {
        if let Some(&idx) = data.by_code.get(&adv_hits[0].code) {
            if let Some(f) = data.foods.get(idx) {
                return Ok(f);
            }
        }
    }
    if !adv_hits.is_empty() {
        let opts: Vec<String> = adv_hits
            .iter()
            .take(5)
            .map(|h| format!("{} [{}]", h.name, h.code))
            .collect();
        return Err(format!(
            "Bahan \"{clean}\" memiliki lebih dari satu kandidat di database. Pilih nama atau kode persis: {}",
            opts.join("; ")
        ));
    }

    let tok_hits = multi_token_search(data.foods, clean, 6);
    if tok_hits.len() == 1 {
        return Ok(tok_hits[0]);
    }
    if !tok_hits.is_empty() {
        let opts: Vec<String> = tok_hits
            .iter()
            .take(5)
            .map(|f| format!("{} [{}]", f.name, f.code))
            .collect();
        return Err(format!(
            "Bahan \"{clean}\" memiliki beberapa kandidat di database. Pilih nama atau kode persis: {}",
            opts.join("; ")
        ));
    }

    Err(format!(
        "Bahan \"{clean}\" tidak ditemukan di database makanan (bls.dat). Gunakan tool search_food_db untuk mencari nama resminya terlebih dahulu."
    ))
}

fn snapshot_rows_to_grid_rows(snapshot: &AiWorksheetSnapshot) -> Vec<GridRow> {
    if snapshot.rows.is_empty() {
        return Vec::new();
    }
    let max_idx = snapshot
        .rows
        .iter()
        .map(|r| r.row_index)
        .max()
        .unwrap_or(0);
    let mut grid = vec![
        GridRow {
            kind: GridRowKind::Empty,
            code: String::new(),
            name: String::new(),
            grams: 0.0,
            portion: String::new(),
            meal: "BREAKFAST".to_string(),
        };
        max_idx + 1
    ];
    for r in &snapshot.rows {
        let kind = match r.kind.trim().to_ascii_lowercase().as_str() {
            "heading" => GridRowKind::Heading,
            "food" => GridRowKind::Food,
            _ => GridRowKind::Empty,
        };
        grid[r.row_index] = GridRow {
            kind,
            code: r.code.clone(),
            name: r.name.clone(),
            grams: r.grams,
            portion: r.portion.clone(),
            meal: r.meal.clone(),
        };
    }
    grid
}

fn handle_search_food_db(
    args: &Value,
    data: &AiAppDataRef<'_>,
    tool_logs: &mut Vec<AiToolLog>,
) -> String {
    if data.foods.is_empty() {
        return json!({
            "status": "error",
            "error": "Database makanan (bls.dat) belum dimuat di NutriSurvey-M1."
        })
        .to_string();
    }
    let query = args
        .get("query")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .unwrap_or("");
    if query.is_empty() {
        return json!({
            "status": "validation_error",
            "error": "Parameter 'query' wajib diisi."
        })
        .to_string();
    }
    let limit = args
        .get("limit")
        .and_then(parse_lenient_usize)
        .unwrap_or(10)
        .clamp(1, 25);

    let results = search_food_candidates(data.foods, query, limit);
    let count = results.len();
    let preview: Vec<String> = results
        .iter()
        .take(3)
        .filter_map(|v| v.get("name").and_then(|n| n.as_str()).map(String::from))
        .collect();
    let detail = if preview.is_empty() {
        format!("Query: \"{query}\" -> tidak ditemukan")
    } else {
        format!("Query: \"{query}\" -> {}", preview.join(", "))
    };
    tool_logs.push(AiToolLog {
        tool: "search_food_db".to_string(),
        label: format!("Mencari \"{query}\" di database ({count} hasil)"),
        detail,
    });

    json!({
        "status": "ok",
        "query": query,
        "count": count,
        "foods": results
    })
    .to_string()
}

fn handle_get_worksheet_state(
    snapshot: &AiWorksheetSnapshot,
    data: &AiAppDataRef<'_>,
    tool_logs: &mut Vec<AiToolLog>,
) -> String {
    let food_count = snapshot
        .rows
        .iter()
        .filter(|r| r.kind == "food" && !r.code.trim().is_empty())
        .count();
    tool_logs.push(AiToolLog {
        tool: "get_worksheet_state".to_string(),
        label: format!("Membaca isi worksheet ({food_count} bahan)"),
        detail: format!(
            "Mode: {} | Hari: {} | File: {}",
            snapshot.display_mode,
            snapshot.days.max(1),
            snapshot
                .current_file_path
                .as_deref()
                .unwrap_or("(Belum disimpan)")
        ),
    });

    json!({
        "status": "ok",
        "loaded": snapshot.loaded,
        "currentFilePath": snapshot.current_file_path,
        "days": snapshot.days.max(1),
        "recFile": snapshot.rec_file,
        "recGroupIndex": snapshot.rec_group_index,
        "kcal": snapshot.kcal,
        "displayMode": snapshot.display_mode,
        "activeRow": snapshot.active_row,
        "foodCount": food_count,
        "availableHeadings": data.headings,
        "rows": snapshot.rows
    })
    .to_string()
}

fn handle_get_nutrition_analysis(
    snapshot: &AiWorksheetSnapshot,
    data: &AiAppDataRef<'_>,
    tool_logs: &mut Vec<AiToolLog>,
) -> String {
    if data.foods.is_empty() || data.meta.is_empty() {
        return json!({
            "status": "error",
            "error": "Database dataset belum dimuat sehingga analisis gizi tidak dapat dihitung."
        })
        .to_string();
    }
    let grid_rows = snapshot_rows_to_grid_rows(snapshot);
    let items = rows_to_diet_items(&grid_rows);
    let indices = if snapshot.display_indices.is_empty() {
        DEFAULT_DISPLAY_INDICES.to_vec()
    } else {
        snapshot.display_indices.clone()
    };
    let rec_group = data
        .rec_files
        .get(&snapshot.rec_file)
        .and_then(|list| list.get(snapshot.rec_group_index));
    let days = snapshot.days.max(1);
    let analysis = analyze_plan_with_indices(
        &items,
        data.by_code,
        data.foods,
        data.meta,
        rec_group,
        &indices,
        snapshot.kcal,
        days,
        snapshot.use_12_30_58,
        snapshot.target_energy_kcal,
    );

    let energy_summary = analysis
        .rows
        .first()
        .map(|r| {
            format!(
                "{}: {:.1} {}",
                r.name,
                round1(r.amount),
                r.unit
            )
        })
        .unwrap_or_else(|| format!("{} bahan", items.len()));
    tool_logs.push(AiToolLog {
        tool: "get_nutrition_analysis".to_string(),
        label: "Membaca analisis gizi (TA & A%)".to_string(),
        detail: format!("{} ({} bahan, {} hari)", energy_summary, items.len(), days),
    });

    let nutrient_rows: Vec<Value> = analysis
        .rows
        .iter()
        .map(|r| {
            json!({
                "index": r.index,
                "name": r.name,
                "unit": r.unit,
                "amount": if r.unavailable { Value::Null } else { json!(round1(r.amount)) },
                "recommended": r.recommended.map(round1),
                "pctOfRec": r.pct_of_rec.map(|p| p.round()),
                "unavailable": r.unavailable
            })
        })
        .collect();

    json!({
        "status": "ok",
        "days": days,
        "foodCount": items.len(),
        "standard": snapshot.rec_file,
        "recGroupLabel": rec_group.map(|g| g.label.as_str()).unwrap_or(""),
        "energyUnit": if snapshot.kcal { "kcal" } else { "kJ" },
        "targetEnergyKcal": snapshot.target_energy_kcal.map(round1),
        "macroPct": {
            "protein": analysis.macro_pct.protein.round(),
            "fat": analysis.macro_pct.fat.round(),
            "carb": analysis.macro_pct.carb.round(),
            "alcohol": analysis.macro_pct.alcohol.round(),
        },
        "nutrients": nutrient_rows
    })
    .to_string()
}

fn handle_propose_insert_foods(
    args: &Value,
    data: &AiAppDataRef<'_>,
    pending_actions: &mut Vec<AiPendingAction>,
) -> String {
    if data.foods.is_empty() {
        return json!({
            "status": "validation_error",
            "error": "Database makanan (bls.dat) belum dimuat."
        })
        .to_string();
    }
    let Some(raw_items) = args.get("items").and_then(|v| v.as_array()) else {
        return json!({
            "status": "validation_error",
            "error": "Parameter 'items' harus berupa array tidak kosong."
        })
        .to_string();
    };
    if raw_items.is_empty() || raw_items.len() > MAX_PROPOSED_ITEMS {
        return json!({
            "status": "validation_error",
            "error": format!("Jumlah item harus di antara 1 sampai {MAX_PROPOSED_ITEMS}.")
        })
        .to_string();
    }

    let mut validated = Vec::with_capacity(raw_items.len());
    for (idx, item) in raw_items.iter().enumerate() {
        let name_or_code = item
            .get("food_name")
            .or_else(|| item.get("foodName"))
            .or_else(|| item.get("code"))
            .and_then(|v| v.as_str())
            .unwrap_or("");
        let rec = match resolve_food_record(data, name_or_code) {
            Ok(f) => f,
            Err(e) => {
                return json!({
                    "status": "validation_error",
                    "error": format!("Item #{}: {e}", idx + 1)
                })
                .to_string();
            }
        };
        let amount_g = item
            .get("amount_g")
            .or_else(|| item.get("amountG"))
            .and_then(parse_lenient_f64)
            .unwrap_or(-1.0);
        if !amount_g.is_finite() || amount_g <= 0.0 || amount_g > 100_000.0 {
            return json!({
                "status": "validation_error",
                "error": format!("Item #{} ({}): 'amount_g' harus angka > 0.", idx + 1, rec.name)
            })
            .to_string();
        }
        let meal_heading = item
            .get("meal_heading")
            .or_else(|| item.get("mealHeading"))
            .and_then(|v| v.as_str())
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(String::from);

        validated.push(AiProposedFoodItem {
            code: rec.code.clone(),
            food_name: rec.name.clone(),
            amount_g: amount_g as f32,
            meal_heading,
        });
    }

    let summary_items = validated.clone();
    pending_actions.push(AiPendingAction::InsertFoods { items: validated });
    json!({
        "status": "staged_for_user_confirmation",
        "count": summary_items.len(),
        "items": summary_items
    })
    .to_string()
}

fn handle_propose_update_amount(
    args: &Value,
    snapshot: &AiWorksheetSnapshot,
    pending_actions: &mut Vec<AiPendingAction>,
) -> String {
    let Some(row_index) = args
        .get("row_index")
        .or_else(|| args.get("rowIndex"))
        .and_then(parse_lenient_usize)
    else {
        return json!({
            "status": "validation_error",
            "error": "Parameter 'row_index' harus berupa integer 0-based yang valid."
        })
        .to_string();
    };
    let new_amount = args
        .get("new_amount_g")
        .or_else(|| args.get("newAmountG"))
        .and_then(parse_lenient_f64)
        .unwrap_or(-1.0);
    if !new_amount.is_finite() || new_amount <= 0.0 || new_amount > 100_000.0 {
        return json!({
            "status": "validation_error",
            "error": "Parameter 'new_amount_g' harus angka > 0."
        })
        .to_string();
    }
    let Some(row) = snapshot.rows.iter().find(|r| r.row_index == row_index) else {
        return json!({
            "status": "validation_error",
            "error": format!("Baris index {row_index} tidak ditemukan pada worksheet aktif.")
        })
        .to_string();
    };
    if row.kind != "food" || row.code.trim().is_empty() {
        return json!({
            "status": "validation_error",
            "error": format!("Baris index {row_index} bukan baris bahan makanan.")
        })
        .to_string();
    }

    let action = AiPendingAction::UpdateAmount {
        row_index,
        food_name: row.name.clone(),
        old_amount_g: row.grams,
        new_amount_g: new_amount as f32,
    };
    pending_actions.push(action.clone());
    json!({
        "status": "staged_for_user_confirmation",
        "action": action
    })
    .to_string()
}

fn handle_propose_delete_rows(
    args: &Value,
    snapshot: &AiWorksheetSnapshot,
    pending_actions: &mut Vec<AiPendingAction>,
) -> String {
    let Some(raw_indices) = args
        .get("row_indices")
        .or_else(|| args.get("rowIndices"))
        .and_then(|v| v.as_array())
    else {
        return json!({
            "status": "validation_error",
            "error": "Parameter 'row_indices' harus berupa array indeks baris."
        })
        .to_string();
    };
    let mut uniq = BTreeSet::new();
    for item in raw_indices {
        let Some(idx) = parse_lenient_usize(item) else {
            return json!({
                "status": "validation_error",
                "error": "Semua elemen 'row_indices' harus integer non-negatif."
            })
            .to_string();
        };
        uniq.insert(idx);
    }
    if uniq.is_empty() {
        return json!({
            "status": "validation_error",
            "error": "Minimal 1 indeks baris harus diberikan pada 'row_indices'."
        })
        .to_string();
    }

    let mut row_indices = Vec::with_capacity(uniq.len());
    let mut row_labels = Vec::with_capacity(uniq.len());
    for idx in uniq {
        let Some(row) = snapshot.rows.iter().find(|r| r.row_index == idx) else {
            return json!({
                "status": "validation_error",
                "error": format!("Baris index {idx} tidak ditemukan atau kosong.")
            })
            .to_string();
        };
        if row.kind == "empty" && row.name.trim().is_empty() {
            return json!({
                "status": "validation_error",
                "error": format!("Baris index {idx} adalah baris kosong.")
            })
            .to_string();
        }
        let lbl = if row.name.trim().is_empty() {
            format!("Baris #{}", idx + 1)
        } else if row.kind == "food" {
            format!("{} ({} g)", row.name.trim(), round1(row.grams))
        } else {
            row.name.trim().to_string()
        };
        row_indices.push(idx);
        row_labels.push(lbl);
    }

    let action = AiPendingAction::DeleteRows {
        row_indices,
        row_labels,
    };
    pending_actions.push(action.clone());
    json!({
        "status": "staged_for_user_confirmation",
        "action": action
    })
    .to_string()
}

fn handle_propose_trigger_autosum(
    args: &Value,
    pending_actions: &mut Vec<AiPendingAction>,
) -> String {
    let raw_scope = args
        .get("scope")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .unwrap_or("")
        .to_ascii_lowercase();
    let scope = match raw_scope.as_str() {
        "block" => "block",
        "all" => "all",
        _ => {
            return json!({
                "status": "validation_error",
                "error": "Parameter 'scope' harus bernilai 'block' atau 'all'."
            })
            .to_string();
        }
    };
    let action = AiPendingAction::TriggerAutosum {
        scope: scope.to_string(),
    };
    pending_actions.push(action.clone());
    json!({
        "status": "staged_for_user_confirmation",
        "action": action
    })
    .to_string()
}

fn handle_propose_switch_display_mode(
    args: &Value,
    pending_actions: &mut Vec<AiPendingAction>,
) -> String {
    let raw_mode = args
        .get("mode")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .unwrap_or("")
        .to_ascii_uppercase();
    let (mode, internal_mode) = match raw_mode.as_str() {
        "TA" => ("TA", "TA"),
        "A%" | "AN" => ("A%", "AN"),
        "FA" => ("FA", "FA"),
        "MA" => ("MA", "MA"),
        "NC" => ("NC", "NC"),
        _ => {
            return json!({
                "status": "validation_error",
                "error": "Parameter 'mode' harus salah satu dari TA, A%, FA, MA, NC."
            })
            .to_string();
        }
    };
    let action = AiPendingAction::SwitchDisplayMode {
        mode: mode.to_string(),
        internal_mode: internal_mode.to_string(),
    };
    pending_actions.push(action.clone());
    json!({
        "status": "staged_for_user_confirmation",
        "action": action
    })
    .to_string()
}

pub fn execute_tool(
    tool_name: &str,
    args: &Value,
    snapshot: &AiWorksheetSnapshot,
    data: &AiAppDataRef<'_>,
    tool_logs: &mut Vec<AiToolLog>,
    pending_actions: &mut Vec<AiPendingAction>,
) -> String {
    match tool_name.trim() {
        "search_food_db" => handle_search_food_db(args, data, tool_logs),
        "get_worksheet_state" => handle_get_worksheet_state(snapshot, data, tool_logs),
        "get_nutrition_analysis" => handle_get_nutrition_analysis(snapshot, data, tool_logs),
        "propose_insert_foods" => handle_propose_insert_foods(args, data, pending_actions),
        "propose_update_amount" => handle_propose_update_amount(args, snapshot, pending_actions),
        "propose_delete_rows" => handle_propose_delete_rows(args, snapshot, pending_actions),
        "propose_trigger_autosum" => handle_propose_trigger_autosum(args, pending_actions),
        "propose_switch_display_mode" => {
            handle_propose_switch_display_mode(args, pending_actions)
        }
        other => json!({
            "status": "error",
            "error": format!("Unknown tool: {other}")
        })
        .to_string(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::core::NUM_NUTRIENTS;

    fn sample_meta() -> Vec<NutrientMeta> {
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
        meta[0] = NutrientMeta {
            index: 0,
            name: "Energy".to_string(),
            short_name: "Energy".to_string(),
            unit: "kJ".to_string(),
            code: "ENER".to_string(),
            decimals: 1,
        };
        meta[2] = NutrientMeta {
            index: 2,
            name: "Protein".to_string(),
            short_name: "Protein".to_string(),
            unit: "g".to_string(),
            code: "PROT".to_string(),
            decimals: 1,
        };
        meta[3] = NutrientMeta {
            index: 3,
            name: "Fat".to_string(),
            short_name: "Fat".to_string(),
            unit: "g".to_string(),
            code: "FAT".to_string(),
            decimals: 1,
        };
        meta[4] = NutrientMeta {
            index: 4,
            name: "Carbohydrates".to_string(),
            short_name: "Carbohydr.".to_string(),
            unit: "g".to_string(),
            code: "CHO".to_string(),
            decimals: 1,
        };
        meta
    }

    fn sample_foods() -> Vec<FoodRecord> {
        let mut n_apple = vec![0.0_f32; NUM_NUTRIENTS];
        n_apple[0] = 52.0 * KCAL_FACTOR;
        n_apple[2] = 0.3;
        n_apple[3] = 0.2;
        n_apple[4] = 13.8;

        let mut n_rice = vec![0.0_f32; NUM_NUTRIENTS];
        n_rice[0] = 130.0 * KCAL_FACTOR;
        n_rice[2] = 2.7;
        n_rice[3] = 0.3;
        n_rice[4] = 28.0;

        vec![
            FoodRecord {
                code: "F101".to_string(),
                name: "Apple, fresh".to_string(),
                synonyms: "apel merah".to_string(),
                nutrients: n_apple,
                default_portion_g: 150.0,
                portions: Vec::new(),
                kitchen_waste: 0.0,
                has_picture: false,
            },
            FoodRecord {
                code: "R202".to_string(),
                name: "Nasi putih kukus".to_string(),
                synonyms: "white rice steamed".to_string(),
                nutrients: n_rice,
                default_portion_g: 100.0,
                portions: Vec::new(),
                kitchen_waste: 0.0,
                has_picture: false,
            },
        ]
    }

    fn sample_rec_files() -> HashMap<String, Vec<RecGroup>> {
        let mut n = vec![-1.0_f32; NUM_NUTRIENTS];
        n[0] = 2000.0 * KCAL_FACTOR;
        n[2] = 60.0;
        let mut map = HashMap::new();
        map.insert(
            "dge2000.rcd".to_string(),
            vec![RecGroup {
                label: "Adult 2000 kcal".to_string(),
                nutrients: n,
            }],
        );
        map
    }

    fn sample_snapshot() -> AiWorksheetSnapshot {
        AiWorksheetSnapshot {
            loaded: true,
            current_file_path: Some("menu.epl".to_string()),
            days: 1,
            rec_file: "dge2000.rcd".to_string(),
            rec_group_index: 0,
            kcal: true,
            use_12_30_58: false,
            target_energy_kcal: None,
            display_mode: "TA".to_string(),
            display_indices: vec![0, 2, 3, 4],
            active_row: 1,
            rows: vec![
                AiWorksheetRowSnap {
                    row_index: 0,
                    kind: "heading".to_string(),
                    code: String::new(),
                    name: "BREAKFAST".to_string(),
                    grams: 0.0,
                    grams_text: None,
                    portion: String::new(),
                    meal: "BREAKFAST".to_string(),
                    sum_scope: None,
                },
                AiWorksheetRowSnap {
                    row_index: 1,
                    kind: "food".to_string(),
                    code: "R202".to_string(),
                    name: "Nasi putih kukus".to_string(),
                    grams: 200.0,
                    grams_text: Some("200".to_string()),
                    portion: String::new(),
                    meal: "BREAKFAST".to_string(),
                    sum_scope: None,
                },
            ],
        }
    }

    #[test]
    fn schema_contains_all_eight_tools() {
        let defs = openrouter_tool_definitions();
        assert_eq!(defs.len(), 8);
        let names: Vec<&str> = defs
            .iter()
            .filter_map(|d| d["function"]["name"].as_str())
            .collect();
        assert_eq!(
            names,
            vec![
                "search_food_db",
                "get_worksheet_state",
                "get_nutrition_analysis",
                "propose_insert_foods",
                "propose_update_amount",
                "propose_delete_rows",
                "propose_trigger_autosum",
                "propose_switch_display_mode",
            ]
        );
    }

    #[test]
    fn read_only_tools_search_worksheet_and_deterministic_analysis() {
        let foods = sample_foods();
        let meta = sample_meta();
        let rec_files = sample_rec_files();
        let by_code: HashMap<String, usize> = foods
            .iter()
            .enumerate()
            .map(|(i, f)| (f.code.clone(), i))
            .collect();
        let headings = vec!["BREAKFAST".to_string(), "LUNCH".to_string()];
        let data = AiAppDataRef {
            foods: &foods,
            by_code: &by_code,
            meta: &meta,
            rec_files: &rec_files,
            headings: &headings,
        };
        let snap = sample_snapshot();
        let mut logs = Vec::new();
        let mut pending = Vec::new();

        // Exact + multi-token fallback search
        let s1: Value = serde_json::from_str(&execute_tool(
            "search_food_db",
            &json!({ "query": "merah apel" }),
            &snap,
            &data,
            &mut logs,
            &mut pending,
        ))
        .unwrap();
        assert_eq!(s1["count"], 1);
        assert_eq!(s1["foods"][0]["code"], "F101");

        // Worksheet state
        let ws: Value = serde_json::from_str(&execute_tool(
            "get_worksheet_state",
            &json!({}),
            &snap,
            &data,
            &mut logs,
            &mut pending,
        ))
        .unwrap();
        assert_eq!(ws["foodCount"], 1);
        assert_eq!(ws["rows"][1]["name"], "Nasi putih kukus");

        // Deterministic nutrition analysis: 200g Nasi = 260 kcal
        let an: Value = serde_json::from_str(&execute_tool(
            "get_nutrition_analysis",
            &json!({}),
            &snap,
            &data,
            &mut logs,
            &mut pending,
        ))
        .unwrap();
        assert_eq!(an["status"], "ok");
        assert!((an["nutrients"][0]["amount"].as_f64().unwrap() - 260.0).abs() < 0.2);
        assert_eq!(an["nutrients"][0]["pctOfRec"], 13.0);
        assert_eq!(logs.len(), 3);
        assert!(pending.is_empty());
    }

    #[test]
    fn mutation_tools_validate_and_stage_actions_cleanly() {
        let foods = sample_foods();
        let meta = sample_meta();
        let rec_files = sample_rec_files();
        let by_code: HashMap<String, usize> = foods
            .iter()
            .enumerate()
            .map(|(i, f)| (f.code.clone(), i))
            .collect();
        let headings = vec!["BREAKFAST".to_string(), "LUNCH".to_string()];
        let data = AiAppDataRef {
            foods: &foods,
            by_code: &by_code,
            meta: &meta,
            rec_files: &rec_files,
            headings: &headings,
        };
        let snap = sample_snapshot();
        let mut logs = Vec::new();
        let mut pending = Vec::new();

        // Unknown food is rejected without staging
        let bad_food: Value = serde_json::from_str(&execute_tool(
            "propose_insert_foods",
            &json!({ "items": [{ "food_name": "Unicorn Fruit", "amount_g": 100 }] }),
            &snap,
            &data,
            &mut logs,
            &mut pending,
        ))
        .unwrap();
        assert_eq!(bad_food["status"], "validation_error");
        assert!(pending.is_empty());

        // Zero grams is rejected
        let bad_amt: Value = serde_json::from_str(&execute_tool(
            "propose_insert_foods",
            &json!({ "items": [{ "food_name": "Apple, fresh", "amount_g": 0 }] }),
            &snap,
            &data,
            &mut logs,
            &mut pending,
        ))
        .unwrap();
        assert_eq!(bad_amt["status"], "validation_error");
        assert!(pending.is_empty());

        // Valid insert, update, delete, autosum, display mode
        let ok_ins: Value = serde_json::from_str(&execute_tool(
            "propose_insert_foods",
            &json!({ "items": [{ "food_name": "Apple, fresh", "amount_g": 150, "meal_heading": "LUNCH" }] }),
            &snap,
            &data,
            &mut logs,
            &mut pending,
        ))
        .unwrap();
        assert_eq!(ok_ins["status"], "staged_for_user_confirmation");

        let ok_upd: Value = serde_json::from_str(&execute_tool(
            "propose_update_amount",
            &json!({ "row_index": 1, "new_amount_g": 125 }),
            &snap,
            &data,
            &mut logs,
            &mut pending,
        ))
        .unwrap();
        assert_eq!(ok_upd["status"], "staged_for_user_confirmation");

        let ok_del: Value = serde_json::from_str(&execute_tool(
            "propose_delete_rows",
            &json!({ "row_indices": [1, 1] }),
            &snap,
            &data,
            &mut logs,
            &mut pending,
        ))
        .unwrap();
        assert_eq!(ok_del["status"], "staged_for_user_confirmation");

        let ok_sum: Value = serde_json::from_str(&execute_tool(
            "propose_trigger_autosum",
            &json!({ "scope": "all" }),
            &snap,
            &data,
            &mut logs,
            &mut pending,
        ))
        .unwrap();
        assert_eq!(ok_sum["status"], "staged_for_user_confirmation");

        let ok_mode: Value = serde_json::from_str(&execute_tool(
            "propose_switch_display_mode",
            &json!({ "mode": "A%" }),
            &snap,
            &data,
            &mut logs,
            &mut pending,
        ))
        .unwrap();
        assert_eq!(ok_mode["status"], "staged_for_user_confirmation");
        assert_eq!(pending.len(), 5);
        assert_eq!(
            pending[4],
            AiPendingAction::SwitchDisplayMode {
                mode: "A%".to_string(),
                internal_mode: "AN".to_string(),
            }
        );
    }
}
