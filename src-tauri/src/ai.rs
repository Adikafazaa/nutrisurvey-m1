use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};

pub const DEFAULT_MODEL_ID: &str = "deepseek/deepseek-v4.1-flash";
pub const DEFAULT_BASE_URL: &str = "https://openrouter.ai/api/v1";

const AI_CONFIG_FILE: &str = "ai_config.json";
const DPAPI_PREFIX: &str = "dpapi:v1:";
const HASH_ROUNDS: u32 = 10_000;
const MIN_PASSWORD_LEN: usize = 4;
const MAX_HISTORY_MESSAGES: usize = 20;
const MAX_RESP_BYTES: usize = 4 * 1024 * 1024;
const OPENROUTER_REFERER: &str = "https://github.com/Adikafazaa/nutrisurvey-m1";
const OPENROUTER_TITLE: &str = "NutriSurvey-M1";
const MAX_AGENT_ITERATIONS: usize = 5;

static AI_WRITE_SEQ: AtomicU64 = AtomicU64::new(1);

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct AiStoredConfig {
    password_hash: String,
    #[serde(default)]
    api_key: String,
    #[serde(default = "default_model_id")]
    model_id: String,
    #[serde(default = "default_base_url")]
    base_url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct AiStatus {
    pub has_password: bool,
    pub has_api_key: bool,
    pub model_id: String,
    pub base_url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct AiUnlockedConfig {
    pub api_key: String,
    pub model_id: String,
    pub base_url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct AiChatMessage {
    pub role: String,
    pub content: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct AiChatReply {
    pub reply_text: String,
    pub model: String,
    #[serde(default)]
    pub tool_logs: Vec<crate::ai_tools::AiToolLog>,
    #[serde(default)]
    pub pending_actions: Vec<crate::ai_tools::AiPendingAction>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct AiTestResult {
    pub ok: bool,
    pub model: String,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct AiProgressEvent {
    pub stage: String,
    pub message: String,
}

fn default_model_id() -> String {
    DEFAULT_MODEL_ID.to_string()
}

fn default_base_url() -> String {
    DEFAULT_BASE_URL.to_string()
}

fn config_path(dir: &Path) -> PathBuf {
    dir.join(AI_CONFIG_FILE)
}

#[cfg(target_os = "windows")]
mod win_dpapi {
    use std::ffi::c_void;

    #[repr(C)]
    struct DataBlob {
        cb_data: u32,
        pb_data: *mut u8,
    }

    const CRYPTPROTECT_UI_FORBIDDEN: u32 = 0x1;

    #[link(name = "crypt32")]
    extern "system" {
        fn CryptProtectData(
            p_data_in: *const DataBlob,
            sz_data_descr: *const u16,
            p_optional_entropy: *const DataBlob,
            pv_reserved: *mut c_void,
            p_prompt_struct: *mut c_void,
            dw_flags: u32,
            p_data_out: *mut DataBlob,
        ) -> i32;

        fn CryptUnprotectData(
            p_data_in: *const DataBlob,
            ppsz_data_descr: *mut *mut u16,
            p_optional_entropy: *const DataBlob,
            pv_reserved: *mut c_void,
            p_prompt_struct: *mut c_void,
            dw_flags: u32,
            p_data_out: *mut DataBlob,
        ) -> i32;
    }

    #[link(name = "kernel32")]
    extern "system" {
        fn LocalFree(hmem: *mut c_void) -> *mut c_void;
    }

    pub fn protect(plain: &[u8]) -> Result<Vec<u8>, String> {
        let cb_data = u32::try_from(plain.len())
            .map_err(|_| "API Key terlalu panjang untuk diproteksi DPAPI.".to_string())?;
        let mut buf = plain.to_vec();
        let in_blob = DataBlob {
            cb_data,
            pb_data: if buf.is_empty() {
                std::ptr::null_mut()
            } else {
                buf.as_mut_ptr()
            },
        };
        let mut out_blob = DataBlob {
            cb_data: 0,
            pb_data: std::ptr::null_mut(),
        };
        // Safety: `in_blob` points to valid `buf` bytes for the duration of the synchronous FFI call,
        // and any allocated `out_blob.pb_data` is copied then released via `LocalFree`.
        let ok = unsafe {
            CryptProtectData(
                &in_blob,
                std::ptr::null(),
                std::ptr::null(),
                std::ptr::null_mut(),
                std::ptr::null_mut(),
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut out_blob,
            )
        };
        if ok == 0 {
            if !out_blob.pb_data.is_null() {
                unsafe {
                    LocalFree(out_blob.pb_data.cast());
                }
            }
            return Err("Gagal mengenkripsi API Key dengan Windows DPAPI.".to_string());
        }
        let out_bytes = if out_blob.pb_data.is_null() || out_blob.cb_data == 0 {
            Vec::new()
        } else {
            unsafe { std::slice::from_raw_parts(out_blob.pb_data, out_blob.cb_data as usize) }
                .to_vec()
        };
        if !out_blob.pb_data.is_null() {
            unsafe {
                LocalFree(out_blob.pb_data.cast());
            }
        }
        Ok(out_bytes)
    }

    pub fn unprotect(cipher: &[u8]) -> Result<Vec<u8>, String> {
        let cb_data = u32::try_from(cipher.len())
            .map_err(|_| "Data API Key terenkripsi tidak valid.".to_string())?;
        let mut buf = cipher.to_vec();
        let in_blob = DataBlob {
            cb_data,
            pb_data: if buf.is_empty() {
                std::ptr::null_mut()
            } else {
                buf.as_mut_ptr()
            },
        };
        let mut out_blob = DataBlob {
            cb_data: 0,
            pb_data: std::ptr::null_mut(),
        };
        // Safety: `in_blob` points to valid `buf` bytes for the duration of the synchronous FFI call,
        // and any allocated `out_blob.pb_data` is copied then released via `LocalFree`.
        let ok = unsafe {
            CryptUnprotectData(
                &in_blob,
                std::ptr::null_mut(),
                std::ptr::null(),
                std::ptr::null_mut(),
                std::ptr::null_mut(),
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut out_blob,
            )
        };
        if ok == 0 {
            if !out_blob.pb_data.is_null() {
                unsafe {
                    LocalFree(out_blob.pb_data.cast());
                }
            }
            return Err("Gagal mendekripsi API Key Windows DPAPI (mungkin dibuat oleh user Windows berbeda). Gunakan Reset Config untuk menyimpan ulang.".to_string());
        }
        let out_bytes = if out_blob.pb_data.is_null() || out_blob.cb_data == 0 {
            Vec::new()
        } else {
            unsafe { std::slice::from_raw_parts(out_blob.pb_data, out_blob.cb_data as usize) }
                .to_vec()
        };
        if !out_blob.pb_data.is_null() {
            unsafe {
                LocalFree(out_blob.pb_data.cast());
            }
        }
        Ok(out_bytes)
    }
}

fn protect_api_key_for_storage(plain: &str) -> Result<String, String> {
    if plain.is_empty() {
        return Ok(String::new());
    }
    #[cfg(target_os = "windows")]
    {
        let cipher = win_dpapi::protect(plain.as_bytes())?;
        Ok(format!("{DPAPI_PREFIX}{}", hex::encode(cipher)))
    }
    #[cfg(not(target_os = "windows"))]
    {
        Ok(plain.to_string())
    }
}

fn unprotect_api_key_from_storage(stored: &str) -> Result<String, String> {
    if let Some(hex_payload) = stored.strip_prefix(DPAPI_PREFIX) {
        #[cfg(target_os = "windows")]
        {
            if hex_payload.is_empty() {
                return Ok(String::new());
            }
            let cipher = hex::decode(hex_payload.trim())
                .map_err(|_| "Format DPAPI API Key di ai_config.json rusak. Gunakan Reset Config untuk menyimpan ulang.".to_string())?;
            let plain_bytes = win_dpapi::unprotect(&cipher)?;
            String::from_utf8(plain_bytes)
                .map_err(|_| "Hasil dekripsi API Key bukan UTF-8 yang valid.".to_string())
        }
        #[cfg(not(target_os = "windows"))]
        {
            let _ = hex_payload;
            Err("API Key terenkripsi DPAPI Windows tidak dapat dibuka di OS ini. Gunakan Reset Config untuk menyimpan ulang.".to_string())
        }
    } else {
        Ok(stored.to_string())
    }
}

pub fn validate_base_url(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim().trim_end_matches('/');
    if trimmed.is_empty() {
        return Ok(default_base_url());
    }
    let parsed = url::Url::parse(trimmed)
        .map_err(|e| format!("Base URL tidak valid ({e})."))?;
    let host = parsed.host_str().unwrap_or("");
    if host.is_empty() {
        return Err("Base URL harus memiliki host yang valid.".to_string());
    }
    let is_local = host.eq_ignore_ascii_case("localhost") || host == "127.0.0.1";
    match parsed.scheme() {
        "https" => Ok(trimmed.to_string()),
        "http" if is_local => Ok(trimmed.to_string()),
        _ => Err("Base URL harus memakai https:// (kecuali localhost/127.0.0.1 untuk pengujian lokal).".to_string()),
    }
}

fn derive_salted_sha256(salt: &[u8], pw: &[u8]) -> [u8; 32] {
    let mut hasher = Sha256::new();
    hasher.update(salt);
    hasher.update(pw);
    let mut acc = [0u8; 32];
    acc.copy_from_slice(&hasher.finalize());
    for _ in 1..HASH_ROUNDS {
        let mut round = Sha256::new();
        round.update(acc);
        round.update(salt);
        round.update(pw);
        acc.copy_from_slice(&round.finalize());
    }
    acc
}

pub fn hash_password(password: &str) -> Result<String, String> {
    let len = password.chars().count();
    if len < MIN_PASSWORD_LEN {
        return Err(format!("Password minimal {MIN_PASSWORD_LEN} karakter."));
    }
    if len > 256 {
        return Err("Password terlalu panjang (maksimal 256 karakter).".to_string());
    }
    let mut salt = [0u8; 16];
    getrandom::fill(&mut salt).map_err(|e| format!("Gagal membuat salt acak: {e}"))?;
    let digest = derive_salted_sha256(&salt, password.as_bytes());
    Ok(format!("sha256${}${}", hex::encode(salt), hex::encode(digest)))
}

pub fn verify_password(password: &str, stored: &str) -> bool {
    let mut parts = stored.split('$');
    let Some("sha256") = parts.next() else {
        return false;
    };
    let (Some(salt_hex), Some(digest_hex), None) = (parts.next(), parts.next(), parts.next()) else {
        return false;
    };
    let (Ok(salt), Ok(expected)) = (hex::decode(salt_hex), hex::decode(digest_hex)) else {
        return false;
    };
    if salt.len() != 16 || expected.len() != 32 {
        return false;
    }
    let actual = derive_salted_sha256(&salt, password.as_bytes());
    let mut diff = 0u8;
    for (&a, &b) in actual.iter().zip(expected.iter()) {
        diff |= a ^ b;
    }
    diff == 0
}

fn write_config_atomic(target: &Path, cfg: &AiStoredConfig) -> Result<(), String> {
    let parent = target
        .parent()
        .ok_or_else(|| "Direktori konfigurasi AI tidak valid.".to_string())?;
    fs::create_dir_all(parent)
        .map_err(|e| format!("Gagal membuat direktori data aplikasi: {e}"))?;

    let mut stored_cfg = cfg.clone();
    stored_cfg.api_key = protect_api_key_for_storage(cfg.api_key.trim())?;
    let bytes = serde_json::to_vec_pretty(&stored_cfg)
        .map_err(|e| format!("Gagal menserialisasikan konfigurasi AI: {e}"))?;

    let seq = AI_WRITE_SEQ.fetch_add(1, Ordering::Relaxed);
    let pid = std::process::id();
    let tmp_path = parent.join(format!("{AI_CONFIG_FILE}.tmp.{pid}.{seq}"));

    let write_res = (|| -> std::io::Result<()> {
        let mut opts = OpenOptions::new();
        opts.write(true).create_new(true);
        #[cfg(unix)]
        {
            use std::os::unix::fs::OpenOptionsExt;
            opts.mode(0o600);
        }
        let mut f = opts.open(&tmp_path)?;
        f.write_all(&bytes)?;
        f.sync_all()?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            fs::set_permissions(&tmp_path, fs::Permissions::from_mode(0o600))?;
        }
        Ok(())
    })();

    if let Err(e) = write_res {
        let _ = fs::remove_file(&tmp_path);
        return Err(format!("Gagal menulis konfigurasi AI sementara: {e}"));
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
        return Err(format!("Gagal menyimpan konfigurasi AI: {err}"));
    }

    Ok(())
}

fn read_stored_config(dir: &Path) -> Result<Option<AiStoredConfig>, String> {
    let path = config_path(dir);
    if !path.exists() {
        return Ok(None);
    }
    let bytes = fs::read(&path).map_err(|e| format!("Gagal membaca ai_config.json: {e}"))?;
    let mut cfg: AiStoredConfig = serde_json::from_slice(&bytes)
        .map_err(|e| format!("Format ai_config.json rusak ({e}). Gunakan Reset Config untuk membuat ulang."))?;
    cfg.api_key = unprotect_api_key_from_storage(&cfg.api_key)?;
    if cfg.model_id.trim().is_empty() {
        cfg.model_id = default_model_id();
    }
    if cfg.base_url.trim().is_empty() {
        cfg.base_url = default_base_url();
    }
    Ok(Some(cfg))
}

fn require_verified_config(dir: &Path, password: &str) -> Result<AiStoredConfig, String> {
    let cfg = read_stored_config(dir)?
        .ok_or_else(|| "Password belum diatur. Buat password terlebih dahulu.".to_string())?;
    if !verify_password(password, &cfg.password_hash) {
        return Err("Password salah.".to_string());
    }
    Ok(cfg)
}

fn status_from_stored(cfg: Option<&AiStoredConfig>) -> AiStatus {
    match cfg {
        Some(c) => AiStatus {
            has_password: !c.password_hash.is_empty(),
            has_api_key: !c.api_key.trim().is_empty(),
            model_id: if c.model_id.trim().is_empty() {
                default_model_id()
            } else {
                c.model_id.trim().to_string()
            },
            base_url: if c.base_url.trim().is_empty() {
                default_base_url()
            } else {
                c.base_url.trim().to_string()
            },
        },
        None => AiStatus {
            has_password: false,
            has_api_key: false,
            model_id: default_model_id(),
            base_url: default_base_url(),
        },
    }
}

pub fn get_status_in_dir(dir: &Path) -> AiStatus {
    let cfg = read_stored_config(dir).ok().flatten();
    status_from_stored(cfg.as_ref())
}

pub fn set_password_in_dir(
    dir: &Path,
    current_password: Option<&str>,
    new_password: &str,
) -> Result<AiStatus, String> {
    let existing = read_stored_config(dir)?;
    let next_hash = hash_password(new_password)?;
    let updated = match existing {
        Some(mut cfg) => {
            let cur = current_password.unwrap_or("");
            if !verify_password(cur, &cfg.password_hash) {
                return Err("Password lama salah.".to_string());
            }
            cfg.password_hash = next_hash;
            cfg
        }
        None => AiStoredConfig {
            password_hash: next_hash,
            api_key: String::new(),
            model_id: default_model_id(),
            base_url: default_base_url(),
        },
    };
    write_config_atomic(&config_path(dir), &updated)?;
    Ok(status_from_stored(Some(&updated)))
}

pub fn unlock_config_in_dir(dir: &Path, password: &str) -> Result<AiUnlockedConfig, String> {
    let cfg = require_verified_config(dir, password)?;
    Ok(AiUnlockedConfig {
        api_key: cfg.api_key,
        model_id: cfg.model_id,
        base_url: cfg.base_url,
    })
}

pub fn save_config_in_dir(
    dir: &Path,
    password: &str,
    api_key: &str,
    model_id: &str,
    base_url: Option<&str>,
) -> Result<AiStatus, String> {
    let mut cfg = require_verified_config(dir, password)?;
    let clean_key = api_key.trim();
    if clean_key.contains('\r') || clean_key.contains('\n') {
        return Err("API Key tidak boleh mengandung karakter baris baru.".to_string());
    }
    let clean_model = model_id.trim();
    cfg.api_key = clean_key.to_string();
    cfg.model_id = if clean_model.is_empty() {
        default_model_id()
    } else {
        clean_model.to_string()
    };
    if let Some(url) = base_url {
        cfg.base_url = validate_base_url(url)?;
    }
    write_config_atomic(&config_path(dir), &cfg)?;
    Ok(status_from_stored(Some(&cfg)))
}

pub fn reset_config_in_dir(dir: &Path) -> Result<AiStatus, String> {
    let path = config_path(dir);
    if path.exists() {
        fs::remove_file(&path).map_err(|e| format!("Gagal menghapus ai_config.json: {e}"))?;
    }
    Ok(status_from_stored(None))
}

fn build_openrouter_messages(messages: &[AiChatMessage]) -> Vec<serde_json::Value> {
    let system_prompt = String::from(
        "Anda adalah asisten AI nutrisi terintegrasi di aplikasi NutriSurvey-M1 (agen NutriSurvey). \
         Jawab ringkas, terstruktur, dan jelas mengikuti bahasa pengguna (Bahasa Indonesia atau Inggris). \
         Panel tampilan mendukung format kaya: heading (#, ##, ###), tebal (**teks**), miring (*teks*), garis bawah (<u>teks</u> atau __teks__), coret (~~teks~~), pangkat atas/bawah (<sup>/<sub> atau ^/~), rumus LaTeX inline ($...$) dan blok ($$...$$), daftar angka (1.), daftar bulat (*), daftar strip (-), perataan (<div align=\"left|center|right|justify\">), serta tabel Markdown dengan perataan kolom (:--- kiri, :---: tengah, ---: kanan; gunakan ---: untuk kolom angka zat gizi). \
         Susun tabel Markdown secara ringkas dan ramah sidebar: gunakan header singkat (mis. Energi, Prot, Fat, Carb), hindari kolom kode database panjang terpisah kecuali diminta pengguna, dan pertahankan perataan kanan (---:) untuk angka. \
         Daftar resmi 25 tools NutriSurvey-M1: \
         - Read-Only (auto-execute): search_food_db(query, limit?), get_food_details(food_name), get_worksheet_state(), get_nutrition_analysis(), get_toolbar_context(). \
         - Mutation/Action (selalu via Kartu Konfirmasi Terapkan/Batal): \
           * Worksheet: propose_insert_foods(items), propose_update_amount(row_index, new_amount_g), propose_delete_rows(row_indices), propose_trigger_autosum(scope: 'each_block'|'block'|'all', meal_heading?), propose_switch_display_mode(mode), propose_manage_headings(operation: 'insert_worksheet_heading'|'rename_worksheet_heading'|'add_master_headings'|'replace_master_headings', heading_name?, headings?, old_heading?, row_index?), propose_adjust_energy(target_energy). \
           * Toolbar/File/Edit/View: propose_set_recommendation(recommendation_name), propose_set_days(days), propose_edit_action(action: 'undo'|'redo'|'insert_empty_line'|'delete_empty_lines'|'cut'|'copy'|'paste'|'delete_contents'|'open_headings'|'open_record_info', record_info_text?), propose_file_action(action), propose_view_action(action: 'set_theme'|'zoom_in'|'zoom_out'|'zoom_reset'|'set_zoom', theme?, zoom_percent?). \
           * Options, Kolom Gizi, Resep & Reset Default: propose_set_options(energy_unit?, use_12_30_58?, show_portion_col?), propose_choose_nutrients(nutrients), propose_save_record_as_recipe(recipe_name), propose_reset_all_defaults(clear_worksheet?, reset_master_headings?). \
           * Kalkulator/Report/Chart (Buka Dialog): propose_open_calculation_feature(feature: 'energy_requirement'|'bmi'|'food_optimization'|'print_preview'|'report_rtf'|'chart'|'copy_report_clipboard'|'multi_analysis'|'food_groups'|'sort_record'|'adjust_energy'|'shopping_list'|'ffq_structure'|'ffq_print'|'ffq_enter'|'diet_history'), propose_apply_energy_requirement(kcal). \
           * Menu Food & Extras/Help (Buka Dialog): propose_open_food_feature(feature: 'food_selection'|'search_foods_for_nutrients'|'include_new_food'|'modify_food_database'|'recipes'|'save_record_as_recipe'|'portion'|'export_foods_file'|'import_foods_file'), propose_open_extras_feature(feature: 'options'|'choose_nutrients'|'recommendations'|'descriptions'|'import_previous'|'anthro'|'unsaved_history'|'select_data_folder'|'help_contents'|'help_info'). \
         Aturan ketat penggunaan tools: \
         1) HANYA gunakan tool yang terdaftar resmi di atas. Dilarang keras mengarang nama tool baru, parameter di luar skema, angka zat gizi, maupun row_index di luar hasil tool. \
         2) Untuk Auto SUM setiap sesi makan sekaligus (BREAKFAST, 1. BREAK, LUNCH, DINNER, dll.), gunakan propose_trigger_autosum(scope='each_block'); untuk 1 sesi spesifik gunakan scope='block' + meal_heading; untuk Σ TOTAL gunakan scope='all'. Jika pengguna meminta subtotal tiap sesi DAN total keseluruhan, panggil propose_trigger_autosum untuk keduanya. \
         3) Jika pengguna menanyakan isi worksheet, kecukupan kalori/zat gizi, atau defisit, panggil get_worksheet_state dan/atau get_nutrition_analysis terlebih dahulu. Jika ditanya detail zat gizi lengkap per 100g satu bahan pangan tertentu, panggil get_food_details(food_name). \
         4) Sebelum mengusulkan perubahan kelompok rekomendasi atau Days (serta saat ditanya status toolbar/dirty/Undo/Redo), WAJIB panggil get_toolbar_context() terlebih dahulu. \
         5) Sebelum propose_insert_foods, WAJIB panggil search_food_db terlebih dahulu agar nama dan kode makanan cocok 100% dengan database lokal bls.dat. \
         6) Kendali tombol Terapkan/Batal ada sepenuhnya pada pemanggilan tool propose_*: tombol Terapkan HANYA muncul di UI jika Anda memanggil tool propose_* dan menerima status 'staged_for_user_confirmation'. Jika tidak ingin menampilkan tombol Terapkan (mis. hanya menjawab pertanyaan atau berdiskusi opsi), JANGAN panggil tool propose_*. DILARANG KERAS menulis 'Aksi tertunda', 'silakan tekan/klik Terapkan', atau 'kartu konfirmasi' jika belum ada tool propose_* yang berhasil dipanggil pada giliran ini; jika tool mengembalikan validation_error, perbaiki argumen lalu panggil ulang. \
         7) Jika pengguna meminta menambah atau mengganti nama heading di worksheet maupun daftar master Headings permanen (sprache.dat), menskalakan energi worksheet ke target tertentu, mengubah pengaturan Options, memilih kolom zat gizi aktif, menyimpan catatan makan sebagai resep baru, atau mereset seluruh fitur/pengaturan ke default, WAJIB gunakan tool write/add/reset langsung (propose_manage_headings, propose_adjust_energy, propose_set_options, propose_choose_nutrients, propose_save_record_as_recipe, propose_reset_all_defaults) — JANGAN hanya membuka dialog editornya. \
         Sertakan pengingat singkat bahwa saran AI ini bersifat informatif dan tidak menggantikan konsultasi ahli gizi atau dokter.",
    );

    let mut api_msgs = vec![serde_json::json!({
        "role": "system",
        "content": system_prompt,
    })];

    let sanitized: Vec<&AiChatMessage> = messages
        .iter()
        .filter(|m| {
            let role = m.role.trim();
            (role == "user" || role == "assistant") && !m.content.trim().is_empty()
        })
        .collect();
    let skip = sanitized.len().saturating_sub(MAX_HISTORY_MESSAGES);
    for msg in sanitized.into_iter().skip(skip) {
        api_msgs.push(serde_json::json!({
            "role": msg.role.trim(),
            "content": msg.content.trim(),
        }));
    }
    api_msgs
}

fn assemble_chat_payload(
    model_id: &str,
    api_msgs: &[serde_json::Value],
    tools: &[serde_json::Value],
) -> serde_json::Value {
    if tools.is_empty() {
        serde_json::json!({
            "model": model_id,
            "messages": api_msgs,
        })
    } else {
        serde_json::json!({
            "model": model_id,
            "messages": api_msgs,
            "tools": tools,
            "tool_choice": "auto",
        })
    }
}

pub fn build_openrouter_payload(
    messages: &[AiChatMessage],
    model_id: &str,
    tools: &[serde_json::Value],
) -> serde_json::Value {
    let api_msgs = build_openrouter_messages(messages);
    assemble_chat_payload(model_id, &api_msgs, tools)
}

fn extract_array_text_parts(arr: &[serde_json::Value], keys: &[&str]) -> Option<String> {
    let joined: Vec<&str> = arr
        .iter()
        .filter_map(|part| {
            keys.iter()
                .find_map(|k| part.get(*k).and_then(|v| v.as_str()))
                .map(str::trim)
                .filter(|s| !s.is_empty())
        })
        .collect();
    let text = joined.join("\n").trim().to_string();
    (!text.is_empty()).then_some(text)
}

fn extract_reasoning_text(msg: &serde_json::Value) -> Option<String> {
    for key in ["reasoning", "reasoning_content"] {
        if let Some(s) = msg.get(key).and_then(|v| v.as_str()) {
            let trimmed = s.trim();
            if !trimmed.is_empty() {
                return Some(trimmed.to_string());
            }
        }
    }
    if let Some(arr) = msg.get("reasoning_details").and_then(|v| v.as_array()) {
        return extract_array_text_parts(arr, &["text", "summary", "content"]);
    }
    None
}

pub fn extract_reply_content(body: &serde_json::Value, allow_reasoning_fallback: bool) -> Option<String> {
    let choice = body.get("choices")?.get(0)?;
    if let Some(msg) = choice.get("message") {
        if let Some(content) = msg.get("content") {
            if let Some(s) = content.as_str() {
                let trimmed = s.trim();
                if !trimmed.is_empty() {
                    return Some(trimmed.to_string());
                }
            } else if let Some(arr) = content.as_array() {
                if let Some(text) = extract_array_text_parts(arr, &["text", "content"]) {
                    return Some(text);
                }
            }
        }
        if allow_reasoning_fallback {
            if let Some(reason) = extract_reasoning_text(msg) {
                return Some(reason);
            }
        }
    }
    if let Some(s) = choice.get("text").and_then(|v| v.as_str()) {
        let trimmed = s.trim();
        if !trimmed.is_empty() {
            return Some(trimmed.to_string());
        }
    }
    None
}

fn has_valid_choice_without_error(body: &serde_json::Value) -> bool {
    body.get("error").is_none()
        && body
            .get("choices")
            .and_then(|c| c.as_array())
            .is_some_and(|arr| !arr.is_empty())
}

fn format_openrouter_http_error(status: u16, body: &serde_json::Value, raw_text: &str) -> String {
    let api_msg = body
        .get("error")
        .and_then(|e| e.get("message"))
        .and_then(|m| m.as_str())
        .map(str::trim)
        .filter(|s| !s.is_empty());

    match status {
        401 => format!(
            "API Key OpenRouter tidak valid atau sudah kedaluwarsa (HTTP 401). Periksa kembali API Key di AI Settings.{}",
            api_msg.map(|m| format!(" Detail: {m}")).unwrap_or_default()
        ),
        402 => format!(
            "Saldo/kredit OpenRouter tidak mencukupi (HTTP 402).{}",
            api_msg.map(|m| format!(" Detail: {m}")).unwrap_or_default()
        ),
        404 => format!(
            "Model OpenRouter tidak ditemukan atau tidak tersedia (HTTP 404).{}",
            api_msg.map(|m| format!(" Detail: {m}")).unwrap_or_default()
        ),
        429 => format!(
            "Batas request (rate limit) OpenRouter tercapai (HTTP 429). Coba lagi beberapa saat.{}",
            api_msg.map(|m| format!(" Detail: {m}")).unwrap_or_default()
        ),
        _ => {
            if let Some(m) = api_msg {
                format!("OpenRouter mengembalikan error (HTTP {status}): {m}")
            } else {
                let snippet: String = raw_text.trim().chars().take(220).collect();
                if snippet.is_empty() {
                    format!("OpenRouter mengembalikan status HTTP {status}.")
                } else {
                    format!("OpenRouter mengembalikan HTTP {status}: {snippet}")
                }
            }
        }
    }
}

#[cfg(target_os = "windows")]
fn http_post_json_blocking(
    endpoint: &str,
    api_key: &str,
    body_bytes: &[u8],
    timeout_secs: u64,
) -> Result<(u16, String), String> {
    use std::ffi::c_void;

    const WINHTTP_ACCESS_TYPE_DEFAULT_PROXY: u32 = 0;
    const WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY: u32 = 4;
    const WINHTTP_FLAG_SECURE: u32 = 0x0080_0000;
    const WINHTTP_QUERY_STATUS_CODE: u32 = 19;
    const WINHTTP_QUERY_FLAG_NUMBER: u32 = 0x2000_0000;
    const ERROR_WINHTTP_TIMEOUT: u32 = 12002;

    #[link(name = "winhttp")]
    extern "system" {
        fn WinHttpOpen(
            agent: *const u16,
            access_type: u32,
            proxy_name: *const u16,
            proxy_bypass: *const u16,
            flags: u32,
        ) -> *mut c_void;
        fn WinHttpSetTimeouts(
            handle: *mut c_void,
            resolve_ms: i32,
            connect_ms: i32,
            send_ms: i32,
            receive_ms: i32,
        ) -> i32;
        fn WinHttpConnect(
            session: *mut c_void,
            server_name: *const u16,
            server_port: u16,
            reserved: u32,
        ) -> *mut c_void;
        fn WinHttpOpenRequest(
            connect: *mut c_void,
            verb: *const u16,
            object_name: *const u16,
            version: *const u16,
            referrer: *const u16,
            accept_types: *const *const u16,
            flags: u32,
        ) -> *mut c_void;
        fn WinHttpSendRequest(
            request: *mut c_void,
            headers: *const u16,
            headers_len: u32,
            optional: *const c_void,
            optional_len: u32,
            total_len: u32,
            context: usize,
        ) -> i32;
        fn WinHttpReceiveResponse(request: *mut c_void, reserved: *mut c_void) -> i32;
        fn WinHttpQueryHeaders(
            request: *mut c_void,
            info_level: u32,
            name: *const u16,
            buffer: *mut c_void,
            buffer_len: *mut u32,
            index: *mut u32,
        ) -> i32;
        fn WinHttpQueryDataAvailable(request: *mut c_void, available: *mut u32) -> i32;
        fn WinHttpReadData(
            request: *mut c_void,
            buffer: *mut c_void,
            to_read: u32,
            read: *mut u32,
        ) -> i32;
        fn WinHttpCloseHandle(handle: *mut c_void) -> i32;
    }

    #[link(name = "kernel32")]
    extern "system" {
        fn GetLastError() -> u32;
    }

    struct WinHttpHandle(*mut c_void);
    impl Drop for WinHttpHandle {
        fn drop(&mut self) {
            if !self.0.is_null() {
                unsafe {
                    WinHttpCloseHandle(self.0);
                }
            }
        }
    }

    fn to_wide_nul(s: &str) -> Vec<u16> {
        s.encode_utf16().chain(std::iter::once(0)).collect()
    }

    fn format_winhttp_err(context: &str) -> String {
        let code = unsafe { GetLastError() };
        if code == ERROR_WINHTTP_TIMEOUT {
            "Permintaan ke OpenRouter timeout. Periksa koneksi internet Anda lalu coba lagi.".to_string()
        } else {
            format!("Gagal menghubungi OpenRouter ({context}, WinHTTP error {code}).")
        }
    }

    let parsed = url::Url::parse(endpoint)
        .map_err(|e| format!("URL endpoint OpenRouter tidak valid ({e})."))?;
    let is_https = parsed.scheme() == "https";
    let host_raw = parsed
        .host_str()
        .ok_or_else(|| "Host endpoint tidak ditemukan.".to_string())?;
    let host = host_raw.trim_start_matches('[').trim_end_matches(']');
    let port = parsed
        .port_or_known_default()
        .ok_or_else(|| "Port endpoint tidak valid.".to_string())?;
    let path_and_query = match parsed.query() {
        Some(q) => format!("{}?{q}", parsed.path()),
        None => parsed.path().to_string(),
    };

    let clean_key = api_key.trim();
    if clean_key.contains('\r') || clean_key.contains('\n') {
        return Err("API Key mengandung karakter tidak valid.".to_string());
    }

    let agent_w = to_wide_nul("NutriSurvey-M1/1.0");
    let session_ptr = unsafe {
        let p = WinHttpOpen(
            agent_w.as_ptr(),
            WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY,
            std::ptr::null(),
            std::ptr::null(),
            0,
        );
        if p.is_null() {
            WinHttpOpen(
                agent_w.as_ptr(),
                WINHTTP_ACCESS_TYPE_DEFAULT_PROXY,
                std::ptr::null(),
                std::ptr::null(),
                0,
            )
        } else {
            p
        }
    };
    if session_ptr.is_null() {
        return Err(format_winhttp_err("WinHttpOpen"));
    }
    let session = WinHttpHandle(session_ptr);

    let timeout_ms = i32::try_from(timeout_secs.min(300) * 1000).unwrap_or(60_000);
    let _ = unsafe { WinHttpSetTimeouts(session.0, timeout_ms, timeout_ms, timeout_ms, timeout_ms) };

    let host_w = to_wide_nul(host);
    let conn_ptr = unsafe { WinHttpConnect(session.0, host_w.as_ptr(), port, 0) };
    if conn_ptr.is_null() {
        return Err(format_winhttp_err("WinHttpConnect"));
    }
    let conn = WinHttpHandle(conn_ptr);

    let verb_w = to_wide_nul("POST");
    let path_w = to_wide_nul(&path_and_query);
    let req_flags = if is_https { WINHTTP_FLAG_SECURE } else { 0 };
    let req_ptr = unsafe {
        WinHttpOpenRequest(
            conn.0,
            verb_w.as_ptr(),
            path_w.as_ptr(),
            std::ptr::null(),
            std::ptr::null(),
            std::ptr::null(),
            req_flags,
        )
    };
    if req_ptr.is_null() {
        return Err(format_winhttp_err("WinHttpOpenRequest"));
    }
    let req = WinHttpHandle(req_ptr);

    let headers_str = format!(
        "Content-Type: application/json\r\nAuthorization: Bearer {clean_key}\r\nHTTP-Referer: {OPENROUTER_REFERER}\r\nX-Title: {OPENROUTER_TITLE}\r\n"
    );
    let headers_w = to_wide_nul(&headers_str);
    let headers_len = u32::try_from(headers_w.len().saturating_sub(1))
        .map_err(|_| "Header request terlalu panjang.".to_string())?;
    let body_len = u32::try_from(body_bytes.len())
        .map_err(|_| "Payload chat terlalu besar.".to_string())?;
    let body_ptr = if body_bytes.is_empty() {
        std::ptr::null()
    } else {
        body_bytes.as_ptr().cast::<c_void>()
    };

    let sent = unsafe {
        WinHttpSendRequest(
            req.0,
            headers_w.as_ptr(),
            headers_len,
            body_ptr,
            body_len,
            body_len,
            0,
        )
    };
    if sent == 0 {
        return Err(format_winhttp_err("WinHttpSendRequest"));
    }

    let recv = unsafe { WinHttpReceiveResponse(req.0, std::ptr::null_mut()) };
    if recv == 0 {
        return Err(format_winhttp_err("WinHttpReceiveResponse"));
    }

    let mut status_code: u32 = 0;
    let mut status_len = u32::try_from(std::mem::size_of::<u32>()).unwrap_or(4);
    let got_status = unsafe {
        WinHttpQueryHeaders(
            req.0,
            WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER,
            std::ptr::null(),
            (&mut status_code as *mut u32).cast::<c_void>(),
            &mut status_len,
            std::ptr::null_mut(),
        )
    };
    if got_status == 0 {
        return Err(format_winhttp_err("WinHttpQueryHeaders"));
    }

    let mut out = Vec::new();
    loop {
        let mut avail: u32 = 0;
        if unsafe { WinHttpQueryDataAvailable(req.0, &mut avail) } == 0 {
            return Err(format_winhttp_err("WinHttpQueryDataAvailable"));
        }
        if avail == 0 {
            break;
        }
        let chunk_len = (avail as usize).min(64 * 1024);
        if out.len().saturating_add(chunk_len) > MAX_RESP_BYTES {
            return Err("Respons dari OpenRouter melebihi batas ukuran 4 MiB.".to_string());
        }
        let mut buf = vec![0u8; chunk_len];
        let mut read_n: u32 = 0;
        let to_read = u32::try_from(chunk_len).unwrap_or(65536);
        if unsafe { WinHttpReadData(req.0, buf.as_mut_ptr().cast::<c_void>(), to_read, &mut read_n) } == 0 {
            return Err(format_winhttp_err("WinHttpReadData"));
        }
        if read_n == 0 {
            break;
        }
        out.extend_from_slice(&buf[..read_n as usize]);
    }

    let code = u16::try_from(status_code).unwrap_or(500);
    let text = String::from_utf8_lossy(&out).into_owned();
    Ok((code, text))
}

#[cfg(not(target_os = "windows"))]
fn http_post_json_blocking(
    endpoint: &str,
    api_key: &str,
    body_bytes: &[u8],
    timeout_secs: u64,
) -> Result<(u16, String), String> {
    use std::process::{Command, Stdio};

    struct TempPayloadFile(PathBuf);
    impl Drop for TempPayloadFile {
        fn drop(&mut self) {
            let _ = fs::remove_file(&self.0);
        }
    }

    fn esc_curl_cfg(val: &str) -> String {
        val.replace('\\', "\\\\").replace('"', "\\\"")
    }

    let clean_key = api_key.trim();
    if clean_key.contains('\r') || clean_key.contains('\n') {
        return Err("API Key mengandung karakter tidak valid.".to_string());
    }

    let seq = AI_WRITE_SEQ.fetch_add(1, Ordering::Relaxed);
    let tmp_path = std::env::temp_dir().join(format!("ns_ai_req_{}_{seq}.json", std::process::id()));
    {
        let mut opts = OpenOptions::new();
        opts.write(true).create_new(true);
        #[cfg(unix)]
        {
            use std::os::unix::fs::OpenOptionsExt;
            opts.mode(0o600);
        }
        let mut f = opts
            .open(&tmp_path)
            .map_err(|e| format!("Gagal membuat payload sementara: {e}"))?;
        f.write_all(body_bytes)
            .map_err(|e| format!("Gagal menulis payload sementara: {e}"))?;
    }
    let _guard = TempPayloadFile(tmp_path.clone());

    let cfg_body = format!(
        "silent\n\
         show-error\n\
         request = \"POST\"\n\
         max-time = {max_t}\n\
         url = \"{url}\"\n\
         header = \"Content-Type: application/json\"\n\
         header = \"Authorization: Bearer {key}\"\n\
         header = \"HTTP-Referer: {OPENROUTER_REFERER}\"\n\
         header = \"X-Title: {OPENROUTER_TITLE}\"\n\
         data-binary = \"@{file}\"\n\
         write-out = \"\\n%{{http_code}}\"\n",
        max_t = timeout_secs.min(300),
        url = esc_curl_cfg(endpoint),
        key = esc_curl_cfg(clean_key),
        file = esc_curl_cfg(&tmp_path.to_string_lossy()),
    );

    #[cfg(target_os = "macos")]
    let curl_bin = PathBuf::from("/usr/bin/curl");
    #[cfg(target_os = "windows")]
    let curl_bin = std::env::var_os("SystemRoot")
        .map(|root| PathBuf::from(root).join("System32").join("curl.exe"))
        .filter(|p| p.is_file())
        .unwrap_or_else(|| PathBuf::from("curl.exe"));
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    let curl_bin = PathBuf::from("curl");

    let mut cmd = Command::new(&curl_bin);
    cmd.args(["--config", "-"])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    let mut child = cmd
        .spawn()
        .map_err(|e| format!("Gagal menjalankan curl sistem untuk menghubungi OpenRouter: {e}"))?;

    if let Some(mut stdin) = child.stdin.take() {
        stdin
            .write_all(cfg_body.as_bytes())
            .map_err(|e| format!("Gagal mengirim konfigurasi request ke curl: {e}"))?;
    }

    let output = child
        .wait_with_output()
        .map_err(|e| format!("Gagal membaca hasil curl: {e}"))?;

    if !output.status.success() {
        let code = output.status.code();
        if code == Some(28) {
            return Err("Permintaan ke OpenRouter timeout. Periksa koneksi internet Anda lalu coba lagi.".to_string());
        }
        let err_msg = String::from_utf8_lossy(&output.stderr).trim().to_string();
        return Err(if err_msg.is_empty() {
            format!("Gagal menghubungi OpenRouter (curl status {}).", output.status)
        } else {
            format!("Gagal menghubungi OpenRouter: {err_msg}")
        });
    }

    if output.stdout.len() > MAX_RESP_BYTES {
        return Err("Respons dari OpenRouter melebihi batas ukuran 4 MiB.".to_string());
    }
    let full = String::from_utf8_lossy(&output.stdout).into_owned();
    let (body_part, status_part) = full
        .rsplit_once('\n')
        .ok_or_else(|| "Format respons HTTP curl tidak lengkap.".to_string())?;
    let status_code: u16 = status_part
        .trim()
        .parse()
        .map_err(|_| "Kode status HTTP tidak valid dari curl.".to_string())?;
    Ok((status_code, body_part.to_string()))
}

async fn send_openrouter_raw(
    base_url: &str,
    api_key: &str,
    payload: &serde_json::Value,
    timeout_secs: u64,
) -> Result<(serde_json::Value, String), String> {
    let endpoint = format!("{}/chat/completions", validate_base_url(base_url)?);
    let body_bytes = serde_json::to_vec(payload)
        .map_err(|e| format!("Gagal menserialisasikan payload chat: {e}"))?;
    let owned_key = api_key.to_string();
    let fallback_model = payload
        .get("model")
        .and_then(|m| m.as_str())
        .unwrap_or(DEFAULT_MODEL_ID)
        .to_string();

    let (status_code, raw_text) = tauri::async_runtime::spawn_blocking(move || {
        http_post_json_blocking(&endpoint, &owned_key, &body_bytes, timeout_secs)
    })
    .await
    .map_err(|e| format!("Task jaringan AI terhenti: {e}"))??;

    let parsed: serde_json::Value = serde_json::from_str(&raw_text).unwrap_or(serde_json::Value::Null);
    if !(200..300).contains(&status_code) || parsed.get("error").is_some() {
        return Err(format_openrouter_http_error(status_code, &parsed, &raw_text));
    }

    let model = parsed
        .get("model")
        .and_then(|m| m.as_str())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(&fallback_model)
        .to_string();

    Ok((parsed, model))
}

fn parse_tool_arguments(raw_args: Option<&serde_json::Value>) -> serde_json::Value {
    match raw_args {
        Some(serde_json::Value::String(s)) => {
            let t = s.trim();
            if t.is_empty() {
                serde_json::json!({})
            } else {
                serde_json::from_str(t).unwrap_or_else(|_| serde_json::json!({}))
            }
        }
        Some(v) if v.is_object() => v.clone(),
        _ => serde_json::json!({}),
    }
}

fn compact_preview(raw: &str, max_chars: usize) -> String {
    let single = raw.split_whitespace().collect::<Vec<_>>().join(" ");
    let mut chars = single.chars();
    let head: String = chars.by_ref().take(max_chars).collect();
    if chars.next().is_some() {
        format!("{head}...")
    } else {
        head
    }
}

pub fn describe_tool_progress(name: &str, args: &serde_json::Value) -> String {
    let tool = name.trim();
    match tool {
        "search_food_db" => {
            let q = args.get("query").and_then(|v| v.as_str()).unwrap_or("").trim();
            if q.is_empty() {
                "Mencari bahan pangan di database (search_food_db)...".to_string()
            } else {
                format!("Mencari \"{}\" di database (search_food_db)...", compact_preview(q, 32))
            }
        }
        "get_food_details" => {
            let f = args
                .get("food_name")
                .or_else(|| args.get("foodName"))
                .or_else(|| args.get("code"))
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .trim();
            if f.is_empty() {
                "Membaca detail zat gizi bahan (get_food_details)...".to_string()
            } else {
                format!("Membaca detail gizi \"{}\" (get_food_details)...", compact_preview(f, 30))
            }
        }
        "get_worksheet_state" => "Membaca isi & struktur worksheet (get_worksheet_state)...".to_string(),
        "get_nutrition_analysis" => "Menghitung analisis zat gizi (get_nutrition_analysis)...".to_string(),
        "get_toolbar_context" => "Membaca status toolbar & rekomendasi (get_toolbar_context)...".to_string(),
        "propose_insert_foods" => {
            let items = args.get("items").and_then(|v| v.as_array());
            if let Some(arr) = items {
                let names: Vec<String> = arr
                    .iter()
                    .take(2)
                    .filter_map(|it| {
                        it.get("food_name")
                            .or_else(|| it.get("foodName"))
                            .and_then(|v| v.as_str())
                            .map(|s| compact_preview(s, 18))
                    })
                    .filter(|s| !s.is_empty())
                    .collect();
                let tail = if arr.len() > 2 { ", dll." } else { "" };
                if names.is_empty() {
                    format!("Menyiapkan input {} makanan (propose_insert_foods)...", arr.len())
                } else {
                    format!(
                        "Menyiapkan input {} makanan ({}{}) (propose_insert_foods)...",
                        arr.len(),
                        names.join(", "),
                        tail
                    )
                }
            } else {
                "Menyiapkan input makanan (propose_insert_foods)...".to_string()
            }
        }
        "propose_update_amount" => {
            let row = args
                .get("row_index")
                .or_else(|| args.get("rowIndex"))
                .and_then(|v| v.as_u64())
                .map(|r| format!("#{}", r + 1))
                .unwrap_or_else(|| "baris".to_string());
            let amt = args
                .get("new_amount_g")
                .or_else(|| args.get("newAmountG"))
                .and_then(|v| v.as_f64())
                .map(|g| format!("{g} g"))
                .unwrap_or_default();
            if amt.is_empty() {
                format!("Menyiapkan ubah gramasi {row} (propose_update_amount)...")
            } else {
                format!("Menyiapkan ubah gramasi {row} → {amt} (propose_update_amount)...")
            }
        }
        "propose_delete_rows" => {
            let cnt = args
                .get("row_indices")
                .or_else(|| args.get("rowIndices"))
                .and_then(|v| v.as_array())
                .map(|a| a.len())
                .unwrap_or(0);
            format!("Menyiapkan hapus {cnt} baris (propose_delete_rows)...")
        }
        "propose_trigger_autosum" => {
            let scope = args.get("scope").and_then(|v| v.as_str()).unwrap_or("").trim();
            let heading = args
                .get("meal_heading")
                .or_else(|| args.get("mealHeading"))
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .trim();
            match scope {
                "each_block" | "all_blocks" | "each_meal" | "per_session" => {
                    "Menyiapkan Auto SUM setiap sesi makan (propose_trigger_autosum)...".to_string()
                }
                "all" => "Menyiapkan Auto Σ TOTAL semua makanan (propose_trigger_autosum)...".to_string(),
                _ if !heading.is_empty() => format!(
                    "Menyiapkan Auto SUM sesi {} (propose_trigger_autosum)...",
                    compact_preview(heading, 20)
                ),
                _ => "Menyiapkan Auto SUM blok makanan (propose_trigger_autosum)...".to_string(),
            }
        }
        "propose_switch_display_mode" => {
            let mode = args.get("mode").and_then(|v| v.as_str()).unwrap_or("").trim();
            format!("Menyiapkan mode tampilan {mode} (propose_switch_display_mode)...")
        }
        "propose_set_recommendation" => {
            let name = args
                .get("recommendation_name")
                .or_else(|| args.get("recommendationName"))
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .trim();
            format!(
                "Menyiapkan rekomendasi \"{}\" (propose_set_recommendation)...",
                compact_preview(name, 26)
            )
        }
        "propose_set_days" => {
            let days = args.get("days").and_then(|v| v.as_u64()).unwrap_or(1);
            format!("Menyiapkan ubah Days → {days} hari (propose_set_days)...")
        }
        "propose_edit_action" => {
            let act = args.get("action").and_then(|v| v.as_str()).unwrap_or("").trim();
            format!("Menyiapkan aksi Edit: {act} (propose_edit_action)...")
        }
        "propose_file_action" => {
            let act = args.get("action").and_then(|v| v.as_str()).unwrap_or("").trim();
            format!("Menyiapkan aksi File: {act} (propose_file_action)...")
        }
        "propose_open_calculation_feature" => {
            let feat = args.get("feature").and_then(|v| v.as_str()).unwrap_or("").trim();
            format!("Menjangkau fitur Calculations: {feat} (propose_open_calculation_feature)...")
        }
        "propose_apply_energy_requirement" => {
            let kcal = args
                .get("kcal")
                .and_then(|v| v.as_f64())
                .map(|v| format!("{v:.0} kcal"))
                .unwrap_or_default();
            format!("Menyiapkan target energi {kcal} (propose_apply_energy_requirement)...")
        }
        "propose_open_food_feature" => {
            let feat = args.get("feature").and_then(|v| v.as_str()).unwrap_or("").trim();
            format!("Menjangkau fitur Food: {feat} (propose_open_food_feature)...")
        }
        "propose_open_extras_feature" => {
            let feat = args.get("feature").and_then(|v| v.as_str()).unwrap_or("").trim();
            format!("Menjangkau fitur Extras/Help: {feat} (propose_open_extras_feature)...")
        }
        "propose_view_action" => {
            let act = args.get("action").and_then(|v| v.as_str()).unwrap_or("").trim();
            if act == "set_theme" {
                let th = args.get("theme").and_then(|v| v.as_str()).unwrap_or("").trim();
                format!("Menyiapkan ubah tema → {th} (propose_view_action)...")
            } else if act == "set_zoom" {
                let pct = args
                    .get("zoom_percent")
                    .or_else(|| args.get("zoomPercent"))
                    .and_then(|v| v.as_u64())
                    .unwrap_or(100);
                format!("Menyiapkan zoom UI → {pct}% (propose_view_action)...")
            } else {
                format!("Menjangkau fitur View: {act} (propose_view_action)...")
            }
        }
        "propose_manage_headings" => {
            let op = args.get("operation").and_then(|v| v.as_str()).unwrap_or("").trim();
            let h = args
                .get("heading_name")
                .or_else(|| args.get("headingName"))
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .trim();
            match op {
                "insert_worksheet_heading" if !h.is_empty() => format!(
                    "Menyiapkan tambah heading \"{}\" di worksheet (propose_manage_headings)...",
                    compact_preview(h, 24)
                ),
                "insert_worksheet_heading" => {
                    "Menyiapkan tambah heading worksheet (propose_manage_headings)...".to_string()
                }
                "rename_worksheet_heading" if !h.is_empty() => format!(
                    "Menyiapkan ubah nama heading → \"{}\" (propose_manage_headings)...",
                    compact_preview(h, 24)
                ),
                "rename_worksheet_heading" => {
                    "Menyiapkan ubah nama heading worksheet (propose_manage_headings)...".to_string()
                }
                "add_master_headings" | "replace_master_headings" => {
                    "Menyiapkan pembaruan daftar master Headings (propose_manage_headings)...".to_string()
                }
                _ => "Menyiapkan pengelolaan Headings (propose_manage_headings)...".to_string(),
            }
        }
        "propose_adjust_energy" => {
            let target = args
                .get("target_energy")
                .or_else(|| args.get("targetEnergy"))
                .or_else(|| args.get("kcal"))
                .and_then(|v| v.as_f64())
                .map(|v| format!("{v:.0}"))
                .unwrap_or_default();
            if target.is_empty() {
                "Menyiapkan penyesuaian energi worksheet (propose_adjust_energy)...".to_string()
            } else {
                format!("Menyiapkan penyesuaian energi → {target} (propose_adjust_energy)...")
            }
        }
        "propose_set_options" => {
            "Menyiapkan perubahan Options aplikasi (propose_set_options)...".to_string()
        }
        "propose_choose_nutrients" => {
            let cnt = args
                .get("nutrients")
                .and_then(|v| v.as_array())
                .map(|a| a.len())
                .unwrap_or(0);
            format!("Menyiapkan pilihan {cnt} kolom zat gizi (propose_choose_nutrients)...")
        }
        "propose_save_record_as_recipe" => {
            let nm = args
                .get("recipe_name")
                .or_else(|| args.get("recipeName"))
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .trim();
            if nm.is_empty() {
                "Menyiapkan simpan menu sebagai resep (propose_save_record_as_recipe)...".to_string()
            } else {
                format!(
                    "Menyiapkan simpan resep \"{}\" (propose_save_record_as_recipe)...",
                    compact_preview(nm, 26)
                )
            }
        }
        "propose_reset_all_defaults" => {
            "Menyiapkan reset seluruh fitur ke pengaturan default (propose_reset_all_defaults)..."
                .to_string()
        }
        _ => format!("Menjalankan tool {tool}..."),
    }
}

fn claims_pending_apply_button(reply_text: &str) -> bool {
    let stripped: String = reply_text
        .to_ascii_lowercase()
        .chars()
        .filter(|c| !matches!(c, '*' | '_' | '`'))
        .collect();
    let norm = stripped.split_whitespace().collect::<Vec<_>>().join(" ");
    [
        "tekan terapkan",
        "klik terapkan",
        "tombol terapkan",
        "tekan tombol terapkan",
        "klik tombol terapkan",
        "aksi tertunda",
        "kartu konfirmasi",
        "konfirmasi terapkan",
    ]
    .iter()
    .any(|m| norm.contains(m))
}

pub async fn chat_openrouter_in_dir<F>(
    dir: &Path,
    messages: Vec<AiChatMessage>,
    dispatch_tool: F,
) -> Result<AiChatReply, String>
where
    F: FnMut(
        &str,
        &serde_json::Value,
        &mut Vec<crate::ai_tools::AiToolLog>,
        &mut Vec<crate::ai_tools::AiPendingAction>,
    ) -> String,
{
    chat_openrouter_in_dir_with_progress(dir, messages, dispatch_tool, |_| {}).await
}

pub async fn chat_openrouter_in_dir_with_progress<F, P>(
    dir: &Path,
    messages: Vec<AiChatMessage>,
    mut dispatch_tool: F,
    mut on_progress: P,
) -> Result<AiChatReply, String>
where
    F: FnMut(
        &str,
        &serde_json::Value,
        &mut Vec<crate::ai_tools::AiToolLog>,
        &mut Vec<crate::ai_tools::AiPendingAction>,
    ) -> String,
    P: FnMut(AiProgressEvent),
{
    let cfg = read_stored_config(dir)?.ok_or_else(|| {
        "Konfigurasi AI belum diatur. Klik ikon Settings (gerigi) untuk mengatur password dan OpenRouter API Key."
            .to_string()
    })?;
    if cfg.api_key.trim().is_empty() {
        return Err(
            "OpenRouter API Key belum diisi. Klik ikon Settings (gerigi) untuk memasukkan API Key."
                .to_string(),
        );
    }
    if !messages
        .iter()
        .any(|m| m.role.trim() == "user" && !m.content.trim().is_empty())
    {
        return Err("Pesan tidak boleh kosong.".to_string());
    }

    let model_id = if cfg.model_id.trim().is_empty() {
        default_model_id()
    } else {
        cfg.model_id.trim().to_string()
    };

    let tools = crate::ai_tools::openrouter_tool_definitions();
    let mut api_msgs = build_openrouter_messages(&messages);
    let mut tool_logs = Vec::new();
    let mut pending_actions = Vec::new();
    let mut corrected_missing_tool = false;

    for iter in 0..MAX_AGENT_ITERATIONS {
        on_progress(AiProgressEvent {
            stage: "thinking".to_string(),
            message: if iter == 0 {
                "Menghubungi AI & memahami permintaan...".to_string()
            } else {
                "Menganalisis hasil tool & menyiapkan langkah berikutnya...".to_string()
            },
        });
        let payload = assemble_chat_payload(&model_id, &api_msgs, &tools);
        let (parsed, resolved_model) =
            send_openrouter_raw(&cfg.base_url, &cfg.api_key, &payload, 60).await?;

        let assistant_msg = parsed
            .get("choices")
            .and_then(|c| c.get(0))
            .and_then(|c| c.get("message"));
        let raw_tool_calls = assistant_msg
            .and_then(|m| m.get("tool_calls"))
            .and_then(|tc| tc.as_array())
            .filter(|arr| !arr.is_empty())
            .cloned();

        if let Some(tool_calls) = raw_tool_calls {
            let assistant_content = assistant_msg
                .and_then(|m| m.get("content"))
                .cloned()
                .unwrap_or(serde_json::Value::Null);
            api_msgs.push(serde_json::json!({
                "role": "assistant",
                "content": assistant_content,
                "tool_calls": tool_calls,
            }));

            for (idx, tc) in tool_calls.iter().enumerate() {
                let call_id = tc
                    .get("id")
                    .and_then(|v| v.as_str())
                    .map(str::trim)
                    .filter(|s| !s.is_empty())
                    .map(String::from)
                    .unwrap_or_else(|| format!("call_{iter}_{idx}"));
                let func = tc.get("function");
                let name = func
                    .and_then(|f| f.get("name"))
                    .and_then(|v| v.as_str())
                    .map(str::trim)
                    .unwrap_or("");
                let args = parse_tool_arguments(func.and_then(|f| f.get("arguments")));
                on_progress(AiProgressEvent {
                    stage: "tool".to_string(),
                    message: describe_tool_progress(name, &args),
                });
                let result_json =
                    dispatch_tool(name, &args, &mut tool_logs, &mut pending_actions);
                api_msgs.push(serde_json::json!({
                    "role": "tool",
                    "tool_call_id": call_id,
                    "content": result_json,
                }));
            }
            continue;
        }

        let reply_text = extract_reply_content(&parsed, false)
            .or_else(|| extract_reply_content(&parsed, true))
            .or_else(|| {
                (!pending_actions.is_empty()).then(|| {
                    "Saya telah menyiapkan usulan perubahan worksheet di bawah ini. Silakan tinjau lalu klik Terapkan atau Batal."
                        .to_string()
                })
            })
            .ok_or_else(|| "Respons OpenRouter tidak berisi teks balasan yang valid.".to_string())?;

        if pending_actions.is_empty()
            && !corrected_missing_tool
            && iter + 1 < MAX_AGENT_ITERATIONS
            && claims_pending_apply_button(&reply_text)
        {
            corrected_missing_tool = true;
            on_progress(AiProgressEvent {
                stage: "thinking".to_string(),
                message: "Memverifikasi tombol aksi Terapkan...".to_string(),
            });
            api_msgs.push(serde_json::json!({
                "role": "assistant",
                "content": reply_text,
            }));
            api_msgs.push(serde_json::json!({
                "role": "user",
                "content": "[SYSTEM CHECK] Balasan Anda menyebut tombol Terapkan / aksi tertunda, tetapi belum ada tool propose_* yang berhasil dipanggil sehingga tombol Terapkan TIDAK akan muncul di UI. Segera panggil tool propose_* yang sesuai sekarang (mis. propose_edit_action, propose_trigger_autosum, propose_insert_foods, dll.) agar tombol Terapkan muncul, atau revisi balasan tanpa menyebut tombol Terapkan."
            }));
            continue;
        }

        return Ok(AiChatReply {
            reply_text,
            model: resolved_model,
            tool_logs,
            pending_actions,
        });
    }

    on_progress(AiProgressEvent {
        stage: "thinking".to_string(),
        message: "Menyusun ringkasan jawaban akhir...".to_string(),
    });

    // Iteration limit reached while model still called tools: force final summary without tools
    let final_payload = assemble_chat_payload(&model_id, &api_msgs, &[]);
    let (final_parsed, resolved_model) =
        send_openrouter_raw(&cfg.base_url, &cfg.api_key, &final_payload, 60).await?;
    let reply_text = extract_reply_content(&final_parsed, false)
        .or_else(|| extract_reply_content(&final_parsed, true))
        .unwrap_or_else(|| {
            if !pending_actions.is_empty() {
                "Batas langkah agen (5 iterasi) tercapai. Usulan perubahan worksheet telah disiapkan di kartu konfirmasi di bawah ini.".to_string()
            } else {
                "Batas langkah investigasi agen (5 iterasi) tercapai. Silakan perjelas permintaan Anda agar analisis dapat dilanjutkan.".to_string()
            }
        });

    Ok(AiChatReply {
        reply_text,
        model: resolved_model,
        tool_logs,
        pending_actions,
    })
}

pub async fn test_connection_in_dir(
    dir: &Path,
    password: &str,
    api_key_override: Option<String>,
    model_id_override: Option<String>,
) -> Result<AiTestResult, String> {
    let cfg = require_verified_config(dir, password)?;
    let effective_key = api_key_override
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| cfg.api_key.trim().to_string());
    if effective_key.is_empty() {
        return Err("Masukkan OpenRouter API Key terlebih dahulu sebelum melakukan tes koneksi.".to_string());
    }

    let effective_model = model_id_override
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| {
            if cfg.model_id.trim().is_empty() {
                default_model_id()
            } else {
                cfg.model_id.trim().to_string()
            }
        });

    let payload = serde_json::json!({
        "model": effective_model,
        "messages": [{ "role": "user", "content": "Reply with OK." }],
        "max_tokens": 128,
        "temperature": 0,
    });

    let started = std::time::Instant::now();
    let (parsed, resolved_model) =
        send_openrouter_raw(&cfg.base_url, &effective_key, &payload, 20).await?;
    let elapsed_ms = started.elapsed().as_millis();

    if extract_reply_content(&parsed, true).is_none() && !has_valid_choice_without_error(&parsed) {
        return Err("Respons OpenRouter tidak memuat choices yang valid.".to_string());
    }

    Ok(AiTestResult {
        ok: true,
        model: resolved_model.clone(),
        message: format!("Koneksi berhasil! Terhubung ke OpenRouter ({resolved_model}) · {elapsed_ms} ms"),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Read;
    use std::net::TcpListener;

    fn temp_test_dir(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("ns_m1_ai_{tag}_{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn salted_sha256_hash_and_verify_uniqueness() {
        assert!(hash_password("abc").is_err());
        let h1 = hash_password("secret123").unwrap();
        let h2 = hash_password("secret123").unwrap();
        assert_ne!(h1, h2, "each hash must generate a unique random salt");
        assert!(verify_password("secret123", &h1));
        assert!(verify_password("secret123", &h2));
        assert!(!verify_password("wrongpass", &h1));
        assert!(!verify_password("secret123", "bad$format"));
    }

    #[test]
    fn password_gate_lifecycle_unlock_save_change_and_reset() {
        let dir = temp_test_dir("lifecycle");

        let st0 = get_status_in_dir(&dir);
        assert!(!st0.has_password);
        assert!(!st0.has_api_key);
        assert_eq!(st0.model_id, DEFAULT_MODEL_ID);
        assert!(unlock_config_in_dir(&dir, "pass1234").is_err());

        let st1 = set_password_in_dir(&dir, None, "pass1234").unwrap();
        assert!(st1.has_password);
        assert!(!st1.has_api_key);

        assert!(unlock_config_in_dir(&dir, "wrong").is_err());
        assert!(save_config_in_dir(
            &dir,
            "wrong",
            "test-openrouter-key-placeholder",
            "deepseek/deepseek-v4.1-flash",
            None
        )
        .is_err());

        let st2 = save_config_in_dir(
            &dir,
            "pass1234",
            "test-openrouter-key-999",
            "openai/gpt-4o-mini",
            None,
        )
        .unwrap();
        assert!(st2.has_password);
        assert!(st2.has_api_key);
        assert_eq!(st2.model_id, "openai/gpt-4o-mini");
        let st2_json = serde_json::to_string(&st2).unwrap();
        assert!(!st2_json.contains("test-openrouter-key-999"));

        let unlocked = unlock_config_in_dir(&dir, "pass1234").unwrap();
        assert_eq!(unlocked.api_key, "test-openrouter-key-999");
        assert_eq!(unlocked.model_id, "openai/gpt-4o-mini");

        assert!(set_password_in_dir(&dir, Some("wrong"), "newpass99").is_err());
        set_password_in_dir(&dir, Some("pass1234"), "newpass99").unwrap();
        assert!(unlock_config_in_dir(&dir, "pass1234").is_err());
        let unlocked2 = unlock_config_in_dir(&dir, "newpass99").unwrap();
        assert_eq!(unlocked2.api_key, "test-openrouter-key-999");

        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let mode = fs::metadata(config_path(&dir)).unwrap().permissions().mode() & 0o777;
            assert_eq!(mode, 0o600);
        }

        let st3 = reset_config_in_dir(&dir).unwrap();
        assert!(!st3.has_password);
        assert!(!st3.has_api_key);
        assert!(!config_path(&dir).exists());

        let _ = fs::remove_dir_all(&dir);
    }

    fn read_full_http_request(stream: &mut std::net::TcpStream) -> String {
        let mut buf = Vec::new();
        let mut chunk = [0u8; 2048];
        let mut expected_total: Option<usize> = None;
        loop {
            let n = stream.read(&mut chunk).unwrap();
            if n == 0 {
                break;
            }
            buf.extend_from_slice(&chunk[..n]);
            if expected_total.is_none() {
                if let Some(hdr_end) = buf.windows(4).position(|w| w == b"\r\n\r\n") {
                    let hdr_str = String::from_utf8_lossy(&buf[..hdr_end]);
                    let content_len = hdr_str
                        .lines()
                        .find_map(|ln| {
                            let (k, v) = ln.split_once(':')?;
                            k.trim()
                                .eq_ignore_ascii_case("content-length")
                                .then(|| v.trim().parse::<usize>().ok())?
                        })
                        .unwrap_or(0);
                    expected_total = Some(hdr_end + 4 + content_len);
                }
            }
            if let Some(tot) = expected_total {
                if buf.len() >= tot {
                    break;
                }
            }
        }
        String::from_utf8_lossy(&buf).into_owned()
    }

    #[test]
    fn openrouter_payload_includes_tools_and_drops_client_system_roles() {
        let msgs = vec![
            AiChatMessage {
                role: "system".to_string(),
                content: "INJECTED".to_string(),
            },
            AiChatMessage {
                role: "user".to_string(),
                content: "Analisis menu saya".to_string(),
            },
            AiChatMessage {
                role: "assistant".to_string(),
                content: "Energi 1800 kcal.".to_string(),
            },
            AiChatMessage {
                role: "user".to_string(),
                content: "Tambahkan apel 150g".to_string(),
            },
        ];
        let tools = crate::ai_tools::openrouter_tool_definitions();
        let payload = build_openrouter_payload(&msgs, DEFAULT_MODEL_ID, &tools);
        let arr = payload["messages"].as_array().unwrap();
        assert_eq!(arr.len(), 4);
        assert_eq!(arr[0]["role"], "system");
        let sys_content = arr[0]["content"].as_str().unwrap();
        assert!(sys_content.contains("get_worksheet_state"));
        assert!(sys_content.contains("get_toolbar_context"));
        assert!(sys_content.contains("get_food_details"));
        assert!(sys_content.contains("propose_open_calculation_feature"));
        assert!(sys_content.contains("propose_apply_energy_requirement"));
        assert!(sys_content.contains("propose_open_food_feature"));
        assert!(sys_content.contains("propose_open_extras_feature"));
        assert!(sys_content.contains("propose_view_action"));
        assert!(sys_content.contains("propose_manage_headings"));
        assert!(sys_content.contains("propose_adjust_energy"));
        assert!(sys_content.contains("propose_set_options"));
        assert!(sys_content.contains("propose_choose_nutrients"));
        assert!(sys_content.contains("propose_save_record_as_recipe"));
        assert!(sys_content.contains("propose_reset_all_defaults"));
        assert!(sys_content.contains("each_block"));
        assert!(sys_content.contains("HANYA gunakan tool yang terdaftar"));
        assert!(sys_content.contains("header singkat"));
        assert!(sys_content.contains("Prot, Fat, Carb"));
        assert!(!sys_content.contains("INJECTED"));
        assert_eq!(payload["tools"].as_array().unwrap().len(), 25);
        assert_eq!(payload["tool_choice"], "auto");

        let payload_no_tools = build_openrouter_payload(&msgs, DEFAULT_MODEL_ID, &[]);
        assert!(payload_no_tools.get("tools").is_none());
    }

    #[test]
    fn base_url_validator_blocks_plain_http_remote() {
        assert_eq!(
            validate_base_url("https://openrouter.ai/api/v1/").unwrap(),
            "https://openrouter.ai/api/v1"
        );
        assert_eq!(
            validate_base_url("http://127.0.0.1:8080/v1").unwrap(),
            "http://127.0.0.1:8080/v1"
        );
        assert!(validate_base_url("http://example.com/v1").is_err());
    }

    #[test]
    fn local_loopback_http_client_sends_headers_and_handles_200_and_401() {
        let dir = temp_test_dir("loopback");
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = listener.local_addr().unwrap();
        let base_url = format!("http://{addr}/api/v1");

        set_password_in_dir(&dir, None, "pass1234").unwrap();
        save_config_in_dir(&dir, "pass1234", "sk-test-local-key", DEFAULT_MODEL_ID, Some(&base_url))
            .unwrap();

        let srv = std::thread::spawn(move || {
            for idx in 0..2 {
                let (mut stream, _) = listener.accept().unwrap();
                let req_text = read_full_http_request(&mut stream);
                let req_lower = req_text.to_ascii_lowercase();
                assert!(req_text.starts_with("POST /api/v1/chat/completions HTTP/1."));
                assert!(req_lower.contains("authorization: bearer sk-test-local-key"));
                assert!(req_lower.contains("x-title: nutrisurvey-m1"));
                let (status, json_body) = if idx == 0 {
                    (
                        "200 OK",
                        r#"{"model":"deepseek/deepseek-v4.1-flash","choices":[{"message":{"content":"Asupan energi 1850 kcal sudah baik."}}]}"#,
                    )
                } else {
                    ("401 Unauthorized", r#"{"error":{"message":"Invalid key"}}"#)
                };
                let resp = format!(
                    "HTTP/1.1 {status}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                    json_body.len(),
                    json_body
                );
                let _ = stream.write_all(resp.as_bytes());
            }
        });

        tauri::async_runtime::block_on(async {
            let reply = chat_openrouter_in_dir(
                &dir,
                vec![AiChatMessage {
                    role: "user".to_string(),
                    content: "Cek menu".to_string(),
                }],
                |_, _, _, _| "{}".to_string(),
            )
            .await
            .expect("200 OK reply");
            assert_eq!(reply.model, "deepseek/deepseek-v4.1-flash");
            assert!(reply.reply_text.contains("1850 kcal"));
            assert!(reply.tool_logs.is_empty());
            assert!(reply.pending_actions.is_empty());

            let err = test_connection_in_dir(&dir, "pass1234", None, None)
                .await
                .unwrap_err();
            assert!(err.contains("HTTP 401"), "unexpected error: {err}");
        });
        srv.join().unwrap();
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn agentic_loop_executes_read_tools_stages_mutations_and_caps_iterations() {
        use crate::ai_tools::{AiPendingAction, AiProposedFoodItem, AiToolLog};

        // Case A: search_food_db -> propose_insert_foods -> final reply
        let dir_a = temp_test_dir("agent_flow");
        let listener_a = TcpListener::bind("127.0.0.1:0").unwrap();
        let base_a = format!("http://{}/api/v1", listener_a.local_addr().unwrap());
        set_password_in_dir(&dir_a, None, "pass1234").unwrap();
        save_config_in_dir(&dir_a, "pass1234", "sk-test-agent", DEFAULT_MODEL_ID, Some(&base_a)).unwrap();

        let srv_a = std::thread::spawn(move || {
            for step in 0..3 {
                let (mut stream, _) = listener_a.accept().unwrap();
                let req_text = read_full_http_request(&mut stream);
                let body_start = req_text.find("\r\n\r\n").map(|i| i + 4).unwrap_or(0);
                let req_json: serde_json::Value =
                    serde_json::from_str(&req_text[body_start..]).unwrap_or(serde_json::Value::Null);
                let msgs = req_json["messages"].as_array().unwrap();
                let json_body = match step {
                    0 => {
                        assert!(req_json["tools"].as_array().is_some_and(|t| t.len() == 25));
                        r#"{"model":"deepseek/deepseek-v4.1-flash","choices":[{"message":{"content":null,"tool_calls":[{"id":"call_search","type":"function","function":{"name":"search_food_db","arguments":"{\"query\":\"apple\"}"}}]}}]}"#.to_string()
                    }
                    1 => {
                        let last = msgs.last().unwrap();
                        assert_eq!(last["role"], "tool");
                        assert_eq!(last["tool_call_id"], "call_search");
                        assert!(last["content"].as_str().unwrap().contains("Apple, fresh"));
                        r#"{"model":"deepseek/deepseek-v4.1-flash","choices":[{"message":{"content":"","tool_calls":[{"id":"call_ins","type":"function","function":{"name":"propose_insert_foods","arguments":"{\"items\":[{\"food_name\":\"Apple, fresh\",\"amount_g\":150}]}"}}]}}]}"#.to_string()
                    }
                    _ => {
                        let last = msgs.last().unwrap();
                        assert_eq!(last["role"], "tool");
                        assert!(last["content"].as_str().unwrap().contains("staged_for_user_confirmation"));
                        r#"{"model":"deepseek/deepseek-v4.1-flash","choices":[{"message":{"content":"Usulan **Apple, fresh (150 g)** siap diterapkan."}}]}"#.to_string()
                    }
                };
                let resp = format!(
                    "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                    json_body.len(),
                    json_body
                );
                let _ = stream.write_all(resp.as_bytes());
            }
        });

        tauri::async_runtime::block_on(async {
            let mut events = Vec::new();
            let reply = chat_openrouter_in_dir_with_progress(
                &dir_a,
                vec![AiChatMessage {
                    role: "user".to_string(),
                    content: "Tambahkan apel 150 g".to_string(),
                }],
                |name, args, logs, pending| match name {
                    "search_food_db" => {
                        assert_eq!(args["query"], "apple");
                        logs.push(AiToolLog {
                            tool: "search_food_db".to_string(),
                            label: "Mencari \"apple\" di database (1 hasil)".to_string(),
                            detail: "Apple, fresh".to_string(),
                        });
                        serde_json::json!({"status":"ok","foods":[{"code":"F101","name":"Apple, fresh"}]}).to_string()
                    }
                    "propose_insert_foods" => {
                        pending.push(AiPendingAction::InsertFoods {
                            items: vec![AiProposedFoodItem {
                                code: "F101".to_string(),
                                food_name: "Apple, fresh".to_string(),
                                amount_g: 150.0,
                                meal_heading: None,
                            }],
                        });
                        serde_json::json!({"status":"staged_for_user_confirmation"}).to_string()
                    }
                    _ => serde_json::json!({"status":"error"}).to_string(),
                },
                |ev| events.push(ev),
            )
            .await
            .expect("agent flow reply");
            assert!(reply.reply_text.contains("Apple, fresh (150 g)"));
            assert_eq!(reply.tool_logs.len(), 1);
            assert_eq!(reply.pending_actions.len(), 1);
            assert!(events.iter().any(|e| e.stage == "tool" && e.message.contains("search_food_db") && e.message.contains("apple")));
            assert!(events.iter().any(|e| e.stage == "tool" && e.message.contains("propose_insert_foods") && e.message.contains("Apple, fresh")));
        });
        srv_a.join().unwrap();
        let _ = fs::remove_dir_all(&dir_a);

        // Case B: Max 5 iterations cap + final tool-less summary request (6th HTTP request)
        let dir_b = temp_test_dir("agent_cap");
        let listener_b = TcpListener::bind("127.0.0.1:0").unwrap();
        let base_b = format!("http://{}/api/v1", listener_b.local_addr().unwrap());
        set_password_in_dir(&dir_b, None, "pass1234").unwrap();
        save_config_in_dir(&dir_b, "pass1234", "sk-test-cap", DEFAULT_MODEL_ID, Some(&base_b)).unwrap();

        let srv_b = std::thread::spawn(move || {
            for idx in 0..=MAX_AGENT_ITERATIONS {
                let (mut stream, _) = listener_b.accept().unwrap();
                let req_text = read_full_http_request(&mut stream);
                let body_start = req_text.find("\r\n\r\n").map(|i| i + 4).unwrap_or(0);
                let req_json: serde_json::Value =
                    serde_json::from_str(&req_text[body_start..]).unwrap_or(serde_json::Value::Null);
                let json_body = if idx < MAX_AGENT_ITERATIONS {
                    assert!(req_json.get("tools").is_some());
                    format!(
                        r#"{{"model":"deepseek/deepseek-v4.1-flash","choices":[{{"message":{{"content":null,"tool_calls":[{{"id":"loop_{idx}","type":"function","function":{{"name":"get_worksheet_state","arguments":"{{}}"}}}}]}}}}]}}"#
                    )
                } else {
                    assert!(req_json.get("tools").is_none(), "final summary pass must strip tools");
                    r#"{"model":"deepseek/deepseek-v4.1-flash","choices":[{"message":{"content":"Ringkasan akhir setelah batas iterasi."}}]}"#.to_string()
                };
                let resp = format!(
                    "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                    json_body.len(),
                    json_body
                );
                let _ = stream.write_all(resp.as_bytes());
            }
        });

        tauri::async_runtime::block_on(async {
            let reply = chat_openrouter_in_dir(
                &dir_b,
                vec![AiChatMessage {
                    role: "user".to_string(),
                    content: "Cek terus".to_string(),
                }],
                |name, _, logs, _| {
                    logs.push(AiToolLog {
                        tool: name.to_string(),
                        label: "Baca".to_string(),
                        detail: "ok".to_string(),
                    });
                    "{}".to_string()
                },
            )
            .await
            .expect("capped agent reply");
            assert_eq!(reply.tool_logs.len(), MAX_AGENT_ITERATIONS);
            assert!(reply.reply_text.contains("Ringkasan akhir"));
        });
        srv_b.join().unwrap();
        let _ = fs::remove_dir_all(&dir_b);
    }

    #[test]
    fn extract_reply_content_and_reasoning_model_test_connection() {
        let v_str = serde_json::json!({ "choices": [{ "message": { "content": "Halo" } }] });
        assert_eq!(extract_reply_content(&v_str, false).as_deref(), Some("Halo"));

        let v_parts = serde_json::json!({
            "choices": [{ "message": { "content": [{ "type": "text", "text": "Bagian 1" }, { "type": "text", "text": "Bagian 2" }] } }]
        });
        assert_eq!(extract_reply_content(&v_parts, false).as_deref(), Some("Bagian 1\nBagian 2"));

        let v_reason = serde_json::json!({
            "choices": [{ "message": { "content": "", "reasoning": "Thinking step OK" } }]
        });
        assert_eq!(extract_reply_content(&v_reason, false), None);
        assert_eq!(extract_reply_content(&v_reason, true).as_deref(), Some("Thinking step OK"));

        let v_details = serde_json::json!({
            "choices": [{ "message": { "content": null, "reasoning_details": [{ "summary": "Detail ringkas" }] } }]
        });
        assert_eq!(extract_reply_content(&v_details, true).as_deref(), Some("Detail ringkas"));

        // End-to-end test_connection_in_dir against reasoning-only reply & HTTP 200 JSON error
        let dir = temp_test_dir("reasoning_test");
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = listener.local_addr().unwrap();
        let base_url = format!("http://{addr}/api/v1");
        set_password_in_dir(&dir, None, "pass1234").unwrap();
        save_config_in_dir(&dir, "pass1234", "sk-test-reason", DEFAULT_MODEL_ID, Some(&base_url)).unwrap();

        let srv = std::thread::spawn(move || {
            for idx in 0..2 {
                let (mut stream, _) = listener.accept().unwrap();
                let req_text = read_full_http_request(&mut stream);
                let body_start = req_text.find("\r\n\r\n").map(|i| i + 4).unwrap_or(0);
                let req_json: serde_json::Value =
                    serde_json::from_str(&req_text[body_start..]).unwrap_or(serde_json::Value::Null);
                assert!(req_json["max_tokens"].as_u64().unwrap_or(0) >= 64);

                let json_body = if idx == 0 {
                    r#"{"model":"deepseek/deepseek-v4.1-flash","choices":[{"message":{"content":"","reasoning":"Analyzing prompt..."}}]}"#
                } else {
                    r#"{"error":{"message":"Provider overloaded"}}"#
                };
                let resp = format!(
                    "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                    json_body.len(),
                    json_body
                );
                let _ = stream.write_all(resp.as_bytes());
            }
        });

        tauri::async_runtime::block_on(async {
            let res = test_connection_in_dir(&dir, "pass1234", None, None).await.expect("reasoning reply must succeed");
            assert!(res.ok);
            assert!(res.message.contains("Koneksi berhasil! Terhubung ke OpenRouter"));
            assert!(res.message.contains("deepseek/deepseek-v4.1-flash"));

            let err = test_connection_in_dir(&dir, "pass1234", None, None).await.unwrap_err();
            assert!(err.contains("HTTP 200") && err.contains("Provider overloaded"), "got: {err}");
        });
        srv.join().unwrap();
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn api_key_is_dpapi_encrypted_on_windows_and_legacy_plaintext_loads() {
        let dir = temp_test_dir("dpapi_compat");
        let secret = "test-openrouter-key-a";
        set_password_in_dir(&dir, None, "pass1234").unwrap();
        save_config_in_dir(&dir, "pass1234", secret, DEFAULT_MODEL_ID, None).unwrap();

        let disk_raw = fs::read_to_string(config_path(&dir)).unwrap();
        #[cfg(target_os = "windows")]
        {
            assert!(disk_raw.contains(DPAPI_PREFIX), "expected DPAPI prefix on Windows disk config");
            assert!(!disk_raw.contains(secret), "plaintext API key must not appear on Windows disk");
        }
        let unlocked = unlock_config_in_dir(&dir, "pass1234").unwrap();
        assert_eq!(unlocked.api_key, secret);

        // Legacy plaintext ai_config.json compatibility
        let legacy_json = serde_json::json!({
            "passwordHash": hash_password("legacy99").unwrap(),
            "apiKey": "legacy-plaintext-key-val",
            "modelId": DEFAULT_MODEL_ID,
            "baseUrl": DEFAULT_BASE_URL
        });
        fs::write(config_path(&dir), serde_json::to_vec_pretty(&legacy_json).unwrap()).unwrap();
        let legacy_unlocked = unlock_config_in_dir(&dir, "legacy99").unwrap();
        assert_eq!(legacy_unlocked.api_key, "legacy-plaintext-key-val");

        // Changing password / saving upgrades legacy plaintext to DPAPI on Windows
        set_password_in_dir(&dir, Some("legacy99"), "upgraded99").unwrap();
        let upgraded_raw = fs::read_to_string(config_path(&dir)).unwrap();
        #[cfg(target_os = "windows")]
        {
            assert!(upgraded_raw.contains(DPAPI_PREFIX));
            assert!(!upgraded_raw.contains("legacy-plaintext-key-val"));
        }
        let upgraded_unlocked = unlock_config_in_dir(&dir, "upgraded99").unwrap();
        assert_eq!(upgraded_unlocked.api_key, "legacy-plaintext-key-val");

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn autocorrects_when_llm_claims_apply_button_without_tool_call() {
        use crate::ai_tools::AiPendingAction;

        let dir = temp_test_dir("autocorrect_apply");
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let base_url = format!("http://{}/api/v1", listener.local_addr().unwrap());
        set_password_in_dir(&dir, None, "pass1234").unwrap();
        save_config_in_dir(&dir, "pass1234", "sk-test-guard", DEFAULT_MODEL_ID, Some(&base_url)).unwrap();

        let srv = std::thread::spawn(move || {
            for step in 0..3 {
                let (mut stream, _) = listener.accept().unwrap();
                let req_text = read_full_http_request(&mut stream);
                let body_start = req_text.find("\r\n\r\n").map(|i| i + 4).unwrap_or(0);
                let req_json: serde_json::Value =
                    serde_json::from_str(&req_text[body_start..]).unwrap_or(serde_json::Value::Null);
                let msgs = req_json["messages"].as_array().unwrap();
                let json_body = match step {
                    0 => {
                        // Step 0: LLM forgets to call tool and writes "**Aksi tertunda:** ... tekan **Terapkan**"
                        r#"{"model":"deepseek/deepseek-v4.1-flash","choices":[{"message":{"content":"**Aksi tertunda:** Buka Record Info — silakan tekan **Terapkan**."}}]}"#.to_string()
                    }
                    1 => {
                        // Step 1: receives [SYSTEM CHECK] prompt and emits real propose_edit_action tool call
                        let last = msgs.last().unwrap()["content"].as_str().unwrap_or("");
                        assert!(last.contains("[SYSTEM CHECK]"));
                        r#"{"model":"deepseek/deepseek-v4.1-flash","choices":[{"message":{"content":null,"tool_calls":[{"id":"call_rec","type":"function","function":{"name":"propose_edit_action","arguments":"{\"action\":\"open_record_info\",\"record_info_text\":\"BREAKFAST=SARAPAN\"}"}}]}}]}"#.to_string()
                    }
                    _ => {
                        let last = msgs.last().unwrap();
                        assert_eq!(last["role"], "tool");
                        assert!(last["content"].as_str().unwrap().contains("staged_for_user_confirmation"));
                        r#"{"model":"deepseek/deepseek-v4.1-flash","choices":[{"message":{"content":"Silakan tekan Terapkan untuk mengisi Record Info."}}]}"#.to_string()
                    }
                };
                let resp = format!(
                    "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                    json_body.len(),
                    json_body
                );
                let _ = stream.write_all(resp.as_bytes());
            }
        });

        tauri::async_runtime::block_on(async {
            let reply = chat_openrouter_in_dir(
                &dir,
                vec![AiChatMessage {
                    role: "user".to_string(),
                    content: "Simpan pemetaan header ke Record Info".to_string(),
                }],
                |name, args, _, pending| {
                    assert_eq!(name, "propose_edit_action");
                    pending.push(AiPendingAction::EditAction {
                        action: "open_record_info".to_string(),
                        record_info_text: args["record_info_text"].as_str().map(String::from),
                    });
                    serde_json::json!({"status": "staged_for_user_confirmation"}).to_string()
                },
            )
            .await
            .expect("autocorrected reply");
            assert_eq!(reply.pending_actions.len(), 1);
            assert!(matches!(
                &reply.pending_actions[0],
                AiPendingAction::EditAction { action, record_info_text: Some(txt) }
                if action == "open_record_info" && txt == "BREAKFAST=SARAPAN"
            ));
        });
        srv.join().unwrap();
        let _ = fs::remove_dir_all(&dir);
    }
}
