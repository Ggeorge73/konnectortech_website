// The browser and the Pages Function must count only the visitor's description.
export const services = [
  'Technology Integration Specialist',
  'Technology sales and sourcing',
  'Project and program management',
  'Product management and strategy',
  'Technology implementation and adoption',
  'Specialist staffing and teaming',
];

// Older tabs may still send one of the original prompts in the message field.
const prompts = services.map((name, i) => ['Service 0' + (i + 1) + ', ' + name + ':', name]);
prompts.push(['Integration assessment:', services[0]]);

export function brief(text, selection) {
  let message = text.trim();
  const legacy = prompts.find(([prefix]) => message.toLowerCase().startsWith(prefix.toLowerCase()));
  if (legacy) message = message.slice(legacy[0].length).trim();
  const service = selection || legacy?.[1] || '';
  const valid = Array.from(message.replace(/[\s\p{Cf}]/gu, '')).length >= 10;
  return { service, message, valid };
}
