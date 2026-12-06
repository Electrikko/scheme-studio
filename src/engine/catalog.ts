// Catálogo de aparatos: nombre en español → símbolo de QElectroTech para cada tipo de esquema.
// «des»: símbolo del esquema desarrollado (funcional y multifilar). «uni»: símbolo de planta/unifilar.
import { addSymbol, QetSymbol, library } from "./symbols";

const AP = "10_electric/10_allpole/";
const SP = "10_electric/11_singlepole/";
const AR = SP + "500_home_installation/30_architectural/";

export interface Aparato {
  tipo: string;
  nombre: string;
  /** Letra de referencia por defecto (UNE-EN 81346). */
  letra: string;
  des: string;
  /** Bornes de entrada (arriba) y salida (abajo) en el desarrollado, en el orden del símbolo. */
  entrada: number[];
  salida: number[];
  /** Borne de tierra, si tiene. */
  pe?: number;
  uni?: string;
  /** Receptor (va encima de la caja de registro en el multifilar) o mando (debajo). */
  clase: "receptor" | "mando" | "proteccion" | "auxiliar";
  /** Lleva conductor de protección hasta el aparato (punto de luz y tomas, ITC-BT-19/25). */
  conTierra?: boolean;
  sinonimos: string[];
}

export const CATALOGO: Aparato[] = [
  { tipo: "lampara", nombre: "Punto de luz", letra: "E", des: AP + "380_signaling_operating/11_optical_signaling/lampe2", entrada: [0], salida: [1], uni: AR + "lampe", clase: "receptor", conTierra: true, sinonimos: ["lampara", "lámpara", "punto de luz", "bombilla", "luminaria", "foco", "luz", "aplique", "plafon", "plafón"] },
  { tipo: "fluorescente", nombre: "Fluorescente", letra: "E", des: AP + "380_signaling_operating/11_optical_signaling/lampe2", entrada: [0], salida: [1], uni: AR + "lampe_a_fluorescence", clase: "receptor", conTierra: true, sinonimos: ["fluorescente", "tubo", "pantalla led", "tubo fluorescente"] },
  { tipo: "interruptor", nombre: "Interruptor", letra: "S", des: AP + "380_signaling_operating/21_selector_switches/010_switch_1pos", entrada: [1], salida: [0], uni: AR + "interrupteur_unipolaire", clase: "mando", sinonimos: ["interruptor", "interruptor unipolar", "llave", "apagador"] },
  { tipo: "conmutador", nombre: "Conmutador", letra: "S", des: AP + "380_signaling_operating/21_selector_switches/015_inter_2", entrada: [2], salida: [0, 1], uni: AR + "interrupteur_unipolaire_va_et_vient", clase: "mando", sinonimos: ["conmutador", "conmutador simple", "conmutada", "conmutador de extremo", "llave de escalera"] },
  { tipo: "cruzamiento", nombre: "Conmutador de cruce", letra: "S", des: "cajetin/cruzamiento", entrada: [0, 1], salida: [2, 3], uni: AR + "commutateur_pour_va_et_vient", clase: "mando", sinonimos: ["cruzamiento", "conmutador de cruce", "conmutador de cruzamiento", "cruce", "inversor"] },
  { tipo: "pulsador", nombre: "Pulsador", letra: "S", des: AP + "380_signaling_operating/20_push_buttons/poussoir", entrada: [0], salida: [1], uni: AR + "bouton_poussoir", clase: "mando", sinonimos: ["pulsador", "pulsador na", "boton", "botón", "timbre pulsador"] },
  { tipo: "pulsador_nc", nombre: "Pulsador NC", letra: "S", des: AP + "380_signaling_operating/20_push_buttons/poussoir_nf", entrada: [0], salida: [1], uni: AR + "bouton_poussoir", clase: "mando", sinonimos: ["pulsador nc", "pulsador cerrado", "paro"] },
  // toma de TV/radio (telecomunicaciones): va en la planta, pero no lleva línea desde la caja eléctrica
  { tipo: "toma_tv", nombre: "Toma de TV", letra: "TV", des: SP + "500_home_installation/25_V.D.I/Terrestrial_reception/sockets/prise_tv_simple", entrada: [0], salida: [0], uni: SP + "500_home_installation/25_V.D.I/Terrestrial_reception/sockets/prise_tv_simple", clase: "receptor", sinonimos: ["toma de tv", "toma tv", "tv", "television", "televisión", "antena", "toma de antena", "coaxial", "toma coaxial", "toma de television", "toma de televisión"] },
  { tipo: "timbre", nombre: "Timbre", letra: "H", des: AP + "380_signaling_operating/12_acoustic_signaling/sonnerie", entrada: [1], salida: [0], uni: AP + "380_signaling_operating/12_acoustic_signaling/sonnerie", clase: "receptor", sinonimos: ["timbre", "zumbador", "campana", "sirena"] },
  { tipo: "toma", nombre: "Base de enchufe", letra: "X", des: AP + "140_connectors_plugs/20_socket_outlets/pc_mono2", entrada: [1], salida: [0], pe: 2, uni: AR + "pc1", clase: "receptor", conTierra: true, sinonimos: ["toma", "toma de corriente", "enchufe", "base de enchufe", "base", "schuko", "tc"] },
  { tipo: "telerruptor", nombre: "Telerruptor", letra: "K", des: AP + "310_relays_contactors_contacts/01_coils/telerupteur", entrada: [0], salida: [1], uni: AP + "310_relays_contactors_contacts/01_coils/telerupteur", clase: "auxiliar", sinonimos: ["telerruptor", "bobina del telerruptor", "rele de impulsos"] },
  { tipo: "automatico_escalera", nombre: "Automático de escalera", letra: "K", des: AP + "310_relays_contactors_contacts/01_coils/telerupteur", entrada: [0], salida: [1], uni: AP + "310_relays_contactors_contacts/01_coils/telerupteur", clase: "auxiliar", sinonimos: ["automatico de escalera", "automático de escalera", "minutero", "temporizador de escalera"] },
  { tipo: "contacto", nombre: "Contacto NA", letra: "K", des: AP + "310_relays_contactors_contacts/02_contacts_cross_referencing/01_auxiliary_contacts/con_simple", entrada: [0], salida: [1], clase: "auxiliar", sinonimos: ["contacto", "contacto na", "contacto del telerruptor", "contacto abierto"] },
  { tipo: "contacto_nc", nombre: "Contacto NC", letra: "K", des: AP + "310_relays_contactors_contacts/02_contacts_cross_referencing/01_auxiliary_contacts/mirror_switch_nc", entrada: [0], salida: [1], clase: "auxiliar", sinonimos: ["contacto nc", "contacto cerrado"] },
  { tipo: "piloto", nombre: "Piloto", letra: "P", des: AP + "380_signaling_operating/11_optical_signaling/lampe2", entrada: [0], salida: [1], uni: AR + "lampe", clase: "receptor", sinonimos: ["piloto", "lampara piloto", "señalizacion", "chivato"] },
  { tipo: "fusible", nombre: "Fusible", letra: "F", des: SP + "200_fuses_protective_gears/10_fuses/fusible", entrada: [0], salida: [1], uni: SP + "200_fuses_protective_gears/10_fuses/fusible", clase: "proteccion", sinonimos: ["fusible", "cortacircuitos"] },
  { tipo: "pia", nombre: "Magnetotérmico", letra: "Q", des: SP + "200_fuses_protective_gears/12_magneto_thermal_circuit_breakers/disjoncteur_magneto-thermique_1", entrada: [0], salida: [1], uni: SP + "200_fuses_protective_gears/12_magneto_thermal_circuit_breakers/disjoncteur_magneto-thermique_1", clase: "proteccion", sinonimos: ["pia", "magnetotermico", "magnetotérmico", "automatico", "automático", "iga", "interruptor automatico", "disyuntor"] },
  { tipo: "diferencial", nombre: "Diferencial", letra: "Q", des: SP + "200_fuses_protective_gears/50_residual_current_circuit_breaker/int_diff1", entrada: [0], salida: [1], uni: SP + "200_fuses_protective_gears/50_residual_current_circuit_breaker/int_diff1", clase: "proteccion", sinonimos: ["diferencial", "id", "interruptor diferencial"] },
  { tipo: "contador", nombre: "Contador", letra: "P", des: SP + "500_home_installation/40_meters/compteur_220v_monophase", entrada: [0], salida: [1], uni: SP + "500_home_installation/40_meters/compteur_220v_monophase", clase: "proteccion", sinonimos: ["contador", "contador de energia", "medidor"] },
  { tipo: "motor", nombre: "Motor", letra: "M", des: "cajetin/motor_mono", entrada: [0], salida: [1], uni: "cajetin/motor_mono", clase: "receptor", conTierra: true, sinonimos: ["motor", "motor monofasico", "extractor", "ventilador"] },
  { tipo: "detector", nombre: "Detector de movimiento", letra: "B", des: AP + "380_signaling_operating/21_selector_switches/010_switch_1pos", entrada: [1], salida: [0], uni: AR + "interrupteur_horaire", clase: "mando", sinonimos: ["detector", "detector de movimiento", "detector de presencia", "pir", "sensor"] },
  { tipo: "regulador", nombre: "Regulador", letra: "S", des: AP + "380_signaling_operating/21_selector_switches/010_switch_1pos", entrada: [1], salida: [0], uni: AR + "interrupteur_gradateur", clase: "mando", sinonimos: ["regulador", "dimmer", "atenuador", "regulador de luz"] },
  { tipo: "bobina", nombre: "Bobina de contactor", letra: "KM", des: AP + "310_relays_contactors_contacts/01_coils/bobine3", entrada: [0], salida: [1], clase: "receptor", sinonimos: ["bobina", "bobina contactor", "contactor", "rele", "relé", "a1 a2"] },
  { tipo: "temporizador", nombre: "Temporizador a la conexión", letra: "KT", des: AP + "310_relays_contactors_contacts/01_coils/bobine_tempo_travail", entrada: [0], salida: [1], clase: "receptor", sinonimos: ["temporizador", "temporizador a la conexion", "rele temporizado", "retardo a la conexion"] },
  { tipo: "temporizador_desconexion", nombre: "Temporizador a la desconexión", letra: "KT", des: AP + "310_relays_contactors_contacts/01_coils/bobine_tempo_repos", entrada: [0], salida: [1], clase: "receptor", sinonimos: ["temporizador a la desconexion", "retardo a la desconexion"] },
  { tipo: "contacto_aux", nombre: "Contacto auxiliar NA", letra: "KM", des: AP + "310_relays_contactors_contacts/02_contacts_cross_referencing/01_auxiliary_contacts/con_simple", entrada: [0], salida: [1], clase: "auxiliar", sinonimos: ["contacto auxiliar", "contacto auxiliar na", "autoalimentacion", "realimentacion", "13 14"] },
  { tipo: "contacto_aux_nc", nombre: "Contacto auxiliar NC", letra: "KM", des: AP + "310_relays_contactors_contacts/02_contacts_cross_referencing/01_auxiliary_contacts/con_simple_nf", entrada: [0], salida: [1], clase: "auxiliar", sinonimos: ["contacto auxiliar nc", "enclavamiento", "21 22"] },
  { tipo: "contacto_temporizado", nombre: "Contacto temporizado NA", letra: "KT", des: AP + "310_relays_contactors_contacts/02_contacts_cross_referencing/11_delayed_contacts/con_simple_tmp_t", entrada: [0], salida: [1], clase: "auxiliar", sinonimos: ["contacto temporizado", "contacto temporizado na", "67 68"] },
  { tipo: "contacto_temporizado_nc", nombre: "Contacto temporizado NC", letra: "KT", des: AP + "310_relays_contactors_contacts/02_contacts_cross_referencing/11_delayed_contacts/con_simple_nf_tmp_t", entrada: [0], salida: [1], clase: "auxiliar", sinonimos: ["contacto temporizado nc", "55 56"] },
  { tipo: "termico", nombre: "Contacto del relé térmico", letra: "F", des: AP + "310_relays_contactors_contacts/02_contacts_cross_referencing/15_protection_contacts/act_thermique_nf_esclave", entrada: [0], salida: [1], clase: "proteccion", sinonimos: ["termico", "rele termico", "contacto termico", "95 96"] },
];

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[_-]+/g, " ").trim();

export function buscarAparato(tipo: string): Aparato | null {
  const t = norm(tipo);
  let best: Aparato | null = null;
  let bl = 0;
  for (const a of CATALOGO) {
    for (const s of [a.tipo, ...a.sinonimos]) {
      const n = norm(s);
      if ((t === n || t.startsWith(n + " ") || t.endsWith(" " + n)) && n.length > bl) {
        best = a;
        bl = n.length;
      }
    }
  }
  return best;
}

/** Solo si el texto es exactamente un tipo o un sinónimo (para separar tipo y valor: «lámpara 60 W»). */
export function buscarExacto(tipo: string): Aparato | null {
  const t = norm(tipo);
  return CATALOGO.find((a) => [a.tipo, ...a.sinonimos].some((s) => norm(s) === t)) || null;
}

// ───── símbolos propios (no están en la colección oficial en forma desarrollada) ─────
// Dibujados aquí con la misma rejilla y grosores que QElectroTech.
let registrados = false;
export function registrarPropios() {
  if (registrados) return;
  registrados = true;
  library();
  const cruz: QetSymbol = {
    id: "cajetin/cruzamiento",
    n: { es: "Conmutador de cruce (desarrollado)", en: "Intermediate switch (schematic)" },
    b: [-6, -30, 26, 30],
    p: [
      ["l", 0, -30, 0, -14, 1, 0, "none", "none"],
      ["l", 20, -30, 20, -14, 1, 0, "none", "none"],
      ["e", 0, -12, 2, 2, 1, 0, 0],
      ["e", 20, -12, 2, 2, 1, 0, 0],
      ["l", 0, 30, 0, 14, 1, 0, "none", "none"],
      ["l", 20, 30, 20, 14, 1, 0, "none", "none"],
      ["e", 0, 12, 2, 2, 1, 0, 0],
      ["e", 20, 12, 2, 2, 1, 0, 0],
      // cuchillas en reposo (directo) y unión mecánica
      ["l", 0, 10, -5, -9, 1, 0, "none", "none"],
      ["l", 20, 10, 15, -9, 1, 0, "none", "none"],
      ["l", -2.5, 0.5, 17.5, 0.5, 0.6, 1, "none", "none"],
      // posición cruzada, en discontinuo
      ["l", 1.6, -10.8, 18.4, 10.8, 0.6, 1, "none", "none"],
      ["l", 18.4, -10.8, 1.6, 10.8, 0.6, 1, "none", "none"],
    ],
    t: [
      [0, -30, "n", "1"],
      [20, -30, "n", "2"],
      [0, 30, "s", "3"],
      [20, 30, "s", "4"],
    ],
  };
  const motor: QetSymbol = {
    id: "cajetin/motor_mono",
    n: { es: "Motor monofásico", en: "Single-phase motor" },
    b: [-12, -20, 12, 20],
    p: [
      ["l", 0, -20, 0, -11, 1, 0, "none", "none"],
      ["l", 0, 20, 0, 11, 1, 0, "none", "none"],
      ["e", 0, 0, 11, 11, 1, 0, 0],
      ["t", -4.2, 1.5, 9, "M", 0],
      ["t", -2.6, 8, 5, "1~", 0],
    ],
    t: [
      [0, -20, "n", "1"],
      [0, 20, "s", "2"],
    ],
  };
  addSymbol(cruz);
  addSymbol(motor);
}
