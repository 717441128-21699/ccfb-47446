/**
 * 业务闭环 E2E：离线登记 -> 详情操作 -> 合格寄养 -> 上线推送
 * node tests/e2e.flow.mjs
 * 前置：npx expo start --web --port 8090
 */
import { chromium } from 'playwright';

const BASE = process.env.E2E_BASE ?? 'http://localhost:8090';
const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? '✔' : '✖'} ${name}${detail ? ` — ${detail}` : ''}`);
}
const suffix = String(Date.now()).slice(-7);
const newLambTag = `T${suffix}`; // 1 位字母 + 数字，符合耳标格式

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 420, height: 900 } });
const pageErrors = [];
page.on('pageerror', (e) => pageErrors.push(String(e)));

await page.goto(BASE, { waitUntil: 'networkidle' });
await page.waitForSelector('text=初乳超时', { timeout: 60000 });

// 统一前置：重置演示数据，保证可重复运行
await page.goto(`${BASE}/sync`, { waitUntil: 'networkidle' });
await page.waitForTimeout(2000);
await page.getByRole('button', { name: '重新生成演示数据' }).scrollIntoViewIfNeeded();
await page.getByRole('button', { name: '重新生成演示数据' }).click();
await page.waitForTimeout(2500);
await page.goto(BASE, { waitUntil: 'networkidle' });
await page.waitForSelector('text=初乳超时', { timeout: 60000 });

// 1) 先切到离线，模拟棚圈无信号
await page.getByRole('tab', { name: '同步' }).click();
await page.waitForTimeout(1000);
await page.getByRole('button', { name: '切换信号状态' }).click();
await page.waitForTimeout(400);
check('切换到离线模式', (await page.getByText('无信号（棚圈离线模式）').count()) > 0);

// 2) 离线登记一只单羔
await page.getByRole('tab', { name: '登记' }).click();
await page.waitForTimeout(800);
await page.getByPlaceholder('例如 M00128').fill('M00002');
await page.getByPlaceholder('例如 M00128').blur();
await page.waitForTimeout(600);
check('母羊 M00002 核对通过', (await page.getByText('母羊档案核对通过').count()) > 0);
await page.getByPlaceholder('例如 G04321').fill(newLambTag);
await page.getByPlaceholder('例如 G04321').blur();
await page.waitForTimeout(600);
check('新耳标号查重通过', (await page.getByText('耳标号可用').count()) > 0);
await page.locator('input[placeholder="如 5.6"]').fill('4.2'); // 低于 5 斤，应自动进补饲
await page.waitForTimeout(400);
check('低体重羔羊自动提示进补饲名单', (await page.getByText('将自动进补饲名单').count()) > 0);
await page.getByRole('button', { name: '保存产羔登记' }).click();
await page.waitForTimeout(2000);
const onLambingPage = await page.getByText('胎数与羔羊数核对一致').first().isVisible().catch(() => false);
check('离线产羔登记成功并跳转记录页', onLambingPage);

// 3) 进入羔羊详情：初乳打卡 + 补饲名单验证
await page.getByText(newLambTag).first().click({ force: true });
await page.waitForSelector('text=初乳管理', { timeout: 15000 });
check('低体重羔羊已自动进入补饲名单', (await page.getByText('补饲中').count()) > 0);
await page.getByRole('button', { name: '登记已吃上初乳' }).click();
await page.waitForTimeout(600);
check('初乳登记成功', (await page.getByText(/已吃初乳/).count()) > 0);

// 4) 寄养：用种子生成器找出一只"近 1 天内下羔、单羔、未被寄养过"的合格母羊
const { generateSeed, SEED_NOW } = await import('../src/domain/seed.ts');
const ds = generateSeed();
const nowMs = Date.now();
const candidate = ds.lambingRecords.find((r) => {
  if (r.eweTag === 'M00002' || r.litterSize !== 1) return false;
  const dt = Math.abs(new Date(r.lambedAt).getTime() - nowMs);
  if (dt > 24 * 3600 * 1000) return false;
  // 容量未满（没有其他羔羊寄养给她）
  return !ds.lambs.some((l) => l.fosterMotherTag === r.eweTag);
});
check('种子中存在合格寄养候选母羊', !!candidate, candidate ? candidate.eweTag : '无');

await page.getByRole('button', { name: '登记 / 变更寄养母羊' }).click();
await page.waitForSelector('text=寄养目标母羊耳标号', { timeout: 15000 });
if (candidate) {
  await page.getByPlaceholder('例如 M00256').fill(candidate.eweTag);
  await page.getByText('校验资格').click({ force: true });
  await page.waitForTimeout(800);
  check('合格母羊寄养校验通过', (await page.getByText('符合寄养条件').count()) > 0);
  await page.getByRole('button', { name: '确认寄养并记录流转' }).click();
  // 回到羔羊详情页后，寄养流转链里应出现 M00002 → 候选母羊
  await page.waitForSelector(`text=M00002 → ${candidate.eweTag}`, { timeout: 15000 });
  check('寄养成功并生成流转记录',
    (await page.getByText(new RegExp(`M00002 → ${candidate.eweTag}`)).count()) > 0);
}

// 5) 回同步页上线，推送离线期间产生的脏数据（Stack 子页面里 Tab 栏不可见，直接导航）
await page.goto(`${BASE}/sync`, { waitUntil: 'networkidle' });
await page.waitForTimeout(1000);
const dirtyBefore = await page.getByText(/条$/).first().textContent().catch(() => '');
await page.getByRole('button', { name: '切换信号状态' }).click();
await page.waitForTimeout(400);
const syncBtn = page.getByRole('button', { name: '立即同步到合作社' });
await syncBtn.scrollIntoViewIfNeeded();
await syncBtn.click();
await page.waitForTimeout(3500);
const syncMsg = await page.locator('body').innerText().catch(() => '');
const hasOk = /同步完成/.test(syncMsg);
check('上线后同步成功完成', hasOk);
check('同步日志包含推送记录', /推送 \d+ 条记录成功/.test(syncMsg));

// 6) 新羔羊已在服务端
const serverStat = await page.getByText(/服务端羔羊/).locator('..').textContent().catch(() => '');
check('服务端统计可见', serverStat.includes('服务端羔羊'));

const fatalErrors = pageErrors.filter((e) =>
  !/favicon|Download the React DevTools|expo-dev-launcher|node:http/i.test(e));
check('闭环全程无未捕获 JS 错误', fatalErrors.length === 0,
  fatalErrors.length ? fatalErrors.slice(0, 2).join(' | ') : '');

await browser.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} 项闭环检查通过`);
process.exit(failed.length ? 1 : 0);
