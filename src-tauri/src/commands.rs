//! Phase 2 des commandes vocales : classification d'intention par LLM vers
//! deux allowlists fermées — vues de l'application (navigation interne) et
//! actions du jeu Star Citizen via `TriggerGameAction`. Le LLM propose, le
//! Rust dispose : chaque intention est re-validée contre les allowlists
//! fixes ci-dessous et contre le seuil de confiance avant toute exécution.

use serde_json::Value;

/// Actions du jeu autorisées : snapshot officiel `actions.toml` du plugin
/// `cig-oss/sc-stardeck-plugin` (193 actions, catégories du jeu). Le jeu reste
/// l’autorité à l’exécution : un id refusé remonte `TRIGGER_UNKNOWN_ACTION` sans
/// effet de bord. Inclut les 4 actions destructrices marquées `hold_to_confirm`
/// par CIG (v_self_destruct, v_eject, v_emergency_exit, v_jettison_volatile_cargo) :
/// décision explicite de l’utilisateur, assumée — le seuil de confiance LLM est la
/// seule garantie. Fixes côté Rust : le LLM ne peut pas en inventer.
/// (id, label affiché, catégorie française pour le prompt).
pub const GAME_ACTIONS: &[(&str, &str, &str)] = &[
    ("v_lights", "lumières (bascule)", "Lumières"),
    ("v_lights_off", "extinction des lumières", "Lumières"),
    ("v_lights_on", "allumage des lumières", "Lumières"),
    ("mobiglas", "MobiGlas", "Joueur"),
    ("toggleEquipHelmet", "casque (équiper/ranger)", "Joueur"),
    ("toggle_flashlight", "lampe torche", "Joueur"),
    ("v_starmap", "carte stellaire", "Joueur"),
    ("visor_wipe", "nettoyage de la visière", "Joueur"),
    ("pc_pit_inventory", "inventaire", "Joueur"),
    ("emote_agree", "emote : d’accord", "Emotes"),
    ("emote_angry", "emote : en colère", "Emotes"),
    ("emote_atease", "emote : repos", "Emotes"),
    ("emote_attention", "emote : attention", "Emotes"),
    ("emote_blah", "emote : blah", "Emotes"),
    ("emote_bored", "emote : ennuyé", "Emotes"),
    ("emote_bow", "emote : salut", "Emotes"),
    ("emote_burp", "emote : burp", "Emotes"),
    ("emote_cheer", "emote : acclamer", "Emotes"),
    ("emote_chicken", "emote : chicken", "Emotes"),
    ("emote_clap", "emote : applaudir", "Emotes"),
    ("emote_come", "emote : viens", "Emotes"),
    ("emote_cry", "emote : pleurer", "Emotes"),
    ("emote_dance", "emote : danser", "Emotes"),
    ("emote_disagree", "emote : pas d’accord", "Emotes"),
    ("emote_failure", "emote : failure", "Emotes"),
    ("emote_flex", "emote : flex", "Emotes"),
    ("emote_flirt", "emote : flirt", "Emotes"),
    ("emote_gasp", "emote : gasp", "Emotes"),
    ("emote_gloat", "emote : gloat", "Emotes"),
    ("emote_greet", "emote : greet", "Emotes"),
    ("emote_laugh", "emote : rire", "Emotes"),
    ("emote_launch", "emote : launch", "Emotes"),
    ("emote_point", "emote : pointer", "Emotes"),
    ("emote_rude", "emote : rude", "Emotes"),
    ("emote_salute", "emote : salut militaire", "Emotes"),
    ("emote_sit", "emote : sit", "Emotes"),
    ("emote_sleep", "emote : sleep", "Emotes"),
    ("emote_smell", "emote : smell", "Emotes"),
    ("emote_taunt", "emote : taunt", "Emotes"),
    ("emote_threaten", "emote : threaten", "Emotes"),
    ("emote_wait", "emote : wait", "Emotes"),
    ("emote_wave", "emote : signe de la main", "Emotes"),
    ("emote_whistle", "emote : whistle", "Emotes"),
    ("foip_cyclechannel", "cyclechannel", "Suivi optique"),
    ("foip_pushtotalk", "pushtotalk", "Suivi optique"),
    (
        "foip_pushtotalk_proximity",
        "pushtotalk proximity",
        "Suivi optique",
    ),
    ("foip_viewownplayer", "viewownplayer", "Suivi optique"),
    ("headtrack_enabled", "enabled", "Suivi optique"),
    (
        "headtrack_recenter_device",
        "recenter device",
        "Suivi optique",
    ),
    ("hmd_recenter", "recenter", "Suivi optique"),
    (
        "hmd_theater_mode_toggle",
        "theater mode toggle",
        "Suivi optique",
    ),
    ("hmd_toggle", "toggle", "Suivi optique"),
    (
        "v_close_all_doors",
        "fermeture de toutes les portes",
        "Siège et vaisseau",
    ),
    (
        "v_lock_all_doors",
        "verrouillage de toutes les portes",
        "Siège et vaisseau",
    ),
    (
        "v_lock_all_ports",
        "verrouillage de toutes les soutes",
        "Siège et vaisseau",
    ),
    (
        "v_open_all_doors",
        "ouverture de toutes les portes",
        "Siège et vaisseau",
    ),
    (
        "v_toggle_all_doorlocks",
        "bascule des verrous de portes",
        "Siège et vaisseau",
    ),
    (
        "v_toggle_all_doors",
        "bascule de toutes les portes",
        "Siège et vaisseau",
    ),
    (
        "v_toggle_all_portlocks",
        "bascule des verrous de soutes",
        "Siège et vaisseau",
    ),
    (
        "v_unlock_all_doors",
        "déverrouillage de toutes les portes",
        "Siège et vaisseau",
    ),
    (
        "v_unlock_all_ports",
        "déverrouillage de toutes les soutes",
        "Siège et vaisseau",
    ),
    ("v_eject", "ÉJECTION du siège", "Siège et vaisseau"),
    (
        "v_emergency_exit",
        "sortie d’urgence du siège",
        "Siège et vaisseau",
    ),
    (
        "v_enter_remote_turret_1",
        "enter remote turret 1",
        "Siège et vaisseau",
    ),
    (
        "v_enter_remote_turret_2",
        "enter remote turret 2",
        "Siège et vaisseau",
    ),
    (
        "v_enter_remote_turret_3",
        "enter remote turret 3",
        "Siège et vaisseau",
    ),
    (
        "v_light_amplification_off",
        "light amplification off",
        "Siège et vaisseau",
    ),
    (
        "v_light_amplification_on",
        "light amplification on",
        "Siège et vaisseau",
    ),
    (
        "v_light_amplification_toggle",
        "light amplification toggle",
        "Siège et vaisseau",
    ),
    (
        "v_operator_mode_cycle_back",
        "operator mode cycle back",
        "Siège et vaisseau",
    ),
    (
        "v_operator_mode_cycle_forward",
        "operator mode cycle forward",
        "Siège et vaisseau",
    ),
    ("v_set_flight_mode", "set flight mode", "Siège et vaisseau"),
    ("v_set_guns_mode", "set guns mode", "Siège et vaisseau"),
    ("v_set_mining_mode", "set mining mode", "Siège et vaisseau"),
    (
        "v_set_quantum_mode",
        "set quantum mode",
        "Siège et vaisseau",
    ),
    ("v_set_refuel_mode", "set refuel mode", "Siège et vaisseau"),
    (
        "v_set_salvage_mode",
        "set salvage mode",
        "Siège et vaisseau",
    ),
    ("v_set_scan_mode", "set scan mode", "Siège et vaisseau"),
    ("v_toggle_docking_request", "docking request", "Amarrage"),
    ("v_flightready", "flightready", "Vaisseau (général)"),
    (
        "v_self_destruct",
        "AUTODESTRUCTION du vaisseau",
        "Vaisseau (général)",
    ),
    ("v_toggle_mining_laser_type", "mining laser type", "Minage"),
    (
        "v_mining_use_consumable1",
        "mining use consumable1",
        "Minage",
    ),
    (
        "v_mining_use_consumable2",
        "mining use consumable2",
        "Minage",
    ),
    (
        "v_mining_use_consumable3",
        "mining use consumable3",
        "Minage",
    ),
    (
        "v_mining_use_permanent_modifier",
        "mining use permanent modifier",
        "Minage",
    ),
    (
        "v_jettison_volatile_cargo",
        "largage de la cargaison volatile",
        "Minage",
    ),
    ("v_atc_request", "atc request", "Vol et déplacement"),
    (
        "v_atc_loading_area_request",
        "atc loading area request",
        "Vol et déplacement",
    ),
    (
        "v_toggle_landing_system",
        "train d’atterrissage (bascule)",
        "Vol et déplacement",
    ),
    (
        "v_deploy_landing_system",
        "sortie du train d’atterrissage",
        "Vol et déplacement",
    ),
    (
        "v_retract_landing_system",
        "rentrée du train d’atterrissage",
        "Vol et déplacement",
    ),
    (
        "v_flight_advanced_hud_off",
        "flight advanced hud off",
        "Vol et déplacement",
    ),
    (
        "v_flight_advanced_hud_on",
        "flight advanced hud on",
        "Vol et déplacement",
    ),
    (
        "v_flight_advanced_hud_toggle",
        "flight advanced hud toggle",
        "Vol et déplacement",
    ),
    (
        "v_ifcs_toggle_gforce_safety",
        "ifcs toggle gforce safety",
        "Vol et déplacement",
    ),
    ("v_ifcs_gsafe_on", "ifcs gsafe on", "Vol et déplacement"),
    ("v_ifcs_gsafe_off", "ifcs gsafe off", "Vol et déplacement"),
    (
        "v_ifcs_command_off",
        "ifcs command off",
        "Vol et déplacement",
    ),
    ("v_ifcs_command_on", "ifcs command on", "Vol et déplacement"),
    (
        "v_ifcs_command_toggle",
        "ifcs command toggle",
        "Vol et déplacement",
    ),
    ("v_ifcs_core_off", "ifcs core off", "Vol et déplacement"),
    ("v_ifcs_core_on", "ifcs core on", "Vol et déplacement"),
    (
        "v_ifcs_core_toggle",
        "ifcs core toggle",
        "Vol et déplacement",
    ),
    (
        "v_ifcs_gravity_compensation_off",
        "ifcs gravity compensation off",
        "Vol et déplacement",
    ),
    (
        "v_ifcs_gravity_compensation_on",
        "ifcs gravity compensation on",
        "Vol et déplacement",
    ),
    (
        "v_ifcs_gravity_compensation_toggle",
        "ifcs gravity compensation toggle",
        "Vol et déplacement",
    ),
    (
        "v_ifcs_proximity_assist_off",
        "ifcs proximity assist off",
        "Vol et déplacement",
    ),
    (
        "v_ifcs_proximity_assist_on",
        "ifcs proximity assist on",
        "Vol et déplacement",
    ),
    (
        "v_ifcs_proximity_assist_toggle",
        "ifcs proximity assist toggle",
        "Vol et déplacement",
    ),
    (
        "v_ifcs_reset_gmeter_max",
        "réinitialisation du G-meter",
        "Vol et déplacement",
    ),
    (
        "v_ifcs_speed_limiter_off",
        "ifcs speed limiter off",
        "Vol et déplacement",
    ),
    (
        "v_ifcs_speed_limiter_on",
        "ifcs speed limiter on",
        "Vol et déplacement",
    ),
    (
        "v_ifcs_speed_limiter_toggle",
        "ifcs speed limiter toggle",
        "Vol et déplacement",
    ),
    (
        "v_ifcs_speed_limiter_down",
        "ifcs speed limiter down",
        "Vol et déplacement",
    ),
    (
        "v_ifcs_speed_limiter_up",
        "ifcs speed limiter up",
        "Vol et déplacement",
    ),
    (
        "v_ifcs_stability_off",
        "ifcs stability off",
        "Vol et déplacement",
    ),
    (
        "v_ifcs_stability_on",
        "ifcs stability on",
        "Vol et déplacement",
    ),
    (
        "v_ifcs_stability_toggle",
        "ifcs stability toggle",
        "Vol et déplacement",
    ),
    ("v_ifcs_toggle_esp", "ifcs toggle esp", "Vol et déplacement"),
    (
        "v_ifcs_vector_decoupling_off",
        "ifcs vector decoupling off",
        "Vol et déplacement",
    ),
    (
        "v_ifcs_vector_decoupling_on",
        "ifcs vector decoupling on",
        "Vol et déplacement",
    ),
    (
        "v_ifcs_vector_decoupling_toggle",
        "ifcs vector decoupling toggle",
        "Vol et déplacement",
    ),
    (
        "v_ifcs_wind_compensation_off",
        "ifcs wind compensation off",
        "Vol et déplacement",
    ),
    (
        "v_ifcs_wind_compensation_on",
        "ifcs wind compensation on",
        "Vol et déplacement",
    ),
    (
        "v_ifcs_wind_compensation_toggle",
        "ifcs wind compensation toggle",
        "Vol et déplacement",
    ),
    (
        "v_ifcs_throttle_swap_mode",
        "ifcs throttle swap mode",
        "Vol et déplacement",
    ),
    (
        "v_ifcs_throttle_set_sticky",
        "ifcs throttle set sticky",
        "Vol et déplacement",
    ),
    (
        "v_ifcs_throttle_set_normal",
        "ifcs throttle set normal",
        "Vol et déplacement",
    ),
    (
        "v_master_mode_cycle",
        "master mode cycle",
        "Vol et déplacement",
    ),
    (
        "v_master_mode_set_nav",
        "master mode set nav",
        "Vol et déplacement",
    ),
    (
        "v_master_mode_set_scm",
        "mode de vol SCM",
        "Vol et déplacement",
    ),
    ("v_transform_cycle", "transform cycle", "Vol et déplacement"),
    (
        "v_transform_deploy",
        "transform deploy",
        "Vol et déplacement",
    ),
    (
        "v_transform_retract",
        "transform retract",
        "Vol et déplacement",
    ),
    ("v_vtol_off", "vtol off", "Vol et déplacement"),
    ("v_vtol_on", "vtol on", "Vol et déplacement"),
    ("v_vtol_toggle", "vtol toggle", "Vol et déplacement"),
    ("v_power_set_off", "power set off", "Énergie"),
    ("v_power_set_on", "power set on", "Énergie"),
    (
        "v_power_set_shields_off",
        "power set shields off",
        "Énergie",
    ),
    ("v_power_set_shields_on", "power set shields on", "Énergie"),
    (
        "v_power_set_thrusters_off",
        "power set thrusters off",
        "Énergie",
    ),
    (
        "v_power_set_thrusters_on",
        "power set thrusters on",
        "Énergie",
    ),
    (
        "v_power_set_weapons_off",
        "power set weapons off",
        "Énergie",
    ),
    ("v_power_set_weapons_on", "power set weapons on", "Énergie"),
    ("v_power_toggle", "power toggle", "Énergie"),
    ("v_power_toggle_shields", "power toggle shields", "Énergie"),
    (
        "v_power_toggle_thrusters",
        "power toggle thrusters",
        "Énergie",
    ),
    ("v_power_toggle_weapons", "power toggle weapons", "Énergie"),
    (
        "v_toggle_qdrive_engagement",
        "qdrive engagement",
        "Quantique",
    ),
    ("v_invoke_ping", "ping", "Radar"),
    (
        "v_salvage_toggle_gimbal_mode",
        "salvage toggle gimbal mode",
        "Récupération",
    ),
    (
        "v_salvage_reset_gimbal",
        "salvage reset gimbal",
        "Récupération",
    ),
    (
        "v_salvage_increase_beam_spacing",
        "salvage increase beam spacing",
        "Récupération",
    ),
    (
        "v_salvage_decrease_beam_spacing",
        "salvage decrease beam spacing",
        "Récupération",
    ),
    (
        "v_salvage_toggle_beam_spacing_axis",
        "salvage toggle beam spacing axis",
        "Récupération",
    ),
    (
        "v_salvage_focus_all_heads",
        "salvage focus all heads",
        "Récupération",
    ),
    ("v_salvage_focus_left", "salvage focus left", "Récupération"),
    (
        "v_salvage_focus_right",
        "salvage focus right",
        "Récupération",
    ),
    (
        "v_salvage_focus_fracture",
        "salvage focus fracture",
        "Récupération",
    ),
    (
        "v_salvage_focus_disintegrate",
        "salvage focus disintegrate",
        "Récupération",
    ),
    (
        "v_salvage_cycle_modifiers_focused",
        "salvage cycle modifiers focused",
        "Récupération",
    ),
    (
        "v_salvage_cycle_modifiers_left",
        "salvage cycle modifiers left",
        "Récupération",
    ),
    (
        "v_salvage_cycle_modifiers_right",
        "salvage cycle modifiers right",
        "Récupération",
    ),
    (
        "v_salvage_cycle_modifiers_structural",
        "salvage cycle modifiers structural",
        "Récupération",
    ),
    (
        "tractor_beam_vehicle_increase_distance",
        "tractor beam vehicle increase distance",
        "Récupération",
    ),
    (
        "tractor_beam_vehicle_decrease_distance",
        "tractor beam vehicle decrease distance",
        "Récupération",
    ),
    (
        "v_scanning_trigger_scan",
        "scanning trigger scan",
        "Scanning",
    ),
    ("v_inc_scan_focus_level", "inc scan focus level", "Scanning"),
    ("v_dec_scan_focus_level", "dec scan focus level", "Scanning"),
    ("v_target_hail", "target hail", "Contact et ciblage"),
    (
        "v_weapon_gimbals_state_set_locked",
        "weapon gimbals state set locked",
        "Armes",
    ),
    (
        "v_weapon_gimbals_state_set_unlocked",
        "weapon gimbals state set unlocked",
        "Armes",
    ),
    (
        "v_weapon_gimbals_state_toggle",
        "weapon gimbals state toggle",
        "Armes",
    ),
    (
        "v_weapon_pip_combination_type_set_combined_weapon_group",
        "weapon pip combination type set combined weapon group",
        "Armes",
    ),
    (
        "v_weapon_pip_combination_type_set_single",
        "weapon pip combination type set single",
        "Armes",
    ),
    (
        "v_weapon_pip_combination_type_toggle",
        "weapon pip combination type toggle",
        "Armes",
    ),
    ("v_weapon_pip_fade_off", "weapon pip fade off", "Armes"),
    ("v_weapon_pip_fade_on", "weapon pip fade on", "Armes"),
    (
        "v_weapon_pip_fade_toggle",
        "weapon pip fade toggle",
        "Armes",
    ),
    (
        "v_weapon_pip_prec_line_off",
        "weapon pip prec line off",
        "Armes",
    ),
    (
        "v_weapon_pip_prec_line_on",
        "weapon pip prec line on",
        "Armes",
    ),
    (
        "v_weapon_pip_prec_line_toggle",
        "weapon pip prec line toggle",
        "Armes",
    ),
    ("v_weapon_pip_set_lag", "weapon pip set lag", "Armes"),
    ("v_weapon_pip_set_lead", "weapon pip set lead", "Armes"),
    (
        "v_weapon_pip_toggle_lead_lag",
        "weapon pip toggle lead lag",
        "Armes",
    ),
    (
        "v_weapon_staggered_fire_off",
        "weapon staggered fire off",
        "Armes",
    ),
    (
        "v_weapon_staggered_fire_on",
        "weapon staggered fire on",
        "Armes",
    ),
    (
        "v_weapon_staggered_fire_toggle",
        "weapon staggered fire toggle",
        "Armes",
    ),
    ("v_weapon_ui_scale_off", "weapon ui scale off", "Armes"),
    ("v_weapon_ui_scale_on", "weapon ui scale on", "Armes"),
    (
        "v_weapon_ui_scale_toggle",
        "weapon ui scale toggle",
        "Armes",
    ),
];

/// Vues de l'application sélectionnables à la voix : les ids de
/// `NAVIGATION` dans `src/state/navigation.ts` (hors « auto »).
pub const VIEW_IDS: &[(&str, &str)] = &[
    ("status", "Connexion"),
    ("actor", "À pied"),
    ("quantum", "Navigation quantique"),
    ("pilot", "Scanning"),
    ("combat", "Combat"),
    ("settings", "Réglages"),
];

/// Intention brute renvoyée par le LLM, avant validation.
#[derive(Debug, Clone, PartialEq)]
pub struct Intent {
    pub action: String,
    pub confidence: f64,
}

/// Commande validée, prête à exécuter.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum VoiceCommand {
    Navigate(&'static str),
    GameAction(&'static str),
}

/// Libellé lisible d'une commande validée (statuts UI et feedback TTS).
pub fn describe(command: &VoiceCommand) -> String {
    match command {
        VoiceCommand::Navigate(view) => {
            let label = VIEW_IDS
                .iter()
                .find(|(id, _)| *id == *view)
                .map(|(_, label)| *label)
                .unwrap_or(view);
            format!("Vue « {label} »")
        }
        VoiceCommand::GameAction(action) => {
            let label = GAME_ACTIONS
                .iter()
                .find(|(id, _, _)| *id == *action)
                .map(|(_, label, _)| *label)
                .unwrap_or(action);
            format!("Action jeu « {label} »")
        }
    }
}

/// System prompt imposé au LLM : sortie JSON strict, actions limitées aux
/// allowlists. Le prompt informe, la validation Rust décide.
pub fn build_system_prompt() -> String {
    let views = VIEW_IDS
        .iter()
        .map(|(id, label)| format!("- {id} : vue {label}"))
        .collect::<Vec<_>>()
        .join("\n");
    let games = {
        // Groupé par catégorie pour aider le LLM à s'y retrouver dans les
        // 193 actions du snapshot StarDeck.
        let mut lines: Vec<String> = Vec::new();
        let mut current = "";
        for (id, label, category) in GAME_ACTIONS {
            if *category != current {
                current = category;
                lines.push(format!("[{category}]"));
            }
            lines.push(format!("- {id} : {label}"));
        }
        lines.join("\n")
    };
    format!(
        "Tu es le contrôle vocal de SC Monitoring, application de télémétrie pour le jeu Star Citizen.\n\
         L'utilisateur dicte une commande vocale (transcription brute, possiblement imparfaite).\n\
         Choisis UNE action parmi la liste autorisée, ou \"none\" si rien ne correspond.\n\
         Réponds UNIQUEMENT avec un objet JSON valide, sans texte autour, de la forme :\n\
         {{\"action\": \"<identifiant>\", \"confidence\": <nombre entre 0 et 1>}}\n\
         \"confidence\" reflète ta certitude que la commande correspond à cette action.\n\
         Vues de l'application autorisées :\n{views}\n\
         Actions du jeu autorisées :\n{games}\n\
         Toute autre action (autre application, système d'exploitation, action absente des listes) est interdite : réponds \"none\"."
    )
}

/// Extrait l'intention du corps de réponse `POST /v1/chat/completions`.
/// Parsing défensif : le contenu du message est une chaîne JSON (parfois
/// entourée de balises markdown malgré la consigne).
pub fn parse_chat_intent(body: &Value) -> Result<Intent, String> {
    let content = body
        .get("choices")
        .and_then(Value::as_array)
        .and_then(|choices| choices.first())
        .and_then(|choice| choice.get("message"))
        .and_then(|message| message.get("content"))
        .and_then(Value::as_str)
        .ok_or_else(|| "LLM_INTENT_INVALID".to_string())?;
    parse_intent_json(content)
}

/// Parse le JSON d'intention lui-même (champ `content` du message).
pub fn parse_intent_json(content: &str) -> Result<Intent, String> {
    let trimmed = content.trim();
    let without_open_fence = trimmed
        .strip_prefix("```json")
        .or_else(|| trimmed.strip_prefix("```"))
        .unwrap_or(trimmed)
        .trim();
    let json_text = without_open_fence
        .strip_suffix("```")
        .unwrap_or(without_open_fence)
        .trim();
    let value: Value =
        serde_json::from_str(json_text).map_err(|_| "LLM_INTENT_INVALID".to_string())?;
    let action = value
        .get("action")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|action| !action.is_empty() && action.len() <= 64)
        .ok_or_else(|| "LLM_INTENT_INVALID".to_string())?;
    let confidence = value
        .get("confidence")
        .and_then(Value::as_f64)
        .filter(|confidence| confidence.is_finite() && (0.0..=1.0).contains(confidence))
        .ok_or_else(|| "LLM_INTENT_INVALID".to_string())?;
    Ok(Intent {
        action: action.to_string(),
        confidence,
    })
}

/// Valide l'intention contre le seuil de confiance puis les allowlists.
/// Renvoie le code d'erreur stable affiché dans l'UI sinon.
pub fn resolve_command(intent: &Intent, threshold: f64) -> Result<VoiceCommand, String> {
    if intent.action == "none" {
        return Err("VOICE_NO_ACTION_MATCH".to_string());
    }
    if intent.confidence < threshold {
        return Err("VOICE_CONFIDENCE_LOW".to_string());
    }
    if let Some((id, _)) = VIEW_IDS.iter().find(|(id, _)| *id == intent.action) {
        return Ok(VoiceCommand::Navigate(id));
    }
    if let Some((id, _, _)) = GAME_ACTIONS.iter().find(|(id, _, _)| *id == intent.action) {
        return Ok(VoiceCommand::GameAction(id));
    }
    Err("VOICE_ACTION_NOT_ALLOWED".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn chat_body(content: &str) -> Value {
        json!({
            "choices": [
                { "message": { "role": "assistant", "content": content } }
            ]
        })
    }

    #[test]
    fn parses_a_clean_intent() {
        let intent = parse_chat_intent(&chat_body(
            "{\"action\": \"v_lights\", \"confidence\": 0.9}",
        ))
        .expect("intent");
        assert_eq!(intent.action, "v_lights");
        assert_eq!(intent.confidence, 0.9);
    }

    #[test]
    fn parses_an_intent_wrapped_in_markdown_fences() {
        let intent = parse_chat_intent(&chat_body(
            "```json\n{\"action\": \"combat\", \"confidence\": 0.8}\n```",
        ))
        .expect("intent");
        assert_eq!(intent.action, "combat");
    }

    #[test]
    fn rejects_missing_or_malformed_fields() {
        assert_eq!(
            parse_chat_intent(&chat_body("{\"action\": \"v_lights\"}")),
            Err("LLM_INTENT_INVALID".to_string())
        );
        assert_eq!(
            parse_chat_intent(&chat_body("{\"confidence\": 0.5}")),
            Err("LLM_INTENT_INVALID".to_string())
        );
        assert_eq!(
            parse_chat_intent(&chat_body(
                "{\"action\": \"v_lights\", \"confidence\": 1.5}"
            )),
            Err("LLM_INTENT_INVALID".to_string())
        );
        assert_eq!(
            parse_chat_intent(&chat_body("pas du json")),
            Err("LLM_INTENT_INVALID".to_string())
        );
        assert_eq!(
            parse_chat_intent(&json!({ "choices": [] })),
            Err("LLM_INTENT_INVALID".to_string())
        );
    }

    #[test]
    fn resolves_views_and_game_actions_from_the_allowlists() {
        let view = Intent {
            action: "combat".to_string(),
            confidence: 0.9,
        };
        assert_eq!(
            resolve_command(&view, 0.7),
            Ok(VoiceCommand::Navigate("combat"))
        );
        let game = Intent {
            action: "v_lights".to_string(),
            confidence: 0.9,
        };
        assert_eq!(
            resolve_command(&game, 0.7),
            Ok(VoiceCommand::GameAction("v_lights"))
        );
        let doors = Intent {
            action: "v_open_all_doors".to_string(),
            confidence: 0.9,
        };
        assert_eq!(
            resolve_command(&doors, 0.7),
            Ok(VoiceCommand::GameAction("v_open_all_doors"))
        );
    }

    #[test]
    fn rejects_unknown_actions_and_low_confidence() {
        let unknown = Intent {
            action: "self_destruct".to_string(),
            confidence: 0.99,
        };
        assert_eq!(
            resolve_command(&unknown, 0.7),
            Err("VOICE_ACTION_NOT_ALLOWED".to_string())
        );
        let low = Intent {
            action: "v_lights".to_string(),
            confidence: 0.4,
        };
        assert_eq!(
            resolve_command(&low, 0.7),
            Err("VOICE_CONFIDENCE_LOW".to_string())
        );
        let none = Intent {
            action: "none".to_string(),
            confidence: 0.0,
        };
        assert_eq!(
            resolve_command(&none, 0.7),
            Err("VOICE_NO_ACTION_MATCH".to_string())
        );
    }

    #[test]
    fn system_prompt_lists_every_allowlisted_id() {
        let prompt = build_system_prompt();
        for (id, _) in VIEW_IDS {
            assert!(prompt.contains(id), "prompt missing {id}");
        }
        for (id, _, _) in GAME_ACTIONS {
            assert!(prompt.contains(id), "prompt missing {id}");
        }
        assert!(prompt.contains("\"none\""));
    }

    #[test]
    fn game_actions_have_no_duplicate_id() {
        let mut ids: Vec<&str> = GAME_ACTIONS.iter().map(|(id, _, _)| *id).collect();
        ids.sort_unstable();
        ids.dedup();
        assert_eq!(ids.len(), GAME_ACTIONS.len());
    }

    #[test]
    fn describes_commands_with_french_labels() {
        assert_eq!(
            describe(&VoiceCommand::Navigate("combat")),
            "Vue « Combat »"
        );
        assert_eq!(
            describe(&VoiceCommand::GameAction("v_lights")),
            "Action jeu « lumières (bascule) »"
        );
        assert_eq!(
            describe(&VoiceCommand::GameAction("v_open_all_doors")),
            "Action jeu « ouverture de toutes les portes »"
        );
    }
}
