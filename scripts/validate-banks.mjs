import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const banksDir = path.resolve(__dirname, '../public/banks');

if (!fs.existsSync(banksDir)) {
  fs.mkdirSync(banksDir, { recursive: true });
}

const VALID_TYPES = new Set(['single', 'multiple', 'boolean', 'short_answer', 'coding']);

const files = fs
  .readdirSync(banksDir)
  .filter((f) => f.endsWith('.json') && f !== 'index.json')
  .sort();

const indexEntries = [];
let hasError = false;

for (const file of files) {
  const fullPath = path.join(banksDir, file);
  let bank;
  try {
    bank = JSON.parse(fs.readFileSync(fullPath, 'utf-8'));
  } catch (err) {
    console.error(`[ERROR] ${file}: Invalid JSON - ${err.message}`);
    hasError = true;
    continue;
  }

  if (!bank.id || !bank.title || !Array.isArray(bank.questions)) {
    console.error(`[ERROR] ${file}: Missing required bank fields (id, title, questions).`);
    hasError = true;
    continue;
  }

  const seenIds = new Set();
  const typeCounts = {};
  const modulesSet = new Set();

  for (let i = 0; i < bank.questions.length; i++) {
    const q = bank.questions[i];
    const prefix = `${file} -> #${i + 1} (${q?.id ?? 'no-id'})`;

    if (!q.id || typeof q.id !== 'string') {
      console.error(`[ERROR] ${prefix}: Missing string id`);
      hasError = true;
      continue;
    }
    if (seenIds.has(q.id)) {
      console.error(`[ERROR] ${prefix}: Duplicate question id "${q.id}"`);
      hasError = true;
    }
    seenIds.add(q.id);

    if (!VALID_TYPES.has(q.type)) {
      console.error(`[ERROR] ${prefix}: Invalid type "${q.type}"`);
      hasError = true;
    }

    if (!q.question || typeof q.question !== 'string') {
      console.error(`[ERROR] ${prefix}: Missing question text`);
      hasError = true;
    }

    if (q.type === 'single') {
      if (!Array.isArray(q.options) || q.options.length < 2) {
        console.error(`[ERROR] ${prefix}: Single-choice needs at least 2 options`);
        hasError = true;
      }
      if (typeof q.answer !== 'string' || !/^[A-Z]$/.test(q.answer)) {
        console.error(`[ERROR] ${prefix}: Single-choice answer must be single uppercase letter, got ${JSON.stringify(q.answer)}`);
        hasError = true;
      }
    } else if (q.type === 'multiple') {
      if (!Array.isArray(q.options) || q.options.length < 2) {
        console.error(`[ERROR] ${prefix}: Multiple-choice needs at least 2 options`);
        hasError = true;
      }
      if (!Array.isArray(q.answer) || q.answer.length < 1 || !q.answer.every((a) => typeof a === 'string' && /^[A-Z]$/.test(a))) {
        console.error(`[ERROR] ${prefix}: Multiple-choice answer must be array of uppercase letters, got ${JSON.stringify(q.answer)}`);
        hasError = true;
      }
    } else if (q.type === 'boolean') {
      if (typeof q.answer !== 'boolean') {
        console.error(`[ERROR] ${prefix}: Boolean answer must be true/false, got ${JSON.stringify(q.answer)}`);
        hasError = true;
      }
    } else if (q.type === 'short_answer' || q.type === 'coding') {
      if (typeof q.answer !== 'string' || !q.answer.trim()) {
        console.error(`[ERROR] ${prefix}: Subjective question requires non-empty string answer`);
        hasError = true;
      }
    }

    if (typeof q.explanation !== 'string') {
      console.error(`[ERROR] ${prefix}: Missing explanation string`);
      hasError = true;
    }

    typeCounts[q.type] = (typeCounts[q.type] || 0) + 1;
    if (q.module) modulesSet.add(q.module);
  }

  indexEntries.push({
    id: bank.id,
    title: bank.title,
    subtitle: bank.subtitle || '',
    description: bank.description || '',
    accentColor: bank.accentColor || '#4f46e5',
    file,
    updatedAt: bank.updatedAt || new Date().toISOString().slice(0, 10),
    total: bank.questions.length,
    typeCounts,
    modules: Array.from(modulesSet)
  });

  console.log(`[OK] ${file}: ${bank.questions.length} questions validated (${JSON.stringify(typeCounts)})`);
}

if (hasError) {
  console.error('\nBank validation failed. Please fix the errors above.');
  process.exit(1);
}

const indexPayload = {
  generatedAt: new Date().toISOString(),
  banks: indexEntries
};

fs.writeFileSync(path.join(banksDir, 'index.json'), JSON.stringify(indexPayload, null, 2) + '\n', 'utf-8');
console.log(`\nGenerated public/banks/index.json with ${indexEntries.length} bank(s).`);
