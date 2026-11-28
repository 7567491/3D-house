import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function loadEnv(file) {
  if (!fs.existsSync(file)) return {};
  return Object.fromEntries(
    fs
      .readFileSync(file, 'utf8')
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#') && l.includes('='))
      .map((l) => {
        const i = l.indexOf('=');
        return [l.slice(0, i).trim(), l.slice(i + 1).trim()];
      })
  );
}

const env = { ...loadEnv(path.join(ROOT, '.env')), ...process.env };

const MIME = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
};

const DEFAULT_PROMPT =
  '这是一张 3D 网页渲染截图。请用中文详细描述你看到的内容：主体是什么、构图与视角、' +
  '颜色与光照（天空、阴影）、明暗与曝光是否正常、有无明显异常或瑕疵。';

// 把设计意图/已知信息作为「简报」喂给模型，让它有判断依据（能获得更多信息）
const DEFAULT_BRIEF = [
  '已知设定（据此判断是否达标，不要凭空猜测）：',
  '- 主体：一栋三层别墅，白/米色墙面、深蓝灰坡屋顶、深色木门，四周为草坪与入户小径。',
  '- 窗户：应为「透明玻璃」——能透过玻璃隐约看到室内（楼板/家具）并带有天空反射；不应是完全不透光的深色贴片。',
  '- 朝向与光照：建筑坐北朝南，入口大门位于正南立面；太阳来自正南偏东 45°、仰角约 45°，因此南立面(入口)与东立面受光，北、西立面为暗面；地面阴影应朝西北方向、方向一致。',
  '- 天空：晴天蓝天（越接近天顶越蓝），地平线附近偏白/暖；不应是灰白或平淡的浅蓝。',
  '- 材质：墙面为哑光涂料，屋顶与玻璃应有光泽/反射；避免"纯色块、塑料感"。',
].join('\n');

// 参数：node scripts/see.mjs <图...> [--brief "文本"] [--prompt "问题"] [--brief-file 路径]
const argv = process.argv.slice(2);
const images = [];
let prompt = '';
let brief = '';
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === '--brief') brief = argv[++i] || '';
  else if (a === '--prompt') prompt = argv[++i] || '';
  else if (a === '--brief-file') {
    const p = argv[++i];
    if (p && fs.existsSync(p)) brief = fs.readFileSync(p, 'utf8');
  } else if (a === '--no-brief') brief = ' ';
  else images.push(a);
}

if (images.length === 0) {
  console.error('用法: node scripts/see.mjs <图片...> [--brief "文本"] [--prompt "问题"] [--no-brief]');
  process.exit(2);
}
for (const img of images) {
  if (!fs.existsSync(img)) {
    console.error('文件不存在: ' + img);
    process.exit(2);
  }
}

const baseUrl = (env.AKA_BASE_URL || '').replace(/\/$/, '');
const apiKey = env.AKA_API_KEY;
const model = env.VISION_MODEL || 'glm-5.3-flash';

if (!baseUrl || !apiKey) {
  console.error('缺少 AKA_BASE_URL / AKA_API_KEY（请检查 .env）');
  process.exit(2);
}

const text = [brief || DEFAULT_BRIEF, prompt || DEFAULT_PROMPT].filter((s) => s.trim()).join('\n\n');

const content = [{ type: 'text', text }];
for (const img of images) {
  const mime = MIME[path.extname(img).toLowerCase()] || 'image/png';
  const b64 = fs.readFileSync(img).toString('base64');
  content.push({ type: 'image_url', image_url: { url: `data:${mime};base64,${b64}` } });
}

const body = {
  model,
  max_tokens: 1400,
  temperature: 0.2,
  messages: [{ role: 'user', content }],
};

const res = await fetch(`${baseUrl}/chat/completions`, {
  method: 'POST',
  headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

const raw = await res.text();
if (!res.ok) {
  console.error(`请求失败 (HTTP ${res.status}): ${raw.slice(0, 500)}`);
  process.exit(1);
}

let data;
try {
  data = JSON.parse(raw);
} catch {
  console.error('响应不是合法 JSON: ' + raw.slice(0, 500));
  process.exit(1);
}

const msg = data.choices?.[0]?.message || {};
const answer = (msg.content || msg.reasoning || '').trim();
if (!answer) {
  console.error('模型未返回内容: ' + raw.slice(0, 500));
  process.exit(1);
}

console.log(`[${model}] ${images.map((p) => path.basename(p)).join(', ')}`);
console.log(answer);
