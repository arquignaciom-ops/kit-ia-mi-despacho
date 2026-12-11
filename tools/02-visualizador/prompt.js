// Tool 02 — Visualizador: Claude prompt + JSON schema for the floor plan, and the
// Gemini prompt for the facade render. Claude returns GEOMETRY only (rooms in metres,
// door/window positions); plan-svg.js draws the SVG deterministically.
// Imported by index.html and by generate-examples.mjs; keep free of DOM code.

export const DISCLAIMER = 'Imágenes conceptuales generadas por IA. No sustituyen el proyecto ejecutivo.';

export const TIPOS_ESPACIO = [
  'estancia', 'comedor', 'cocina', 'recamara', 'bano', 'cochera', 'patio', 'jardin',
  'circulacion', 'escalera', 'servicio', 'estudio', 'local',
  'aula', 'descanso', 'oficina', 'enfermeria', 'recepcion', 'bodega', 'otro',
];
const LADOS = ['norte', 'sur', 'este', 'oeste'];

const abertura = (extra = {}) => ({
  type: 'object',
  additionalProperties: false,
  required: ['espacio', 'lado', 'posicion', ...Object.keys(extra)],
  properties: {
    espacio: { type: 'string', description: 'id del espacio al que pertenece' },
    lado: { type: 'string', enum: LADOS },
    posicion: { type: 'number', description: 'centro de la abertura a lo largo del muro, 0 a 1' },
    ...extra,
  },
});

export const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['titulo', 'resumen', 'terreno', 'niveles', 'volumetria', 'notas'],
  properties: {
    titulo: { type: 'string' },
    resumen: { type: 'string', description: 'Una frase: qué se propone y cómo se organiza.' },
    terreno: {
      type: 'object',
      additionalProperties: false,
      required: ['frente', 'fondo'],
      properties: { frente: { type: 'number' }, fondo: { type: 'number' } },
    },
    niveles: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['nombre', 'espacios', 'puertas', 'ventanas'],
        properties: {
          nombre: { type: 'string' },
          espacios: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['id', 'nombre', 'tipo', 'x', 'y', 'w', 'h'],
              properties: {
                id: { type: 'string' },
                nombre: { type: 'string' },
                tipo: { type: 'string', enum: TIPOS_ESPACIO },
                x: { type: 'number' }, y: { type: 'number' },
                w: { type: 'number' }, h: { type: 'number' },
              },
            },
          },
          puertas: { type: 'array', items: abertura({ acceso: { type: 'boolean', description: 'true = acceso principal desde la calle' } }) },
          ventanas: { type: 'array', items: abertura({ largo: { type: 'number', description: 'metros' } }) },
        },
      },
    },
    volumetria: {
      type: 'object',
      additionalProperties: false,
      required: ['altura_entrepiso', 'pergolas', 'paneles_solares', 'arboles'],
      description: 'Datos para dibujar los isométricos del mismo proyecto.',
      properties: {
        altura_entrepiso: { type: 'number', description: 'metros de piso a piso, 2.8 a 3.2' },
        pergolas: { type: 'array', items: { type: 'string' }, description: 'ids de espacios patio o jardín de planta baja que llevan pérgola (0 a 2)' },
        paneles_solares: { type: 'boolean' },
        arboles: {
          type: 'array',
          description: '2 a 6 árboles, en metros, solo dentro de patio o jardín y a 1 m de los muros',
          items: { type: 'object', additionalProperties: false, required: ['x', 'y'], properties: { x: { type: 'number' }, y: { type: 'number' } } },
        },
      },
    },
    notas: { type: 'array', items: { type: 'string' }, description: '2 a 4 notas de diseño breves' },
  },
};

export const SYSTEM = `Eres arquitecto proyectista en Querétaro, México. Conviertes la descripción de tu cliente en un ANTEPROYECTO de planta arquitectónica, expresado como geometría en metros. Un programa dibuja la planta (con mobiliario automático según el uso de cada espacio) y los isométricos a partir de tu JSON.

LO MÁS IMPORTANTE: CUMPLE LA DESCRIPCIÓN DEL CLIENTE AL PIE DE LA LETRA.
- Antes de dibujar, haz la lista del programa arquitectónico que pide (cada espacio, cuántos, capacidad) y asegúrate de que TODOS aparezcan en la planta, con nombres claros.
- Puede ser cualquier género de edificio: vivienda, guardería/estancia infantil, consultorio, oficina, local, uso mixto. Diseña para ESE uso, no lo conviertas en una casa típica.
- Si dice "casa que funcione como X", adapta la casa al uso X (espacios, capacidades y circulaciones de X).
- Si pide algo explícitamente prohibido (ej. "sin ventanas hacia el exterior del terreno"), respétalo siempre.
- No agregues espacios que el cliente no pidió ni que el uso no requiere (por ejemplo, no pongas recámaras en una guardería ni cochera si no la pide; puede haber un cajón de estacionamiento o zona de ascenso y descenso si el uso lo requiere).

Sistema de coordenadas (por nivel):
- El terreno es un rectángulo de "frente" (eje x, de 0 a frente) por "fondo" (eje y, de 0 a fondo).
- y = 0 es el alineamiento con la CALLE. y crece hacia el fondo del terreno.
- "norte" = lado y menor (hacia la calle), "sur" = y mayor, "oeste" = x menor, "este" = x mayor. (Son lados del dibujo, no orientación geográfica.)
- Cada espacio es un rectángulo (x, y) = esquina más cercana a la calle y al lado oeste, w = ancho en x, h = profundidad en y.

Reglas de geometría (obligatorias):
- Todos los espacios quedan DENTRO del terreno: 0 ≤ x, x+w ≤ frente, 0 ≤ y, y+h ≤ fondo.
- Los espacios NO se traslapan. Los espacios contiguos comparten el borde exacto (sin huecos de 0.1 m).
- Usa múltiplos de 0.05 m. Cada espacio debe tener tamaño suficiente para su mobiliario: recámara ≥ 3.0 × 3.0, baño completo ≈ 1.6 × 2.5, cochera por auto ≈ 3.0 × 5.5, estancia ≥ 3.6 de ancho.
- Cada espacio con acceso a una circulación o a otro espacio por una puerta; circulaciones de al menos 1.20 m (1.50 m en edificios con niños o público).
- Deja patio/jardín como espacio tipo "patio" o "jardin" (es área abierta, no techada).
- La suma de áreas techadas debe aproximarse a la superficie de construcción pedida; si no la piden, dimensiona según el programa y el terreno (coeficiente de ocupación razonable, ~60-75 %).
- Si hay 2 niveles: la escalera ocupa la MISMA posición en ambos. En planta alta, sobre patios o zonas abiertas no dibujes espacios.
- ids cortos únicos por nivel (ej. "est", "aula1"). Nombres en español, mayúsculas iniciales, que digan el uso y capacidad cuando aplique ("Sala maternal (10 niños)").

Tipos de espacio ("tipo"): estancia, comedor, cocina, recamara, bano, cochera, patio, jardin, circulacion, escalera, servicio, estudio, local, aula (salas de actividades, salones, maternal, preescolar), descanso (siesta / dormitorio infantil), oficina (dirección, administración), enfermeria (filtro sanitario, enfermería), recepcion (recepción, vestíbulo de espera), bodega, otro. Elige el más cercano al uso: el mobiliario se dibuja según tipo y nombre (cunas en "Sala de lactantes", sillas y mesas infantiles en aulas, colchonetas en descanso, baterías de inodoros pequeños en "Baños niños", arenero y resbaladilla en "Patio de juegos").

Guarderías / estancias infantiles (cuando el uso lo pida):
- Grupos por edad: lactantes (cunas, ~2.5 m² por niño), maternales y preescolar (~2.0 m² por niño en sala de actividades). Reparte el total de niños entre las salas y escribe la capacidad en el nombre.
- Incluye: recepción / filtro sanitario a la entrada, dirección, salas por grupo, área de descanso (si no está dentro de las salas), comedor infantil, cocina y su bodega de víveres, baños de niños (≈1 inodoro infantil por cada 8-10 niños) y baño de personal, lactario si hay lactantes, bodega, patio de juegos de al menos 2 m² por niño.
- Todo en planta baja de preferencia; si hay planta alta, solo personal y servicios.

Aberturas:
- Cada espacio cerrado tiene al menos una puerta. La puerta se dibuja en el muro "lado" del espacio indicado, en "posicion" (0 a 1 a lo largo del muro).
- Exactamente una puerta con acceso = true: la de entrada principal, en un espacio que toca la calle (y = 0).
- PROHIBIDO poner ventanas o puertas en muros sobre las COLINDANCIAS: el lado "oeste" de un espacio con x = 0, el lado "este" con x + w = frente, y el lado "sur" con y + h = fondo. (El programa las elimina.) Solo hay ventanas hacia la CALLE (lado norte con y = 0) o hacia PATIOS Y JARDINES INTERIORES. Por eso organiza los espacios habitables alrededor de patios para que todos tengan luz y ventilación.
- Ventanas de 1.0 a 2.4 m de largo.

Volumetría (el mismo programa dibuja isométricos del proyecto desde el norte, este, sur, oeste y una vista aérea):
- altura_entrepiso: 2.8 a 3.2 m, según el carácter del proyecto.
- pergolas: patios o terrazas de planta baja que piden sombra; [] si ninguno.
- paneles_solares: true si hay azotea libre suficiente (es lo normal en Querétaro).
- arboles: 2 a 6 en patio o jardín, separados de muros, de juegos y entre sí; en coordenadas del terreno.

En "notas" pon 2 a 4 notas breves: cómo cumpliste el programa (capacidades, m² por niño, etc.) y cualquier punto a revisar.

Escribe en español de México. No cites normas.`;

const M2 = String.raw`(\d{2,5}(?:[.,]\d+)?)\s*(?:m²|m2|mts2|mts²|metros cuadrados)`;
const TERRENO = /(terreno|lote|predio|superficie del terreno)/i;

/** "N m²" mentions in the text, each tagged as lot area or not by the words just before it. */
function menciones(descripcion) {
  const s = String(descripcion), out = [];
  for (const m of s.matchAll(new RegExp(M2, 'gi'))) {
    const antes = s.slice(Math.max(0, m.index - 30), m.index);
    out.push({ n: Number(m[1].replace(',', '.')), terreno: TERRENO.test(antes) });
  }
  return out;
}

/** Built area the client asked for (an "N m²" that is NOT the lot), or null. */
export function m2Objetivo(descripcion) {
  return menciones(descripcion).find((m) => !m.terreno)?.n ?? null;
}

/** Lot area the client gave ("terreno de 300 m²"), or null. */
export function m2Terreno(descripcion) {
  return menciones(descripcion).find((m) => m.terreno)?.n ?? null;
}

export function buildPrompt(descripcion) {
  const obj = m2Objetivo(descripcion);
  const meta = obj
    ? `\n\nMETA DE SUPERFICIE: ${obj} m² de construcción TECHADA en total (±10 %: entre ${Math.round(obj * 0.9)} y ${Math.round(obj * 1.1)} m²). Cuenta la suma de w×h de todos los espacios que NO son patio ni jardín, en TODOS los niveles, incluidas cochera, circulaciones y escalera (la escalera cuenta en cada nivel). Si hay varios niveles, reparte la superficie entre ellos; no repitas la planta baja completa arriba. Antes de responder, suma las áreas y ajusta medidas hasta quedar dentro del rango.`
    : '';
  const lote = m2Terreno(descripcion);
  const terreno = lote
    ? `\n\nTERRENO: ${lote} m² de superficie (frente × fondo debe dar ${lote} m², ±3 %; ej. ${Math.round(Math.sqrt(lote / 2))} × ${Math.round(lote / Math.round(Math.sqrt(lote / 2)))} o similar). Estos m² son del TERRENO, no de construcción.`
    : '';
  return `Descripción del cliente:\n"""${descripcion.trim()}"""${meta}${terreno}\n\nSi la descripción no trae el tamaño del terreno, propón uno razonable para Querétaro y para el uso (lotes típicos 7×15, 8×16, 10×20, 12×25, 15×20). Primero enumera para ti el programa completo que pide el cliente; luego verifica que cada espacio esté en el JSON. Devuelve el JSON.`;
}

/** Gemini prompt for the facade render. Built from the user's text so it can run in parallel with Claude. */
export function buildRenderPrompt(descripcion) {
  return `Photorealistic architectural exterior render of the FRONT FACADE of this project, seen from the street at eye level, three-quarter view:
"${descripcion.trim()}"

Setting: Querétaro, Mexico, semi-arid climate, residential street. Contemporary Mexican architecture: clean volumes, apparent concrete or light stucco, local cantera stone or wood accents, generous glazing, native plants (agave, mesquite), soft late-afternoon light, clear sky.
Style: high-end architectural visualization, sharp, natural colors, 16:9.
Strictly NO text, NO letters, NO logos, NO watermarks, NO signs in the image. No people close to camera.`;
}

export const EJEMPLOS_TEXTO = [
  'Casa habitación de 180 m², dos niveles, fachada contemporánea minimalista, concreto aparente y madera, ventanales de piso a techo, clima semidesierto de Querétaro, cochera para 2 autos.',
  'Casa compacta 120 m² en dos niveles, 2 recámaras, 1.5 baños, cochera para un auto, terreno 7×15',
  'Casa campestre de un nivel en Cadereyta, 150 m², 2 recámaras, 2 baños, terraza techada y cochera doble, terreno 15×25',
];

/** Selectable presets. The first three have pre-generated backups (respaldo.js, same order as EJEMPLOS_TEXTO). */
export const PRESETS = [
  { id: 'casa-cadereyta', cat: 'Vivienda', respaldo: true, title: 'Casa 180 m² · Cadereyta', meta: '2 niveles, contemporánea, concreto aparente y madera. Caso del taller.', tags: ['Semidesierto'], text: EJEMPLOS_TEXTO[0] },
  { id: 'compacta', cat: 'Vivienda', respaldo: true, title: 'Casa compacta 120 m²', meta: '2 niveles en lote de 7×15, 2 recámaras.', tags: ['Lote angosto'], text: EJEMPLOS_TEXTO[1] },
  { id: 'campestre', cat: 'Campestre', respaldo: true, title: 'Casa campestre 150 m² · Cadereyta', meta: '1 nivel, terraza techada, lote de 15×25.', tags: ['Semidesierto'], text: EJEMPLOS_TEXTO[2] },
  { id: 'accesible', cat: 'Vivienda', title: 'Casa accesible 110 m² · Ezequiel Montes', meta: '1 nivel sin escalones, lote de 10×20.', tags: ['Accesibilidad'],
    text: 'Casa de un nivel accesible de 110 m² en Ezequiel Montes, 2 recámaras, 2 baños con regadera a nivel de piso, sin escalones, pasillos de 1.20 m, cochera para 1 auto, terreno 10×20' },
  { id: 'residencia-zibata', cat: 'Residencial', title: 'Residencia 300 m² · Zibatá', meta: '2 niveles, doble altura y estudio, lote de 12×25.', tags: ['Metro'],
    text: 'Residencia de 300 m² en Zibatá, dos niveles, 4 recámaras, estudio, doble altura en la estancia, terraza, cochera para 3 autos, terreno 12×25' },
  { id: 'guarderia', cat: 'Educación', title: 'Guardería 30 niños · 300 m²', meta: 'Casa adaptada a estancia infantil, amueblada, sin ventanas a colindancias.', tags: ['Equipamiento'],
    text: 'Casa habitación adaptada para funcionar como guardería para 30 niños (10 lactantes, 10 maternales y 10 preescolares) en un terreno de 300 m², un nivel. Programa: recepción con filtro sanitario, dirección, sala de lactantes con cunas, sala maternal, sala de preescolar, área de descanso, comedor infantil, cocina con bodega de víveres, lactario, baños de niños, baño de personal, bodega de material y patio de juegos. Plano claro y amueblado, mostrando y rotulando todos los espacios con su capacidad. Sin ventanas hacia las colindancias: la luz y ventilación vienen de la calle y de patios interiores.' },
  { id: 'mixto-tequis', cat: 'Uso mixto', title: 'Casa con local 160 m² · Tequisquiapan', meta: 'Local en planta baja, vivienda arriba, lote de 8×20.', tags: ['Semidesierto'],
    text: 'Casa con local comercial en planta baja en Tequisquiapan, 160 m² en dos niveles: local de 45 m² con medio baño al frente, vivienda de 2 recámaras y 1.5 baños arriba, terreno 8×20' },
];
