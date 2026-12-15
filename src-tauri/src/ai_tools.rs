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
    pub dirty: bool,
    #[serde(default)]
    pub can_undo: bool,
    #[serde(default)]
    pub can_redo: bool,
    #[serde(default)]
    pub available_recommendations: Vec<String>,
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
            dirty: false,
            can_undo: false,
            can_redo: false,
            available_recommendations: Vec::new(),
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
        #[serde(rename = "mealHeading", default, skip_serializing_if = "Option::is_none")]
        meal_heading: Option<String>,
    },
    SwitchDisplayMode {
        mode: String,
        #[serde(rename = "internalMode")]
        internal_mode: String,
    },
    SetRecommendation {
        #[serde(rename = "recGroupIndex")]
        rec_group_index: usize,
        #[serde(rename = "recommendationName")]
        recommendation_name: String,
        #[serde(rename = "oldRecommendationName")]
        old_recommendation_name: String,
    },
    SetDays {
        #[serde(rename = "oldDays")]
        old_days: u32,
        #[serde(rename = "newDays")]
        new_days: u32,
    },
    EditAction {
        action: String,
        #[serde(rename = "recordInfoText", default, skip_serializing_if = "Option::is_none")]
        record_info_text: Option<String>,
    },
    ViewAction {
        action: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        theme: Option<String>,
        #[serde(rename = "zoomPercent", default, skip_serializing_if = "Option::is_none")]
        zoom_percent: Option<u32>,
    },
    FileAction {
        action: String,
    },
    OpenCalculationFeature {
        feature: String,
    },
    ApplyEnergyRequirement {
        #[serde(rename = "oldKcal")]
        old_kcal: Option<f32>,
        #[serde(rename = "newKcal")]
        new_kcal: f32,
    },
    OpenFoodFeature {
        feature: String,
    },
    OpenExtrasFeature {
        feature: String,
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
                "description": "Mengusulkan penambahan baris Auto SUM: setiap sesi/blok waktu makan sekaligus ('each_block'), satu sesi spesifik/terakhir ('block' dengan meal_heading opsional), atau total keseluruhan ('all'). Mencegah duplikasi baris SUM. Menunggu konfirmasi pengguna.",
                "parameters": {
                    "type": "object",
                    "properties": {
                        "scope": {
                            "type": "string",
                            "enum": ["each_block", "block", "all"],
                            "description": "'each_block' untuk Σ SUM di setiap sesi makan (Breakfast, Break, Lunch, Dinner, dll.), 'block' untuk Σ SUM satu sesi makan (sesuai meal_heading atau blok terakhir), 'all' untuk Σ TOTAL seluruh makanan di bawah."
                        },
                        "meal_heading": {
                            "type": "string",
                            "description": "Opsional (untuk scope='block'): nama sesi/heading spesifik, mis. 'BREAKFAST', '1. BREAK', 'LUNCH', 'DINNER'."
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
        json!({
            "type": "function",
            "function": {
                "name": "get_toolbar_context",
                "description": "Membaca status toolbar & parameter utama NutriSurvey saat ini: kelompok rekomendasi aktif, daftar seluruh kelompok rekomendasi pada dropdown, nilai Days saat ini, mode Display options aktif, status dirty (belum disimpan), serta ketersediaan Undo/Redo.",
                "parameters": {
                    "type": "object",
                    "properties": {}
                }
            }
        }),
        json!({
            "type": "function",
            "function": {
                "name": "propose_set_recommendation",
                "description": "Mengusulkan penggantian kelompok rekomendasi aktif (dropdown Rec Group) berdasarkan daftar tersedia dari get_toolbar_context. Menunggu konfirmasi pengguna.",
                "parameters": {
                    "type": "object",
                    "properties": {
                        "recommendation_name": {
                            "type": "string",
                            "description": "Nama kelompok rekomendasi persis dari daftar get_toolbar_context."
                        }
                    },
                    "required": ["recommendation_name"]
                }
            }
        }),
        json!({
            "type": "function",
            "function": {
                "name": "propose_set_days",
                "description": "Mengusulkan perubahan nilai parameter Days (jumlah hari catatan makan, bilangan bulat positif >= 1) pada toolbar. Menunggu konfirmasi pengguna.",
                "parameters": {
                    "type": "object",
                    "properties": {
                        "days": {
                            "type": "integer",
                            "minimum": 1,
                            "maximum": 32767,
                            "description": "Jumlah hari baru (bilangan bulat positif 1..32767)."
                        }
                    },
                    "required": ["days"]
                }
            }
        }),
        json!({
            "type": "function",
            "function": {
                "name": "propose_edit_action",
                "description": "Mengusulkan aksi menu Edit pada worksheet: undo, redo, sisipkan/hapus baris kosong, cut/copy/paste/hapus isi pilihan aktif, buka editor Headings, atau buka/isi catatan Record Info. Menunggu konfirmasi pengguna.",
                "parameters": {
                    "type": "object",
                    "properties": {
                        "action": {
                            "type": "string",
                            "enum": [
                                "undo",
                                "redo",
                                "insert_empty_line",
                                "delete_empty_lines",
                                "cut",
                                "copy",
                                "paste",
                                "delete_contents",
                                "open_headings",
                                "open_record_info"
                            ],
                            "description": "Aksi Edit yang akan dijalankan."
                        },
                        "record_info_text": {
                            "type": "string",
                            "description": "Opsional (untuk action='open_record_info'): teks catatan tambahan yang langsung diisikan ke food record."
                        }
                    },
                    "required": ["action"]
                }
            }
        }),
        json!({
            "type": "function",
            "function": {
                "name": "propose_file_action",
                "description": "Mengusulkan aksi menu File aman melalui dialog bawaan aplikasi: 'new', 'open', 'save', atau 'save_as'. Menunggu konfirmasi pengguna.",
                "parameters": {
                    "type": "object",
                    "properties": {
                        "action": {
                            "type": "string",
                            "enum": ["new", "open", "save", "save_as"],
                            "description": "Aksi File yang akan dijalankan."
                        }
                    },
                    "required": ["action"]
                }
            }
        }),
        json!({
            "type": "function",
            "function": {
                "name": "propose_open_calculation_feature",
                "description": "Mengusulkan pembukaan seluruh fitur menu Calculations, Report, & Chart: kalkulator energi/BMI, pratinjau cetak, laporan RTF, analisis multi-file, diagram, optimasi defisit, distribusi kelompok pangan, pengurutan zat gizi, penyesuaian energi (Adjusting energy), daftar belanja (Shopping list), FFQ, dan Diet History. Menunggu konfirmasi pengguna.",
                "parameters": {
                    "type": "object",
                    "properties": {
                        "feature": {
                            "type": "string",
                            "enum": [
                                "energy_requirement",
                                "bmi",
                                "food_optimization",
                                "print_preview",
                                "report_rtf",
                                "chart",
                                "copy_report_clipboard",
                                "multi_analysis",
                                "food_groups",
                                "sort_record",
                                "adjust_energy",
                                "shopping_list",
                                "ffq_structure",
                                "ffq_print",
                                "ffq_enter",
                                "diet_history"
                            ],
                            "description": "Fitur Calculations/Report/Chart yang akan dibuka atau dijalankan."
                        }
                    },
                    "required": ["feature"]
                }
            }
        }),
        json!({
            "type": "function",
            "function": {
                "name": "propose_apply_energy_requirement",
                "description": "Mengusulkan penerapan target kebutuhan energi harian baru (dalam kcal) ke target energi aktif NutriSurvey-M1. Menunggu konfirmasi pengguna.",
                "parameters": {
                    "type": "object",
                    "properties": {
                        "kcal": {
                            "type": "number",
                            "minimum": 300,
                            "maximum": 15000,
                            "description": "Target kebutuhan energi harian dalam kcal (300..15000)."
                        }
                    },
                    "required": ["kcal"]
                }
            }
        }),
        json!({
            "type": "function",
            "function": {
                "name": "get_food_details",
                "description": "Membaca profil zat gizi lengkap per 100g (energi, makro, vitamin, mineral, dan ukuran porsi) dari satu bahan pangan spesifik pada database bls.dat yang sedang dimuat.",
                "parameters": {
                    "type": "object",
                    "properties": {
                        "food_name": {
                            "type": "string",
                            "description": "Nama persis atau kode bahan makanan (mis. dari hasil search_food_db)."
                        }
                    },
                    "required": ["food_name"]
                }
            }
        }),
        json!({
            "type": "function",
            "function": {
                "name": "propose_open_food_feature",
                "description": "Mengusulkan pembukaan seluruh fitur menu Food: food selection, pencarian bahan tinggi zat gizi, include database lain, edit database makanan, resep, simpan record sebagai resep, ukuran porsi, export/import file TXT. Menunggu konfirmasi pengguna.",
                "parameters": {
                    "type": "object",
                    "properties": {
                        "feature": {
                            "type": "string",
                            "enum": [
                                "food_selection",
                                "search_foods_for_nutrients",
                                "include_new_food",
                                "modify_food_database",
                                "recipes",
                                "save_record_as_recipe",
                                "portion",
                                "export_foods_file",
                                "import_foods_file"
                            ],
                            "description": "Fitur menu Food yang akan dibuka atau dijalankan."
                        }
                    },
                    "required": ["feature"]
                }
            }
        }),
        json!({
            "type": "function",
            "function": {
                "name": "propose_open_extras_feature",
                "description": "Mengusulkan pembukaan fitur menu Extras, History/Folder, & Help: Options, Choose nutrients (F3), Edit Recommendations, Deskripsi zat gizi/headings/kelompok energi, Import versi lama, Antropometri anak, Unsaved File History, Select data folder, Help Contents, atau Info aplikasi. Menunggu konfirmasi pengguna.",
                "parameters": {
                    "type": "object",
                    "properties": {
                        "feature": {
                            "type": "string",
                            "enum": [
                                "options",
                                "choose_nutrients",
                                "recommendations",
                                "descriptions",
                                "import_previous",
                                "anthro",
                                "unsaved_history",
                                "select_data_folder",
                                "help_contents",
                                "help_info"
                            ],
                            "description": "Fitur menu Extras / History / Folder / Help yang akan dibuka."
                        }
                    },
                    "required": ["feature"]
                }
            }
        }),
        json!({
            "type": "function",
            "function": {
                "name": "propose_view_action",
                "description": "Mengusulkan pengaturan tampilan aplikasi pada menu View: ganti tema ('dark', 'light', 'system') atau atur tingkat zoom UI ('zoom_in', 'zoom_out', 'zoom_reset', 'set_zoom' 70..150%). Menunggu konfirmasi pengguna.",
                "parameters": {
                    "type": "object",
                    "properties": {
                        "action": {
                            "type": "string",
                            "enum": ["set_theme", "zoom_in", "zoom_out", "zoom_reset", "set_zoom"],
                            "description": "Aksi tampilan menu View."
                        },
                        "theme": {
                            "type": "string",
                            "enum": ["dark", "light", "system"],
                            "description": "Wajib diisi jika action='set_theme'."
                        },
                        "zoom_percent": {
                            "type": "integer",
                            "minimum": 70,
                            "maximum": 150,
                            "description": "Wajib diisi jika action='set_zoom' (rentang 70..150)."
                        }
                    },
                    "required": ["action"]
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
        "each_block" | "all_blocks" | "each_meal" | "per_session" => "each_block",
        "block" => "block",
        "all" => "all",
        _ => {
            return json!({
                "status": "validation_error",
                "error": "Parameter 'scope' harus bernilai 'each_block', 'block', atau 'all'."
            })
            .to_string();
        }
    };
    let meal_heading = if scope == "block" {
        args.get("meal_heading")
            .or_else(|| args.get("mealHeading"))
            .and_then(|v| v.as_str())
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(String::from)
    } else {
        None
    };
    let action = AiPendingAction::TriggerAutosum {
        scope: scope.to_string(),
        meal_heading,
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

fn resolve_recommendation_labels(snapshot: &AiWorksheetSnapshot, data: &AiAppDataRef<'_>) -> Vec<String> {
    if let Some(groups) = data.rec_files.get(&snapshot.rec_file) {
        if !groups.is_empty() {
            return groups.iter().map(|g| g.label.clone()).collect();
        }
    }
    snapshot.available_recommendations.clone()
}

fn friendly_display_mode(internal: &str) -> String {
    match internal.trim().to_ascii_uppercase().as_str() {
        "AN" | "A%" => "A%".to_string(),
        "FA" => "FA".to_string(),
        "MA" => "MA".to_string(),
        "NC" => "NC".to_string(),
        _ => "TA".to_string(),
    }
}

fn handle_get_toolbar_context(
    snapshot: &AiWorksheetSnapshot,
    data: &AiAppDataRef<'_>,
    tool_logs: &mut Vec<AiToolLog>,
) -> String {
    let labels = resolve_recommendation_labels(snapshot, data);
    let active_idx = if labels.is_empty() {
        0
    } else {
        snapshot.rec_group_index.min(labels.len() - 1)
    };
    let active_rec = labels.get(active_idx).cloned().unwrap_or_default();
    let days = snapshot.days.max(1);
    let disp_mode = friendly_display_mode(&snapshot.display_mode);

    tool_logs.push(AiToolLog {
        tool: "get_toolbar_context".to_string(),
        label: "Membaca status toolbar & parameter utama".to_string(),
        detail: format!(
            "Rekomendasi: {} | Days: {} | Mode: {} | Dirty: {}",
            if active_rec.is_empty() { "-" } else { &active_rec },
            days,
            disp_mode,
            if snapshot.dirty { "ya" } else { "tidak" }
        ),
    });

    json!({
        "status": "ok",
        "loaded": snapshot.loaded,
        "currentFilePath": snapshot.current_file_path,
        "recFile": snapshot.rec_file,
        "activeRecommendationIndex": active_idx,
        "activeRecommendation": active_rec,
        "availableRecommendations": labels,
        "days": days,
        "displayMode": disp_mode,
        "internalDisplayMode": snapshot.display_mode,
        "dirty": snapshot.dirty,
        "canUndo": snapshot.can_undo,
        "canRedo": snapshot.can_redo
    })
    .to_string()
}

fn handle_propose_set_recommendation(
    args: &Value,
    snapshot: &AiWorksheetSnapshot,
    data: &AiAppDataRef<'_>,
    pending_actions: &mut Vec<AiPendingAction>,
) -> String {
    let query = args
        .get("recommendation_name")
        .or_else(|| args.get("recommendationName"))
        .and_then(|v| v.as_str())
        .map(str::trim)
        .unwrap_or("");
    if query.is_empty() {
        return json!({
            "status": "validation_error",
            "error": "Parameter 'recommendation_name' wajib diisi."
        })
        .to_string();
    }
    let labels = resolve_recommendation_labels(snapshot, data);
    if labels.is_empty() {
        return json!({
            "status": "validation_error",
            "error": "Daftar kelompok rekomendasi tidak tersedia (pastikan dataset sudah dimuat)."
        })
        .to_string();
    }

    let matched_idx = if let Some(idx) = labels
        .iter()
        .position(|lbl| lbl.trim().eq_ignore_ascii_case(query))
    {
        idx
    } else {
        let q_low = query.to_lowercase();
        let partial: Vec<usize> = labels
            .iter()
            .enumerate()
            .filter(|(_, lbl)| lbl.to_lowercase().contains(&q_low))
            .map(|(i, _)| i)
            .collect();
        if partial.len() == 1 {
            partial[0]
        } else {
            return json!({
                "status": "validation_error",
                "error": format!("Kelompok rekomendasi \"{query}\" tidak cocok/ambigu. Pilih persis dari daftar berikut."),
                "availableRecommendations": labels
            })
            .to_string();
        }
    };

    let old_idx = snapshot.rec_group_index.min(labels.len() - 1);
    let action = AiPendingAction::SetRecommendation {
        rec_group_index: matched_idx,
        recommendation_name: labels[matched_idx].clone(),
        old_recommendation_name: labels.get(old_idx).cloned().unwrap_or_default(),
    };
    pending_actions.push(action.clone());
    json!({
        "status": "staged_for_user_confirmation",
        "action": action
    })
    .to_string()
}

fn handle_propose_set_days(
    args: &Value,
    snapshot: &AiWorksheetSnapshot,
    pending_actions: &mut Vec<AiPendingAction>,
) -> String {
    let Some(days_val) = args.get("days").and_then(parse_lenient_usize) else {
        return json!({
            "status": "validation_error",
            "error": "Parameter 'days' harus berupa bilangan bulat positif (1..32767)."
        })
        .to_string();
    };
    if days_val == 0 || days_val > 32767 {
        return json!({
            "status": "validation_error",
            "error": "Parameter 'days' harus berada di rentang 1 sampai 32767."
        })
        .to_string();
    }
    let action = AiPendingAction::SetDays {
        old_days: snapshot.days.max(1),
        new_days: days_val as u32,
    };
    pending_actions.push(action.clone());
    json!({
        "status": "staged_for_user_confirmation",
        "action": action
    })
    .to_string()
}

fn handle_propose_edit_action(
    args: &Value,
    snapshot: &AiWorksheetSnapshot,
    pending_actions: &mut Vec<AiPendingAction>,
) -> String {
    let raw = args
        .get("action")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .unwrap_or("")
        .to_ascii_lowercase();
    let action_norm = match raw.as_str() {
        "undo" => {
            if !snapshot.can_undo {
                return json!({
                    "status": "validation_error",
                    "error": "Tidak ada langkah perubahan yang dapat di-Undo saat ini."
                })
                .to_string();
            }
            "undo"
        }
        "redo" => {
            if !snapshot.can_redo {
                return json!({
                    "status": "validation_error",
                    "error": "Tidak ada langkah perubahan yang dapat di-Redo saat ini."
                })
                .to_string();
            }
            "redo"
        }
        "insert_empty_line" => "insert_empty_line",
        "delete_empty_lines" => "delete_empty_lines",
        "cut" => "cut",
        "copy" => "copy",
        "paste" => "paste",
        "delete_contents" => "delete_contents",
        "open_headings" => "open_headings",
        "open_record_info" => "open_record_info",
        _ => {
            return json!({
                "status": "validation_error",
                "error": "Parameter 'action' tidak valid. Pilih: undo, redo, insert_empty_line, delete_empty_lines, cut, copy, paste, delete_contents, open_headings, atau open_record_info."
            })
            .to_string();
        }
    };
    let record_info_text = if action_norm == "open_record_info" {
        args.get("record_info_text")
            .or_else(|| args.get("recordInfoText"))
            .and_then(|v| v.as_str())
            .map(|s| s.replace(['\r', '\n'], " ").trim().to_string())
    } else {
        None
    };
    let action = AiPendingAction::EditAction {
        action: action_norm.to_string(),
        record_info_text,
    };
    pending_actions.push(action.clone());
    json!({
        "status": "staged_for_user_confirmation",
        "action": action
    })
    .to_string()
}

fn handle_propose_file_action(
    args: &Value,
    pending_actions: &mut Vec<AiPendingAction>,
) -> String {
    let raw = args
        .get("action")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .unwrap_or("")
        .to_ascii_lowercase();
    let action_norm = match raw.as_str() {
        "new" | "open" | "save" | "save_as" => raw,
        _ => {
            return json!({
                "status": "validation_error",
                "error": "Parameter 'action' harus salah satu dari 'new', 'open', 'save', atau 'save_as'."
            })
            .to_string();
        }
    };
    let action = AiPendingAction::FileAction {
        action: action_norm,
    };
    pending_actions.push(action.clone());
    json!({
        "status": "staged_for_user_confirmation",
        "action": action
    })
    .to_string()
}

fn handle_propose_open_calculation_feature(
    args: &Value,
    pending_actions: &mut Vec<AiPendingAction>,
) -> String {
    let raw = args
        .get("feature")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .unwrap_or("")
        .to_ascii_lowercase();
    let feature = match raw.as_str() {
        "energy_requirement"
        | "bmi"
        | "food_optimization"
        | "print_preview"
        | "report_rtf"
        | "chart"
        | "copy_report_clipboard"
        | "multi_analysis"
        | "food_groups"
        | "sort_record"
        | "adjust_energy"
        | "shopping_list"
        | "ffq_structure"
        | "ffq_print"
        | "ffq_enter"
        | "diet_history" => raw,
        _ => {
            return json!({
                "status": "validation_error",
                "error": "Parameter 'feature' tidak valid. Pilih: energy_requirement, bmi, food_optimization, print_preview, report_rtf, chart, copy_report_clipboard, multi_analysis, food_groups, sort_record, adjust_energy, shopping_list, ffq_structure, ffq_print, ffq_enter, atau diet_history."
            })
            .to_string();
        }
    };
    let action = AiPendingAction::OpenCalculationFeature { feature };
    pending_actions.push(action.clone());
    json!({
        "status": "staged_for_user_confirmation",
        "action": action
    })
    .to_string()
}

fn handle_propose_apply_energy_requirement(
    args: &Value,
    snapshot: &AiWorksheetSnapshot,
    pending_actions: &mut Vec<AiPendingAction>,
) -> String {
    let Some(kcal_val) = args.get("kcal").and_then(parse_lenient_f64) else {
        return json!({
            "status": "validation_error",
            "error": "Parameter 'kcal' wajib berupa angka valid (300..15000 kcal)."
        })
        .to_string();
    };
    if !kcal_val.is_finite() || !(300.0..=15_000.0).contains(&kcal_val) {
        return json!({
            "status": "validation_error",
            "error": "Parameter 'kcal' harus berada di rentang 300 sampai 15000 kcal."
        })
        .to_string();
    }
    let action = AiPendingAction::ApplyEnergyRequirement {
        old_kcal: snapshot.target_energy_kcal,
        new_kcal: kcal_val as f32,
    };
    pending_actions.push(action.clone());
    json!({
        "status": "staged_for_user_confirmation",
        "action": action
    })
    .to_string()
}

fn round_dec(v: f32, decimals: u8) -> f32 {
    if !v.is_finite() {
        return 0.0;
    }
    let d = i32::from(decimals.min(2));
    let scale = 10_f32.powi(d);
    (v * scale).round() / scale
}

fn handle_get_food_details(
    args: &Value,
    snapshot: &AiWorksheetSnapshot,
    data: &AiAppDataRef<'_>,
    tool_logs: &mut Vec<AiToolLog>,
) -> String {
    if data.foods.is_empty() || data.meta.is_empty() {
        return json!({
            "status": "error",
            "error": "Database makanan (bls.dat) belum dimuat di NutriSurvey-M1."
        })
        .to_string();
    }
    let query = args
        .get("food_name")
        .or_else(|| args.get("foodName"))
        .or_else(|| args.get("code"))
        .and_then(|v| v.as_str())
        .map(str::trim)
        .unwrap_or("");
    if query.is_empty() {
        return json!({
            "status": "validation_error",
            "error": "Parameter 'food_name' wajib diisi."
        })
        .to_string();
    }
    let rec = match resolve_food_record(data, query) {
        Ok(f) => f,
        Err(e) => {
            return json!({
                "status": "validation_error",
                "error": e
            })
            .to_string();
        }
    };

    let mut nutrients = Vec::new();
    for (idx, m) in data.meta.iter().enumerate() {
        if m.name.trim().is_empty() {
            continue;
        }
        let Some(&raw) = rec.nutrients.get(idx) else {
            continue;
        };
        if !raw.is_finite() || raw < 0.0 {
            continue;
        }
        let (val, unit) = if idx == 0 && snapshot.kcal {
            (raw / KCAL_FACTOR, "kcal")
        } else {
            (raw, m.unit.as_str())
        };
        nutrients.push(json!({
            "index": idx,
            "name": m.short_name,
            "fullName": m.name,
            "unit": unit,
            "per100g": round_dec(val, m.decimals),
        }));
    }

    let portions: Vec<Value> = rec
        .portions
        .iter()
        .map(|p| {
            json!({
                "label": p.label,
                "grams": round1(p.grams),
            })
        })
        .collect();

    tool_logs.push(AiToolLog {
        tool: "get_food_details".to_string(),
        label: format!("Membaca detail gizi \"{}\"", rec.name),
        detail: format!("{} [{}] ({} zat gizi per 100g)", rec.name, rec.code, nutrients.len()),
    });

    json!({
        "status": "ok",
        "code": rec.code,
        "name": rec.name,
        "synonyms": rec.synonyms,
        "defaultPortionG": round1(rec.default_portion_g),
        "kitchenWastePct": round1(rec.kitchen_waste),
        "portions": portions,
        "energyUnit": if snapshot.kcal { "kcal" } else { "kJ" },
        "nutrientCount": nutrients.len(),
        "nutrients": nutrients
    })
    .to_string()
}

fn handle_propose_open_food_feature(
    args: &Value,
    pending_actions: &mut Vec<AiPendingAction>,
) -> String {
    let raw = args
        .get("feature")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .unwrap_or("")
        .to_ascii_lowercase();
    let feature = match raw.as_str() {
        "food_selection"
        | "search_foods_for_nutrients"
        | "include_new_food"
        | "modify_food_database"
        | "recipes"
        | "save_record_as_recipe"
        | "portion"
        | "export_foods_file"
        | "import_foods_file" => raw,
        _ => {
            return json!({
                "status": "validation_error",
                "error": "Parameter 'feature' tidak valid. Pilih: food_selection, search_foods_for_nutrients, include_new_food, modify_food_database, recipes, save_record_as_recipe, portion, export_foods_file, atau import_foods_file."
            })
            .to_string();
        }
    };
    let action = AiPendingAction::OpenFoodFeature { feature };
    pending_actions.push(action.clone());
    json!({
        "status": "staged_for_user_confirmation",
        "action": action
    })
    .to_string()
}

fn handle_propose_open_extras_feature(
    args: &Value,
    pending_actions: &mut Vec<AiPendingAction>,
) -> String {
    let raw = args
        .get("feature")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .unwrap_or("")
        .to_ascii_lowercase();
    let feature = match raw.as_str() {
        "options"
        | "choose_nutrients"
        | "recommendations"
        | "descriptions"
        | "import_previous"
        | "anthro"
        | "unsaved_history"
        | "select_data_folder"
        | "help_contents"
        | "help_info" => raw,
        _ => {
            return json!({
                "status": "validation_error",
                "error": "Parameter 'feature' tidak valid. Pilih: options, choose_nutrients, recommendations, descriptions, import_previous, anthro, unsaved_history, select_data_folder, help_contents, atau help_info."
            })
            .to_string();
        }
    };
    let action = AiPendingAction::OpenExtrasFeature { feature };
    pending_actions.push(action.clone());
    json!({
        "status": "staged_for_user_confirmation",
        "action": action
    })
    .to_string()
}

fn handle_propose_view_action(
    args: &Value,
    pending_actions: &mut Vec<AiPendingAction>,
) -> String {
    let raw = args
        .get("action")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .unwrap_or("")
        .to_ascii_lowercase();
    let (action_norm, theme, zoom_percent) = match raw.as_str() {
        "set_theme" => {
            let t = args
                .get("theme")
                .and_then(|v| v.as_str())
                .map(str::trim)
                .unwrap_or("")
                .to_ascii_lowercase();
            if !matches!(t.as_str(), "dark" | "light" | "system") {
                return json!({
                    "status": "validation_error",
                    "error": "Untuk action='set_theme', parameter 'theme' wajib bernilai 'dark', 'light', atau 'system'."
                })
                .to_string();
            }
            ("set_theme".to_string(), Some(t), None)
        }
        "set_zoom" => {
            let Some(pct) = args
                .get("zoom_percent")
                .or_else(|| args.get("zoomPercent"))
                .and_then(parse_lenient_usize)
            else {
                return json!({
                    "status": "validation_error",
                    "error": "Untuk action='set_zoom', parameter 'zoom_percent' wajib berupa bilangan bulat 70..150."
                })
                .to_string();
            };
            if !(70..=150).contains(&pct) {
                return json!({
                    "status": "validation_error",
                    "error": "Parameter 'zoom_percent' harus berada di rentang 70 sampai 150."
                })
                .to_string();
            }
            ("set_zoom".to_string(), None, Some(pct as u32))
        }
        "zoom_in" | "zoom_out" | "zoom_reset" => (raw, None, None),
        _ => {
            return json!({
                "status": "validation_error",
                "error": "Parameter 'action' harus salah satu dari 'set_theme', 'zoom_in', 'zoom_out', 'zoom_reset', atau 'set_zoom'."
            })
            .to_string();
        }
    };
    let action = AiPendingAction::ViewAction {
        action: action_norm,
        theme,
        zoom_percent,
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
        "get_toolbar_context" => handle_get_toolbar_context(snapshot, data, tool_logs),
        "propose_set_recommendation" => {
            handle_propose_set_recommendation(args, snapshot, data, pending_actions)
        }
        "propose_set_days" => handle_propose_set_days(args, snapshot, pending_actions),
        "propose_edit_action" => handle_propose_edit_action(args, snapshot, pending_actions),
        "propose_file_action" => handle_propose_file_action(args, pending_actions),
        "propose_open_calculation_feature" => {
            handle_propose_open_calculation_feature(args, pending_actions)
        }
        "propose_apply_energy_requirement" => {
            handle_propose_apply_energy_requirement(args, snapshot, pending_actions)
        }
        "get_food_details" => handle_get_food_details(args, snapshot, data, tool_logs),
        "propose_open_food_feature" => {
            handle_propose_open_food_feature(args, pending_actions)
        }
        "propose_open_extras_feature" => {
            handle_propose_open_extras_feature(args, pending_actions)
        }
        "propose_view_action" => handle_propose_view_action(args, pending_actions),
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
        let mut n1 = vec![-1.0_f32; NUM_NUTRIENTS];
        n1[0] = 2000.0 * KCAL_FACTOR;
        n1[2] = 60.0;
        let mut n2 = vec![-1.0_f32; NUM_NUTRIENTS];
        n2[0] = 1600.0 * KCAL_FACTOR;
        n2[2] = 45.0;
        let mut map = HashMap::new();
        map.insert(
            "dge2000.rcd".to_string(),
            vec![
                RecGroup {
                    label: "Adult 2000 kcal".to_string(),
                    nutrients: n1,
                },
                RecGroup {
                    label: "Child 7-10 yrs".to_string(),
                    nutrients: n2,
                },
            ],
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
            dirty: false,
            can_undo: false,
            can_redo: false,
            available_recommendations: Vec::new(),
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
    fn schema_contains_all_nineteen_tools() {
        let defs = openrouter_tool_definitions();
        assert_eq!(defs.len(), 19);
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
                "get_toolbar_context",
                "propose_set_recommendation",
                "propose_set_days",
                "propose_edit_action",
                "propose_file_action",
                "propose_open_calculation_feature",
                "propose_apply_energy_requirement",
                "get_food_details",
                "propose_open_food_feature",
                "propose_open_extras_feature",
                "propose_view_action",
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

    #[test]
    fn batch1_toolbar_context_and_action_tools_validate_and_stage() {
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
        let mut snap = sample_snapshot();
        snap.display_mode = "AN".to_string();
        snap.dirty = true;
        snap.can_undo = true;
        snap.can_redo = false;

        let mut logs = Vec::new();
        let mut pending = Vec::new();

        let tb: Value = serde_json::from_str(&execute_tool(
            "get_toolbar_context",
            &json!({}),
            &snap,
            &data,
            &mut logs,
            &mut pending,
        ))
        .unwrap();
        assert_eq!(tb["status"], "ok");
        assert_eq!(tb["activeRecommendation"], "Adult 2000 kcal");
        assert_eq!(tb["availableRecommendations"].as_array().unwrap().len(), 2);
        assert_eq!(tb["displayMode"], "A%");
        assert_eq!(tb["dirty"], true);
        assert_eq!(tb["canUndo"], true);
        assert_eq!(tb["canRedo"], false);
        assert_eq!(logs.len(), 1);

        // Recommendation validation & staging
        let bad_rec: Value = serde_json::from_str(&execute_tool(
            "propose_set_recommendation",
            &json!({ "recommendation_name": "Unknown Group" }),
            &snap,
            &data,
            &mut logs,
            &mut pending,
        ))
        .unwrap();
        assert_eq!(bad_rec["status"], "validation_error");

        let ok_rec: Value = serde_json::from_str(&execute_tool(
            "propose_set_recommendation",
            &json!({ "recommendation_name": "child 7-10" }),
            &snap,
            &data,
            &mut logs,
            &mut pending,
        ))
        .unwrap();
        assert_eq!(ok_rec["status"], "staged_for_user_confirmation");

        // Days validation & staging
        for bad in [json!(0), json!(-2), json!(1.5), json!(40000)] {
            let err: Value = serde_json::from_str(&execute_tool(
                "propose_set_days",
                &json!({ "days": bad }),
                &snap,
                &data,
                &mut logs,
                &mut pending,
            ))
            .unwrap();
            assert_eq!(err["status"], "validation_error");
        }
        let ok_days: Value = serde_json::from_str(&execute_tool(
            "propose_set_days",
            &json!({ "days": 7 }),
            &snap,
            &data,
            &mut logs,
            &mut pending,
        ))
        .unwrap();
        assert_eq!(ok_days["status"], "staged_for_user_confirmation");

        // Edit action validation (redo disabled when can_redo=false)
        let bad_redo: Value = serde_json::from_str(&execute_tool(
            "propose_edit_action",
            &json!({ "action": "redo" }),
            &snap,
            &data,
            &mut logs,
            &mut pending,
        ))
        .unwrap();
        assert_eq!(bad_redo["status"], "validation_error");

        let ok_undo: Value = serde_json::from_str(&execute_tool(
            "propose_edit_action",
            &json!({ "action": "undo" }),
            &snap,
            &data,
            &mut logs,
            &mut pending,
        ))
        .unwrap();
        assert_eq!(ok_undo["status"], "staged_for_user_confirmation");

        let ok_ins_line: Value = serde_json::from_str(&execute_tool(
            "propose_edit_action",
            &json!({ "action": "insert_empty_line" }),
            &snap,
            &data,
            &mut logs,
            &mut pending,
        ))
        .unwrap();
        assert_eq!(ok_ins_line["status"], "staged_for_user_confirmation");

        // File action validation & staging
        let bad_file: Value = serde_json::from_str(&execute_tool(
            "propose_file_action",
            &json!({ "action": "overwrite_silent" }),
            &snap,
            &data,
            &mut logs,
            &mut pending,
        ))
        .unwrap();
        assert_eq!(bad_file["status"], "validation_error");

        for act in ["new", "open", "save", "save_as"] {
            let ok_file: Value = serde_json::from_str(&execute_tool(
                "propose_file_action",
                &json!({ "action": act }),
                &snap,
                &data,
                &mut logs,
                &mut pending,
            ))
            .unwrap();
            assert_eq!(ok_file["status"], "staged_for_user_confirmation");
        }

        assert_eq!(pending.len(), 8);
        assert_eq!(
            pending[0],
            AiPendingAction::SetRecommendation {
                rec_group_index: 1,
                recommendation_name: "Child 7-10 yrs".to_string(),
                old_recommendation_name: "Adult 2000 kcal".to_string(),
            }
        );
        assert_eq!(
            pending[1],
            AiPendingAction::SetDays {
                old_days: 1,
                new_days: 7,
            }
        );
    }

    #[test]
    fn batch2_calculation_report_chart_and_energy_target_tools() {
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
        let mut snap = sample_snapshot();
        snap.target_energy_kcal = Some(2000.0);

        let mut logs = Vec::new();
        let mut pending = Vec::new();

        let bad_feat: Value = serde_json::from_str(&execute_tool(
            "propose_open_calculation_feature",
            &json!({ "feature": "unknown_calc" }),
            &snap,
            &data,
            &mut logs,
            &mut pending,
        ))
        .unwrap();
        assert_eq!(bad_feat["status"], "validation_error");

        let valid_features = [
            "energy_requirement",
            "bmi",
            "food_optimization",
            "print_preview",
            "report_rtf",
            "chart",
            "copy_report_clipboard",
        ];
        for feat in valid_features {
            let ok_feat: Value = serde_json::from_str(&execute_tool(
                "propose_open_calculation_feature",
                &json!({ "feature": feat }),
                &snap,
                &data,
                &mut logs,
                &mut pending,
            ))
            .unwrap();
            assert_eq!(ok_feat["status"], "staged_for_user_confirmation");
        }

        for bad in [json!(0), json!(-50), json!(99999), json!("abc")] {
            let err: Value = serde_json::from_str(&execute_tool(
                "propose_apply_energy_requirement",
                &json!({ "kcal": bad }),
                &snap,
                &data,
                &mut logs,
                &mut pending,
            ))
            .unwrap();
            assert_eq!(err["status"], "validation_error");
        }

        let ok_energy: Value = serde_json::from_str(&execute_tool(
            "propose_apply_energy_requirement",
            &json!({ "kcal": 2150 }),
            &snap,
            &data,
            &mut logs,
            &mut pending,
        ))
        .unwrap();
        assert_eq!(ok_energy["status"], "staged_for_user_confirmation");
        assert_eq!(pending.len(), 8);
        assert_eq!(
            pending[7],
            AiPendingAction::ApplyEnergyRequirement {
                old_kcal: Some(2000.0),
                new_kcal: 2150.0,
            }
        );
    }

    #[test]
    fn batch3_food_details_and_food_extras_tools() {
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

        let bad_det: Value = serde_json::from_str(&execute_tool(
            "get_food_details",
            &json!({ "food_name": "Missing Food" }),
            &snap,
            &data,
            &mut logs,
            &mut pending,
        ))
        .unwrap();
        assert_eq!(bad_det["status"], "validation_error");

        let ok_det: Value = serde_json::from_str(&execute_tool(
            "get_food_details",
            &json!({ "food_name": "Apple, fresh" }),
            &snap,
            &data,
            &mut logs,
            &mut pending,
        ))
        .unwrap();
        assert_eq!(ok_det["status"], "ok");
        assert_eq!(ok_det["code"], "F101");
        assert_eq!(ok_det["nutrientCount"], 4);
        assert!((ok_det["nutrients"][0]["per100g"].as_f64().unwrap() - 52.0).abs() < 0.2);
        assert_eq!(ok_det["nutrients"][0]["unit"], "kcal");
        assert_eq!(logs.len(), 1);
        assert!(logs[0].label.contains("Apple, fresh"));

        let bad_food_feat: Value = serde_json::from_str(&execute_tool(
            "propose_open_food_feature",
            &json!({ "feature": "invalid_food_feat" }),
            &snap,
            &data,
            &mut logs,
            &mut pending,
        ))
        .unwrap();
        assert_eq!(bad_food_feat["status"], "validation_error");

        for feat in [
            "food_selection",
            "include_new_food",
            "modify_food_database",
            "recipes",
            "portion",
        ] {
            let ok: Value = serde_json::from_str(&execute_tool(
                "propose_open_food_feature",
                &json!({ "feature": feat }),
                &snap,
                &data,
                &mut logs,
                &mut pending,
            ))
            .unwrap();
            assert_eq!(ok["status"], "staged_for_user_confirmation");
        }

        let bad_ext_feat: Value = serde_json::from_str(&execute_tool(
            "propose_open_extras_feature",
            &json!({ "feature": "invalid_extras" }),
            &snap,
            &data,
            &mut logs,
            &mut pending,
        ))
        .unwrap();
        assert_eq!(bad_ext_feat["status"], "validation_error");

        for feat in ["options", "unsaved_history", "select_data_folder"] {
            let ok: Value = serde_json::from_str(&execute_tool(
                "propose_open_extras_feature",
                &json!({ "feature": feat }),
                &snap,
                &data,
                &mut logs,
                &mut pending,
            ))
            .unwrap();
            assert_eq!(ok["status"], "staged_for_user_confirmation");
        }

        assert_eq!(pending.len(), 8);
        assert_eq!(
            pending[0],
            AiPendingAction::OpenFoodFeature {
                feature: "food_selection".to_string(),
            }
        );
        assert_eq!(
            pending[7],
            AiPendingAction::OpenExtrasFeature {
                feature: "select_data_folder".to_string(),
            }
        );
    }

    #[test]
    fn expanded_autosum_edit_view_and_all_menu_features_validate() {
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

        // Auto SUM per-session & specific heading
        let sum_each: Value = serde_json::from_str(&execute_tool(
            "propose_trigger_autosum",
            &json!({ "scope": "each_block" }),
            &snap,
            &data,
            &mut logs,
            &mut pending,
        ))
        .unwrap();
        assert_eq!(sum_each["status"], "staged_for_user_confirmation");
        assert_eq!(
            pending.last(),
            Some(&AiPendingAction::TriggerAutosum {
                scope: "each_block".to_string(),
                meal_heading: None,
            })
        );

        let sum_lunch: Value = serde_json::from_str(&execute_tool(
            "propose_trigger_autosum",
            &json!({ "scope": "block", "meal_heading": "LUNCH" }),
            &snap,
            &data,
            &mut logs,
            &mut pending,
        ))
        .unwrap();
        assert_eq!(sum_lunch["status"], "staged_for_user_confirmation");
        assert_eq!(
            pending.last(),
            Some(&AiPendingAction::TriggerAutosum {
                scope: "block".to_string(),
                meal_heading: Some("LUNCH".to_string()),
            })
        );

        // Expanded edit actions
        for act in ["delete_empty_lines", "cut", "copy", "paste", "delete_contents", "open_headings"] {
            let ok: Value = serde_json::from_str(&execute_tool(
                "propose_edit_action",
                &json!({ "action": act }),
                &snap,
                &data,
                &mut logs,
                &mut pending,
            ))
            .unwrap();
            assert_eq!(ok["status"], "staged_for_user_confirmation");
        }
        let rec_info: Value = serde_json::from_str(&execute_tool(
            "propose_edit_action",
            &json!({ "action": "open_record_info", "record_info_text": "Pasien rawat jalan\nMinggu 1" }),
            &snap,
            &data,
            &mut logs,
            &mut pending,
        ))
        .unwrap();
        assert_eq!(rec_info["status"], "staged_for_user_confirmation");
        assert_eq!(
            pending.last(),
            Some(&AiPendingAction::EditAction {
                action: "open_record_info".to_string(),
                record_info_text: Some("Pasien rawat jalan Minggu 1".to_string()),
            })
        );

        // Expanded calculation, food, extras & help features
        for feat in [
            "multi_analysis",
            "food_groups",
            "sort_record",
            "adjust_energy",
            "shopping_list",
            "ffq_structure",
            "ffq_print",
            "ffq_enter",
            "diet_history",
        ] {
            let ok: Value = serde_json::from_str(&execute_tool(
                "propose_open_calculation_feature",
                &json!({ "feature": feat }),
                &snap,
                &data,
                &mut logs,
                &mut pending,
            ))
            .unwrap();
            assert_eq!(ok["status"], "staged_for_user_confirmation");
        }
        for feat in [
            "search_foods_for_nutrients",
            "save_record_as_recipe",
            "export_foods_file",
            "import_foods_file",
        ] {
            let ok: Value = serde_json::from_str(&execute_tool(
                "propose_open_food_feature",
                &json!({ "feature": feat }),
                &snap,
                &data,
                &mut logs,
                &mut pending,
            ))
            .unwrap();
            assert_eq!(ok["status"], "staged_for_user_confirmation");
        }
        for feat in [
            "choose_nutrients",
            "recommendations",
            "descriptions",
            "import_previous",
            "anthro",
            "help_contents",
            "help_info",
        ] {
            let ok: Value = serde_json::from_str(&execute_tool(
                "propose_open_extras_feature",
                &json!({ "feature": feat }),
                &snap,
                &data,
                &mut logs,
                &mut pending,
            ))
            .unwrap();
            assert_eq!(ok["status"], "staged_for_user_confirmation");
        }

        // View action validation & staging
        let bad_theme: Value = serde_json::from_str(&execute_tool(
            "propose_view_action",
            &json!({ "action": "set_theme", "theme": "neon" }),
            &snap,
            &data,
            &mut logs,
            &mut pending,
        ))
        .unwrap();
        assert_eq!(bad_theme["status"], "validation_error");

        let bad_zoom: Value = serde_json::from_str(&execute_tool(
            "propose_view_action",
            &json!({ "action": "set_zoom", "zoom_percent": 300 }),
            &snap,
            &data,
            &mut logs,
            &mut pending,
        ))
        .unwrap();
        assert_eq!(bad_zoom["status"], "validation_error");

        let ok_theme: Value = serde_json::from_str(&execute_tool(
            "propose_view_action",
            &json!({ "action": "set_theme", "theme": "dark" }),
            &snap,
            &data,
            &mut logs,
            &mut pending,
        ))
        .unwrap();
        assert_eq!(ok_theme["status"], "staged_for_user_confirmation");

        let ok_zoom: Value = serde_json::from_str(&execute_tool(
            "propose_view_action",
            &json!({ "action": "set_zoom", "zoom_percent": 110 }),
            &snap,
            &data,
            &mut logs,
            &mut pending,
        ))
        .unwrap();
        assert_eq!(ok_zoom["status"], "staged_for_user_confirmation");
    }
}
