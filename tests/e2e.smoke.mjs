/**
 * 端到端冒烟测试：node tests/e2e.smoke.mjs
 * 前置：npx expo start --web --port 8090
 */
import { chromium } from 'playwright';

const BASE = process.env.E2E_BASE ?? 'http://localhost:8090';
const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? '✔' : '✖'} ${name}${detail ? ` — ${detail}` : ''}`);
}

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 420, height: 900 } });
const pageErrors = [];
page.on('pageerror', (e) => pageErrors.push(String(e)));
page.on('console', (msg) => {
  if (msg.type() === 'error') pageErrors.push(msg.text());
});

// 统一前置：重置演示数据，保证可重复运行
await page.goto(`${BASE}/sync`, { waitUntil: 'networkidle' });
await page.waitForTimeout(2500);
await page.getByRole('button', { name: '重新生成演示数据' }).scrollIntoViewIfNeeded();
await page.getByRole('button', { name: '重新生成演示数据' }).click();
await page.waitForTimeout(2500);

// 1) 跨源隔离头
const resp = await page.goto(BASE, { waitUntil: 'networkidle' });
check('根文档返回 COEP/COOP 头',
  resp.headers()['cross-origin-opener-policy'] === 'same-origin' &&
  resp.headers()['cross-origin-embedder-policy'] === 'credentialless');

// 2) 提醒首页渲染
await page.waitForSelector('text=初乳超时', { timeout: 60000 });
check('提醒首页渲染完成', true);

// 3) 跨源隔离生效
const isolated = await page.evaluate(() => typeof SharedArrayBuffer !== 'undefined');
check('浏览器处于跨源隔离状态（SharedArrayBuffer 可用）', isolated);

// 4) 羔羊名册：通过底部 tab 进入
await page.getByRole('tab', { name: '羔羊' }).click();
await page.waitForTimeout(1500);
const lambCards = await page.getByText(/^G\d{5}$/).count();
check('SQLite 种子羔羊已渲染（名册出现耳标号）', lambCards > 0, `${lambCards} 张卡片`);

// 5) 补饲筛选（exact 匹配，避免撞到提醒页的"补饲跟进"统计）
await page.getByText('补饲', { exact: true }).click();
await page.waitForTimeout(1000);
const feedingCount = await page.getByText('补饲名单').count();
check('补饲筛选生效', feedingCount > 0, `${feedingCount} 条`);
await page.getByText('全部', { exact: true }).click();
await page.waitForTimeout(600);

// 6) 打开第一只羔羊详情（RN Web 的 Pressable 内层 Text 无独立 role，用 force 点击）
await page.getByText(/^G\d{5}$/).first().click({ force: true });
await page.waitForSelector('text=初乳管理', { timeout: 15000 });
check('羔羊详情页打开', (await page.getByText('出生时间').count()) > 0);
check('详情页包含寄养操作入口', (await page.getByText('登记 / 变更寄养母羊').count()) > 0);

// 7) 寄养资格校验：不存在的母羊必须被拒，且提交按钮禁用
await page.getByText('登记 / 变更寄养母羊').click({ force: true });
await page.waitForSelector('text=寄养目标母羊耳标号', { timeout: 15000 });
const fosterInput = page.getByPlaceholder('例如 M00256');
await fosterInput.fill('M9999999');
await page.getByText('校验资格').click({ force: true });
await page.waitForTimeout(800);
const rejectMsg = await page.getByText(/不存在|没有产羔|不符合|不能寄养/).count();
check('不存在的母羊寄养被拒', rejectMsg > 0);
check('资格未通过时提交按钮禁用', await page.getByText('确认寄养并记录流转').isDisabled());

// 8) 产羔登记页：母羊核对 + 耳标查重
await page.goto(`${BASE}/register`, { waitUntil: 'networkidle' });
await page.waitForTimeout(1200);
const eweInput = page.getByPlaceholder('例如 M00128');
await eweInput.fill('M00001');
await eweInput.blur();
await page.waitForTimeout(800);
check('存在的母羊耳标核对通过', (await page.getByText('母羊档案核对通过').count()) > 0);

// 已存在的羔羊耳标应被查重拦截
const lambTagInput = page.getByPlaceholder('例如 G04321');
await lambTagInput.fill('G00001');
await lambTagInput.blur();
await page.waitForTimeout(800);
check('重复羔羊耳标被查重拦截', (await page.getByText(/已存在|不能重复/).count()) > 0);

// 9) 同步页：离线开关与禁用态
await page.goto(`${BASE}/sync`, { waitUntil: 'networkidle' });
await page.waitForTimeout(1200);
const switchLocator = page.getByRole('button', { name: '切换信号状态' });
await switchLocator.click();
await page.waitForTimeout(500);
check('信号开关可切到离线', (await page.getByText('无信号（棚圈离线模式）').count()) > 0);
check('离线时同步按钮禁用',
  await page.getByRole('button', { name: '当前无信号，无法同步' }).isDisabled());
// 切回在线并执行一次真实同步
await page.getByRole('button', { name: '切换信号状态' }).click();
await page.waitForTimeout(500);
await page.getByRole('button', { name: '立即同步到合作社' }).click();
await page.waitForTimeout(3000);
check('在线同步执行并返回结果',
  (await page.getByText(/同步完成|推送/).count()) > 0);

// 10) 运行期无致命错误
const fatalErrors = pageErrors.filter((e) =>
  !/favicon|Download the React DevTools|expo-dev-launcher|Immutable\.Danger|node:http/i.test(e));
check('运行期无未捕获 JS 错误', fatalErrors.length === 0,
  fatalErrors.length ? fatalErrors.slice(0, 2).join(' | ') : '');

await browser.close();

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} 项冒烟检查通过`);
process.exit(failed.length ? 1 : 0);
