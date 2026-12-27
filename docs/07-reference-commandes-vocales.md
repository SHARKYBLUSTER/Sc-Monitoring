# Référence des commandes vocales — SC Monitoring

Version `1.0.0-beta.1` · Phase 2 des commandes vocales (IA Mistral).

Ce document liste **toutes** les commandes que la voix peut déclencher, par
catégorie, avec une phrase d’exemple pour chacune. Les phrases sont des
exemples : le modèle LLM interprète le langage naturel, une formulation
proche fonctionne aussi. En cas de doute, le retour vocal affiché à l’écran
(qui indique la commande effectivement exécutée) fait foi.

Source des actions jeu : snapshot officiel `actions.toml` du plugin
`cig-oss/sc-stardeck-plugin` (193 actions). Le jeu reste l’autorité à
l’exécution — s’il refuse un identifiant, `TRIGGER_UNKNOWN_ACTION` s’affiche
sans effet de bord.

## Conditions d’utilisation

- **Interrupteur** : « Commandes vocales actives » coché dans Réglages →
  carte « Commandes vocales (IA Mistral) », puis réglages enregistrés.
  Sinon, le push-to-talk ne fait que transcrire.
- **Clé API Mistral** enregistrée (Credential Manager Windows) et valide.
- **Pour les actions du jeu** : option `server.game.telemetry.trigger.actions.enabled = 1`
  activée dans les options Star Citizen, et passphrase telemetry enregistrée
  dans SC Monitoring.
- **Seuil de confiance** : une intention dont la confiance estimée par le LLM
  est sous le seuil (70 % par défaut, réglable) est ignorée — rien ne
  s’exécute et le motif s’affiche (`VOICE_CONFIDENCE_LOW`).

## Navigation dans SC Monitoring

Ces commandes changent la vue affichée dans l’application. Elles ne
nécessitent pas le jeu.

| Vue | Identifiant | Phrase d’exemple |
|---|---|---|
| Connexion | `status` | « Affiche la vue connexion » |
| À pied | `actor` | « Montre la vue à pied » |
| Navigation quantique | `quantum` | « Passe en navigation quantique » |
| Scanning | `pilot` | « Ouvre le scanning » |
| Combat | `combat` | « Passe en vue combat » |
| Réglages | `settings` | « Ouvre les réglages » |

## Actions du jeu Star Citizen

Toutes les actions du snapshot officiel du plugin StarDeck, groupées par
catégorie du jeu. Elles ne fonctionnent que si l’option jeu ci-dessus est
activée. Un refus du jeu s’affiche sans effet de bord.


### Lumières

| Action | Identifiant | Phrase d’exemple |
|---|---|---|
| lumières (bascule) | `v_lights` | « Allume les lumières » |
| extinction des lumières | `v_lights_off` | « Éteins les lumières » |
| allumage des lumières | `v_lights_on` | « Allume les lumières » |

### Joueur

| Action | Identifiant | Phrase d’exemple |
|---|---|---|
| MobiGlas | `mobiglas` | « Ouvre le MobiGlas » |
| casque (équiper/ranger) | `toggleEquipHelmet` | « Déclenche : casque (équiper/ranger) » |
| lampe torche | `toggle_flashlight` | « Allume la lampe » |
| carte stellaire | `v_starmap` | « Ouvre la carte stellaire » |
| nettoyage de la visière | `visor_wipe` | « Déclenche : nettoyage de la visière » |

### Joueur

| Action | Identifiant | Phrase d’exemple |
|---|---|---|
| inventaire | `pc_pit_inventory` | « Déclenche : inventaire » |

### Emotes

| Action | Identifiant | Phrase d’exemple |
|---|---|---|
| emote : d’accord | `emote_agree` | « Fais l’emote d’accord » |
| emote : en colère | `emote_angry` | « Fais l’emote en colère » |
| emote : repos | `emote_atease` | « Fais l’emote repos » |
| emote : attention | `emote_attention` | « Fais l’emote attention » |
| emote : blah | `emote_blah` | « Fais l’emote blah » |
| emote : ennuyé | `emote_bored` | « Fais l’emote ennuyé » |
| emote : salut | `emote_bow` | « Fais l’emote salut » |
| emote : burp | `emote_burp` | « Fais l’emote burp » |
| emote : acclamer | `emote_cheer` | « Fais l’emote acclamer » |
| emote : chicken | `emote_chicken` | « Fais l’emote chicken » |
| emote : applaudir | `emote_clap` | « Fais l’emote applaudir » |
| emote : viens | `emote_come` | « Fais l’emote viens » |
| emote : pleurer | `emote_cry` | « Fais l’emote pleurer » |
| emote : danser | `emote_dance` | « Fais l’emote danser » |
| emote : pas d’accord | `emote_disagree` | « Fais l’emote pas d’accord » |
| emote : failure | `emote_failure` | « Fais l’emote failure » |
| emote : flex | `emote_flex` | « Fais l’emote flex » |
| emote : flirt | `emote_flirt` | « Fais l’emote flirt » |
| emote : gasp | `emote_gasp` | « Fais l’emote gasp » |
| emote : gloat | `emote_gloat` | « Fais l’emote gloat » |
| emote : greet | `emote_greet` | « Fais l’emote greet » |
| emote : rire | `emote_laugh` | « Fais l’emote rire » |
| emote : launch | `emote_launch` | « Fais l’emote launch » |
| emote : pointer | `emote_point` | « Fais l’emote pointer » |
| emote : rude | `emote_rude` | « Fais l’emote rude » |
| emote : salut militaire | `emote_salute` | « Fais l’emote salut militaire » |
| emote : sit | `emote_sit` | « Fais l’emote sit » |
| emote : sleep | `emote_sleep` | « Fais l’emote sleep » |
| emote : smell | `emote_smell` | « Fais l’emote smell » |
| emote : taunt | `emote_taunt` | « Fais l’emote taunt » |
| emote : threaten | `emote_threaten` | « Fais l’emote threaten » |
| emote : wait | `emote_wait` | « Fais l’emote wait » |
| emote : signe de la main | `emote_wave` | « Fais l’emote signe de la main » |
| emote : whistle | `emote_whistle` | « Fais l’emote whistle » |

### Suivi optique

| Action | Identifiant | Phrase d’exemple |
|---|---|---|
| cyclechannel | `foip_cyclechannel` | « Déclenche : cyclechannel » |
| pushtotalk | `foip_pushtotalk` | « Déclenche : pushtotalk » |
| pushtotalk proximity | `foip_pushtotalk_proximity` | « Déclenche : pushtotalk proximity » |
| viewownplayer | `foip_viewownplayer` | « Déclenche : viewownplayer » |
| enabled | `headtrack_enabled` | « Déclenche : enabled » |
| recenter device | `headtrack_recenter_device` | « Déclenche : recenter device » |
| recenter | `hmd_recenter` | « Déclenche : recenter » |
| theater mode toggle | `hmd_theater_mode_toggle` | « Bascule : theater mode toggle » |
| toggle | `hmd_toggle` | « Bascule : toggle » |

### Siège et vaisseau

| Action | Identifiant | Phrase d’exemple |
|---|---|---|
| fermeture de toutes les portes | `v_close_all_doors` | « Ferme les portes » |
| verrouillage de toutes les portes | `v_lock_all_doors` | « Verrouille : verrouillage de toutes les portes » |
| verrouillage de toutes les soutes | `v_lock_all_ports` | « Verrouille : verrouillage de toutes les soutes » |
| ouverture de toutes les portes | `v_open_all_doors` | « Ouvre les portes » |
| bascule des verrous de portes | `v_toggle_all_doorlocks` | « Déclenche : bascule des verrous de portes » |
| bascule de toutes les portes | `v_toggle_all_doors` | « Déclenche : bascule de toutes les portes » |
| bascule des verrous de soutes | `v_toggle_all_portlocks` | « Déclenche : bascule des verrous de soutes » |
| déverrouillage de toutes les portes | `v_unlock_all_doors` | « Déverrouille : déverrouillage de toutes les portes » |
| déverrouillage de toutes les soutes | `v_unlock_all_ports` | « Déverrouille : déverrouillage de toutes les soutes » |
| ⚠️ ÉJECTION du siège | `v_eject` | action destructive — voir avertissement ci-dessous |
| ⚠️ sortie d’urgence du siège | `v_emergency_exit` | action destructive — voir avertissement ci-dessous |
| enter remote turret 1 | `v_enter_remote_turret_1` | « Déclenche : enter remote turret 1 » |
| enter remote turret 2 | `v_enter_remote_turret_2` | « Déclenche : enter remote turret 2 » |
| enter remote turret 3 | `v_enter_remote_turret_3` | « Déclenche : enter remote turret 3 » |
| light amplification off | `v_light_amplification_off` | « Désactive light amplification off » |
| light amplification on | `v_light_amplification_on` | « Active light amplification on » |
| light amplification toggle | `v_light_amplification_toggle` | « Bascule : light amplification toggle » |
| operator mode cycle back | `v_operator_mode_cycle_back` | « Déclenche : operator mode cycle back » |
| operator mode cycle forward | `v_operator_mode_cycle_forward` | « Déclenche : operator mode cycle forward » |
| set flight mode | `v_set_flight_mode` | « Déclenche : set flight mode » |
| set guns mode | `v_set_guns_mode` | « Déclenche : set guns mode » |
| set mining mode | `v_set_mining_mode` | « Déclenche : set mining mode » |
| set quantum mode | `v_set_quantum_mode` | « Déclenche : set quantum mode » |
| set refuel mode | `v_set_refuel_mode` | « Déclenche : set refuel mode » |
| set salvage mode | `v_set_salvage_mode` | « Déclenche : set salvage mode » |
| set scan mode | `v_set_scan_mode` | « Déclenche : set scan mode » |

### Amarrage

| Action | Identifiant | Phrase d’exemple |
|---|---|---|
| docking request | `v_toggle_docking_request` | « Déclenche : docking request » |

### Vaisseau (général)

| Action | Identifiant | Phrase d’exemple |
|---|---|---|
| flightready | `v_flightready` | « Déclenche : flightready » |
| ⚠️ AUTODESTRUCTION du vaisseau | `v_self_destruct` | action destructive — voir avertissement ci-dessous |

### Minage

| Action | Identifiant | Phrase d’exemple |
|---|---|---|
| mining laser type | `v_toggle_mining_laser_type` | « Déclenche : mining laser type » |
| mining use consumable1 | `v_mining_use_consumable1` | « Déclenche : mining use consumable1 » |
| mining use consumable2 | `v_mining_use_consumable2` | « Déclenche : mining use consumable2 » |
| mining use consumable3 | `v_mining_use_consumable3` | « Déclenche : mining use consumable3 » |
| mining use permanent modifier | `v_mining_use_permanent_modifier` | « Déclenche : mining use permanent modifier » |
| ⚠️ largage de la cargaison volatile | `v_jettison_volatile_cargo` | action destructive — voir avertissement ci-dessous |

### Vol et déplacement

| Action | Identifiant | Phrase d’exemple |
|---|---|---|
| atc request | `v_atc_request` | « Déclenche : atc request » |
| atc loading area request | `v_atc_loading_area_request` | « Déclenche : atc loading area request » |
| train d’atterrissage (bascule) | `v_toggle_landing_system` | « Baisse le train » |
| sortie du train d’atterrissage | `v_deploy_landing_system` | « Sors le train » |
| rentrée du train d’atterrissage | `v_retract_landing_system` | « Rentre le train » |
| flight advanced hud off | `v_flight_advanced_hud_off` | « Désactive flight advanced hud off » |
| flight advanced hud on | `v_flight_advanced_hud_on` | « Active flight advanced hud on » |
| flight advanced hud toggle | `v_flight_advanced_hud_toggle` | « Bascule : flight advanced hud toggle » |
| ifcs toggle gforce safety | `v_ifcs_toggle_gforce_safety` | « Déclenche : ifcs toggle gforce safety » |
| ifcs gsafe on | `v_ifcs_gsafe_on` | « Active ifcs gsafe on » |
| ifcs gsafe off | `v_ifcs_gsafe_off` | « Désactive ifcs gsafe off » |
| ifcs command off | `v_ifcs_command_off` | « Désactive ifcs command off » |
| ifcs command on | `v_ifcs_command_on` | « Active ifcs command on » |
| ifcs command toggle | `v_ifcs_command_toggle` | « Bascule : ifcs command toggle » |
| ifcs core off | `v_ifcs_core_off` | « Désactive ifcs core off » |
| ifcs core on | `v_ifcs_core_on` | « Active ifcs core on » |
| ifcs core toggle | `v_ifcs_core_toggle` | « Bascule : ifcs core toggle » |
| ifcs gravity compensation off | `v_ifcs_gravity_compensation_off` | « Désactive ifcs gravity compensation off » |
| ifcs gravity compensation on | `v_ifcs_gravity_compensation_on` | « Active ifcs gravity compensation on » |
| ifcs gravity compensation toggle | `v_ifcs_gravity_compensation_toggle` | « Bascule : ifcs gravity compensation toggle » |
| ifcs proximity assist off | `v_ifcs_proximity_assist_off` | « Désactive ifcs proximity assist off » |
| ifcs proximity assist on | `v_ifcs_proximity_assist_on` | « Active ifcs proximity assist on » |
| ifcs proximity assist toggle | `v_ifcs_proximity_assist_toggle` | « Bascule : ifcs proximity assist toggle » |
| réinitialisation du G-meter | `v_ifcs_reset_gmeter_max` | « Réinitialise le G-meter » |
| ifcs speed limiter off | `v_ifcs_speed_limiter_off` | « Désactive ifcs speed limiter off » |
| ifcs speed limiter on | `v_ifcs_speed_limiter_on` | « Active ifcs speed limiter on » |
| ifcs speed limiter toggle | `v_ifcs_speed_limiter_toggle` | « Bascule : ifcs speed limiter toggle » |
| ifcs speed limiter down | `v_ifcs_speed_limiter_down` | « Déclenche : ifcs speed limiter down » |
| ifcs speed limiter up | `v_ifcs_speed_limiter_up` | « Déclenche : ifcs speed limiter up » |
| ifcs stability off | `v_ifcs_stability_off` | « Désactive ifcs stability off » |
| ifcs stability on | `v_ifcs_stability_on` | « Active ifcs stability on » |
| ifcs stability toggle | `v_ifcs_stability_toggle` | « Bascule : ifcs stability toggle » |
| ifcs toggle esp | `v_ifcs_toggle_esp` | « Déclenche : ifcs toggle esp » |
| ifcs vector decoupling off | `v_ifcs_vector_decoupling_off` | « Désactive ifcs vector decoupling off » |
| ifcs vector decoupling on | `v_ifcs_vector_decoupling_on` | « Active ifcs vector decoupling on » |
| ifcs vector decoupling toggle | `v_ifcs_vector_decoupling_toggle` | « Bascule : ifcs vector decoupling toggle » |
| ifcs wind compensation off | `v_ifcs_wind_compensation_off` | « Désactive ifcs wind compensation off » |
| ifcs wind compensation on | `v_ifcs_wind_compensation_on` | « Active ifcs wind compensation on » |
| ifcs wind compensation toggle | `v_ifcs_wind_compensation_toggle` | « Bascule : ifcs wind compensation toggle » |
| ifcs throttle swap mode | `v_ifcs_throttle_swap_mode` | « Déclenche : ifcs throttle swap mode » |
| ifcs throttle set sticky | `v_ifcs_throttle_set_sticky` | « Déclenche : ifcs throttle set sticky » |
| ifcs throttle set normal | `v_ifcs_throttle_set_normal` | « Déclenche : ifcs throttle set normal » |
| master mode cycle | `v_master_mode_cycle` | « Déclenche : master mode cycle » |
| master mode set nav | `v_master_mode_set_nav` | « Déclenche : master mode set nav » |
| mode de vol SCM | `v_master_mode_set_scm` | « Passe en mode SCM » |
| transform cycle | `v_transform_cycle` | « Déclenche : transform cycle » |
| transform deploy | `v_transform_deploy` | « Déclenche : transform deploy » |
| transform retract | `v_transform_retract` | « Déclenche : transform retract » |
| vtol off | `v_vtol_off` | « Désactive vtol off » |
| vtol on | `v_vtol_on` | « Active vtol on » |
| vtol toggle | `v_vtol_toggle` | « Bascule : vtol toggle » |

### Énergie

| Action | Identifiant | Phrase d’exemple |
|---|---|---|
| power set off | `v_power_set_off` | « Désactive power set off » |
| power set on | `v_power_set_on` | « Active power set on » |
| power set shields off | `v_power_set_shields_off` | « Désactive power set shields off » |
| power set shields on | `v_power_set_shields_on` | « Active power set shields on » |
| power set thrusters off | `v_power_set_thrusters_off` | « Désactive power set thrusters off » |
| power set thrusters on | `v_power_set_thrusters_on` | « Active power set thrusters on » |
| power set weapons off | `v_power_set_weapons_off` | « Désactive power set weapons off » |
| power set weapons on | `v_power_set_weapons_on` | « Active power set weapons on » |
| power toggle | `v_power_toggle` | « Bascule : power toggle » |
| power toggle shields | `v_power_toggle_shields` | « Déclenche : power toggle shields » |
| power toggle thrusters | `v_power_toggle_thrusters` | « Déclenche : power toggle thrusters » |
| power toggle weapons | `v_power_toggle_weapons` | « Déclenche : power toggle weapons » |

### Quantique

| Action | Identifiant | Phrase d’exemple |
|---|---|---|
| qdrive engagement | `v_toggle_qdrive_engagement` | « Déclenche : qdrive engagement » |

### Radar

| Action | Identifiant | Phrase d’exemple |
|---|---|---|
| ping | `v_invoke_ping` | « Envoie un ping » |

### Récupération

| Action | Identifiant | Phrase d’exemple |
|---|---|---|
| salvage toggle gimbal mode | `v_salvage_toggle_gimbal_mode` | « Déclenche : salvage toggle gimbal mode » |
| salvage reset gimbal | `v_salvage_reset_gimbal` | « Déclenche : salvage reset gimbal » |
| salvage increase beam spacing | `v_salvage_increase_beam_spacing` | « Déclenche : salvage increase beam spacing » |
| salvage decrease beam spacing | `v_salvage_decrease_beam_spacing` | « Déclenche : salvage decrease beam spacing » |
| salvage toggle beam spacing axis | `v_salvage_toggle_beam_spacing_axis` | « Déclenche : salvage toggle beam spacing axis » |
| salvage focus all heads | `v_salvage_focus_all_heads` | « Déclenche : salvage focus all heads » |
| salvage focus left | `v_salvage_focus_left` | « Déclenche : salvage focus left » |
| salvage focus right | `v_salvage_focus_right` | « Déclenche : salvage focus right » |
| salvage focus fracture | `v_salvage_focus_fracture` | « Déclenche : salvage focus fracture » |
| salvage focus disintegrate | `v_salvage_focus_disintegrate` | « Déclenche : salvage focus disintegrate » |
| salvage cycle modifiers focused | `v_salvage_cycle_modifiers_focused` | « Déclenche : salvage cycle modifiers focused » |
| salvage cycle modifiers left | `v_salvage_cycle_modifiers_left` | « Déclenche : salvage cycle modifiers left » |
| salvage cycle modifiers right | `v_salvage_cycle_modifiers_right` | « Déclenche : salvage cycle modifiers right » |
| salvage cycle modifiers structural | `v_salvage_cycle_modifiers_structural` | « Déclenche : salvage cycle modifiers structural » |
| tractor beam vehicle increase distance | `tractor_beam_vehicle_increase_distance` | « Déclenche : tractor beam vehicle increase distance » |
| tractor beam vehicle decrease distance | `tractor_beam_vehicle_decrease_distance` | « Déclenche : tractor beam vehicle decrease distance » |

### Scanning

| Action | Identifiant | Phrase d’exemple |
|---|---|---|
| scanning trigger scan | `v_scanning_trigger_scan` | « Déclenche : scanning trigger scan » |
| inc scan focus level | `v_inc_scan_focus_level` | « Déclenche : inc scan focus level » |
| dec scan focus level | `v_dec_scan_focus_level` | « Déclenche : dec scan focus level » |

### Contact et ciblage

| Action | Identifiant | Phrase d’exemple |
|---|---|---|
| target hail | `v_target_hail` | « Déclenche : target hail » |

### Armes

| Action | Identifiant | Phrase d’exemple |
|---|---|---|
| weapon gimbals state set locked | `v_weapon_gimbals_state_set_locked` | « Verrouille : weapon gimbals state set locked » |
| weapon gimbals state set unlocked | `v_weapon_gimbals_state_set_unlocked` | « Déverrouille : weapon gimbals state set unlocked » |
| weapon gimbals state toggle | `v_weapon_gimbals_state_toggle` | « Bascule : weapon gimbals state toggle » |
| weapon pip combination type set combined weapon group | `v_weapon_pip_combination_type_set_combined_weapon_group` | « Déclenche : weapon pip combination type set combined weapon group » |
| weapon pip combination type set single | `v_weapon_pip_combination_type_set_single` | « Déclenche : weapon pip combination type set single » |
| weapon pip combination type toggle | `v_weapon_pip_combination_type_toggle` | « Bascule : weapon pip combination type toggle » |
| weapon pip fade off | `v_weapon_pip_fade_off` | « Désactive weapon pip fade off » |
| weapon pip fade on | `v_weapon_pip_fade_on` | « Active weapon pip fade on » |
| weapon pip fade toggle | `v_weapon_pip_fade_toggle` | « Bascule : weapon pip fade toggle » |
| weapon pip prec line off | `v_weapon_pip_prec_line_off` | « Désactive weapon pip prec line off » |
| weapon pip prec line on | `v_weapon_pip_prec_line_on` | « Active weapon pip prec line on » |
| weapon pip prec line toggle | `v_weapon_pip_prec_line_toggle` | « Bascule : weapon pip prec line toggle » |
| weapon pip set lag | `v_weapon_pip_set_lag` | « Déclenche : weapon pip set lag » |
| weapon pip set lead | `v_weapon_pip_set_lead` | « Déclenche : weapon pip set lead » |
| weapon pip toggle lead lag | `v_weapon_pip_toggle_lead_lag` | « Déclenche : weapon pip toggle lead lag » |
| weapon staggered fire off | `v_weapon_staggered_fire_off` | « Désactive weapon staggered fire off » |
| weapon staggered fire on | `v_weapon_staggered_fire_on` | « Active weapon staggered fire on » |
| weapon staggered fire toggle | `v_weapon_staggered_fire_toggle` | « Bascule : weapon staggered fire toggle » |
| weapon ui scale off | `v_weapon_ui_scale_off` | « Désactive weapon ui scale off » |
| weapon ui scale on | `v_weapon_ui_scale_on` | « Active weapon ui scale on » |
| weapon ui scale toggle | `v_weapon_ui_scale_toggle` | « Bascule : weapon ui scale toggle » |

## Actions destructrices (incluses sur décision explicite)

Quatre actions sont marquées `hold_to_confirm` dans le plugin officiel CIG
(maintien de 1500 ms requis sur StreamDeck) : `v_self_destruct`
(autodestruction du vaisseau), `v_eject` (éjection du siège),
`v_emergency_exit` (sortie d’urgence) et `v_jettison_volatile_cargo` (largage
de cargaison volatile). Elles sont **incluses** dans les commandes vocales par
décision explicite de l’utilisateur. Le chemin vocal tire au relâchement du
PTT, sans maintien : une mauvaise classification du LLM peut les exécuter.
Seule garantie : le seuil de confiance (70 % par défaut). À utiliser en
connaissance de cause.

## Limites et sécurité

- **Allowlist fixe** : seules les commandes listées ci-dessus existent. Toute
  autre demande (autre application, système d’exploitation, action absente de
  la liste) est refusée côté application (`VOICE_ACTION_NOT_ALLOWED`) ou
  classée « aucune action » (`VOICE_NO_ACTION_MATCH`) — rien ne s’exécute.
- Le LLM **propose**, l’application **dispose** : chaque intention est
  re-validée côté Rust contre l’allowlist et le seuil de confiance avant
  toute exécution.
- La télémétrie reste strictement en lecture seule ; les actions jeu passent
  par une connexion éphémère dédiée, jamais par le flux de télémétrie.
- Conformément à la licence du SDK, seules des actions délibérément
  déclenchées par le joueur (appui push-to-talk) sont envoyées.

## Dépannage

| Message affiché | Signification |
|---|---|
| `VOICE_NO_ACTION_MATCH` | Le LLM n’a trouvé aucune commande correspondante — reformulez. |
| `VOICE_CONFIDENCE_LOW` | Confiance sous le seuil — parlez plus distinctement ou baissez le seuil. |
| `VOICE_ACTION_NOT_ALLOWED` | Action hors allowlist. |
| `TRIGGER_UNKNOWN_ACTION` | Le jeu ne connaît pas cet identifiant dans votre version. |
| `TRIGGER_MAP_INACTIVE` | Action indisponible dans le contexte actuel (hors siège, par ex.). |
| `TRIGGER_RATE_LIMITED` | Action déclenchée trop récemment (200 ms) ou maintien en cours. |
| `TRIGGER_FILTERED` | Le jeu bloque l’action (cutscene, menu, pilote incapacit). |
| `CREDENTIAL_MISSING` | Passphrase telemetry non enregistrée dans SC Monitoring. |
| `UNAUTHENTICATED` | Passphrase refusée par le jeu — vérifiez-la dans les options Comms. |
| `MISTRAL_API_KEY_MISSING` | Clé API Mistral absente — enregistrez-la dans Réglages. |

Le retour vocal s’affiche au centre de l’écran quelle que soit la vue
(délai d’effacement réglable, 0 = persistant) et reste consultable dans la
carte « Commandes vocales (IA Mistral) » des Réglages.
