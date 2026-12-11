// Tool 06 — Claude classifies a project description into the fee schedule's construction
// types. Claude NEVER produces amounts: arancel.js computes every figure. No DOM code here.

export const DISCLAIMER = 'Cálculo de referencia con los aranceles mínimos del formato FA-1 (CICEQ / CAEQ). Los importes no incluyen IVA salvo donde se indica. La clasificación de la obra y el cobro final los valida el D.R.O. responsable.';

export const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['partidas', 'uso', 'bitacora', 'proyecto', 'notas'],
  properties: {
    proyecto: { type: 'string', description: 'Nombre corto de la obra' },
    partidas: {
      type: 'array',
      description: '1 a 5 partidas: cada parte de la obra con su tipo de construcción',
      items: {
        type: 'object', additionalProperties: false,
        required: ['tipo', 'area', 'motivo'],
        properties: {
          tipo: { type: 'integer', description: 'id del catálogo de tipos (2 a 100)' },
          area: { type: 'number', description: 'm² de construcción; 0 si la descripción no los da' },
          motivo: { type: 'string', description: 'por qué ese tipo, una frase' },
        },
      },
    },
    uso: { type: 'integer', description: 'id del catálogo de usos (1 a 12)' },
    bitacora: { type: 'string', enum: ['casa', 'comercial', 'industrial', 'desarrollos', 'obra_publica', 'ninguna'] },
    notas: { type: 'array', items: { type: 'string' }, description: '1 a 4 observaciones de experto: datos que faltan, riesgos de clasificación, conceptos a cobrar' },
  },
};

export function buildSystem(T) {
  const tipos = T.tipos.map((t) => `${t.id} ${t.nombre} (α ${t.alfa})`).join('\n');
  const usos = T.usos.map((u) => `${u.id} ${u.nombre}`).join('\n');
  return `Eres Director Responsable de Obra (D.R.O.) en Querétaro con experiencia en aranceles del CICEQ y el CAEQ. Clasificas una obra descrita en lenguaje normal dentro del catálogo oficial del formato FA-1.

Reglas:
- Usa SOLO los ids de los catálogos de abajo. No inventes tipos.
- Si la obra combina usos (ej. local comercial + vivienda, oficinas + estacionamiento), sepárala en varias partidas, cada una con su tipo y sus m².
- Los m² salen SOLO de la descripción. Si no están, pon 0 y dilo en las notas. Nunca calcules importes, horas ni costos: eso lo hace el programa.
- Si la obra no encaja bien en un tipo, usa el más cercano y explica en "motivo"; si es especial, considera los tipos "OBRA ESPECIAL" (α 0.75 a 1.5) y justifícalo.
- bitacora: casa (casa habitación), comercial (comercial y servicios), industrial, desarrollos (fraccionamientos/conjuntos), obra_publica, o ninguna.
- Escribe en español de México, breve y técnico.

CATÁLOGO DE TIPOS DE CONSTRUCCIÓN (id, nombre, factor α):
${tipos}

CATÁLOGO DE USOS:
${usos}`;
}

export const buildPrompt = (descripcion) => `Descripción de la obra:\n"""${descripcion.trim()}"""\n\nDevuelve el JSON.`;
