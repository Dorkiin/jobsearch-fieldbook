import { createHash, randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

const endpoint = 'https://greenhouse.invalid/linden/jobs/101';
const form = `<style>body{font:17px system-ui;color:#192f34;background:#f2f5f6;max-width:560px;margin:4vh auto}
form{display:grid;gap:12px;padding:24px;background:white;border-radius:12px}
label{display:grid;gap:4px}input,select,button{padding:9px;font:inherit;border:1px solid #bdc9ce;border-radius:5px}
button{color:white;background:#165952}</style>
<h2 style="display:inline;font-size:17px">Linden Market</h2> · Fictional application #101<h1>Analytics Engineer</h1>
<form>
<label>First name<input required id="first_name"></label>
<label>Last name<input required id="last_name"></label>
<label>Email<input required id="email" type="email"></label>
<label>CV<input id="resume" required type="file"></label>
<label>Cover letter<input id="cover_letter" type="file"></label>
<label>Can you work hybrid in Berlin?<select required id="hybrid"><option></option><option>Yes</option><option>No</option></select></label>
<button>Submit application</button></form>
<script>
document.querySelector('form').onsubmit = async event => {
  event.preventDefault();
  const data = {};
  for (const field of event.target.elements) {
    if (field.id) data[field.id] = field.type === 'file' ? await field.files[0]?.text() || '' : field.value;
  }
  const response = await fetch('/receipt', {method:'POST', body:JSON.stringify(data)});
  if (response.ok) document.body.textContent = 'Application received ' + await response.text();
};
</script>`;

export function sandbox(browser, path, capture = null) {
  const db = new DatabaseSync(path);
  db.exec(`CREATE TABLE IF NOT EXISTS attempts (
    candidate TEXT PRIMARY KEY, digest TEXT, started TEXT DEFAULT CURRENT_TIMESTAMP,
    status TEXT DEFAULT 'pending', finished TEXT);
    CREATE TABLE IF NOT EXISTS receipts (candidate TEXT PRIMARY KEY, receipt TEXT, digest TEXT)`);
  const lookup = key => db.prepare('SELECT * FROM attempts WHERE candidate=?').get(key);
  function reconcile(key) {
    const attempt = lookup(key);
    if (!attempt) return null;
    const receipt = db.prepare('SELECT receipt FROM receipts WHERE candidate=? AND digest=?').get(key, attempt.digest);
    const status = receipt ? 'Confirmed ' + receipt.receipt : 'Uncertain. Check the sandbox receipt before taking further action.';
    db.prepare('UPDATE attempts SET status=?, finished=COALESCE(finished,CURRENT_TIMESTAMP) WHERE candidate=?').run(status, key);
    return status;
  }

  async function submit(packet, fault = '') {
    const { first_name, last_name, email, hybrid, resume, cover_letter } = packet;
    if (packet.id !== 'linden' || packet.company !== 'Linden Market' || packet.role !== 'Analytics Engineer'
        || ![first_name, last_name, email, resume].every(v => typeof v === 'string' && v.trim())
        || hybrid !== 'Yes' || typeof cover_letter !== 'string') return 'Manual review required.';
    const key = 'fictional-candidate/linden/101';
    const digest = createHash('sha256').update(JSON.stringify(packet)).digest('hex');
    const previous = lookup(key);
    if (previous) return 'Already attempted. ' + reconcile(key);
    const fields = { first_name, last_name, email, resume, cover_letter, hybrid };
    const context = await browser.newContext({ serviceWorkers: 'block' });
    await context.setOffline(true);
    let unexpected = false;
    let reserved = false;
    try {
      await context.route('**/*', async route => {
        const request = route.request();
        if (request.url() === endpoint && request.method() === 'GET') {
          return route.fulfill({ contentType: 'text/html', body: fault === 'challenge' ? '<p>CAPTCHA</p>' : form });
        }
        if (reserved && request.url() === new URL('/receipt', endpoint).href && request.method() === 'POST'
            && request.postData() === JSON.stringify(fields) && fault !== 'unknown') {
          const receipt = randomUUID();
          db.prepare('INSERT OR IGNORE INTO receipts VALUES (?,?,?)').run(key, receipt, digest);
          if (fault !== 'lost') return route.fulfill({ body: receipt });
        }
        if (fault !== 'lost' && fault !== 'unknown') unexpected = true;
        return route.abort();
      });
      const page = await context.newPage();
      if (capture) await page.setViewportSize({width:1280,height:900});
      page.setDefaultTimeout(3000);
      await page.goto(endpoint);
      if (await page.locator('iframe, input, select, textarea, button').count() !== 7
          || await page.locator('h1').textContent() !== packet.role || await page.locator('h2').textContent() !== packet.company)
        return 'Manual review required. Unexpected form or verification challenge.';
      for (const id of ['first_name', 'last_name', 'email']) await page.locator('#' + id).fill(fields[id]);
      await page.locator('#hybrid').selectOption(hybrid);
      for (const id of ['resume', 'cover_letter']) {
        if (fields[id]) await page.locator('#' + id).setInputFiles({
          name: id + '.txt', mimeType: 'text/plain', buffer: Buffer.from(fields[id]),
        });
      }
      if (!await page.locator('form').evaluate(el => el instanceof HTMLFormElement && el.checkValidity()))
        return 'Manual review required. Check your answers.';
      if (capture) await capture(page, 'Sandbox form', 'Playwright filled the approved answers and attached both files in an isolated browser.');
      reserved = !!db.prepare('INSERT OR IGNORE INTO attempts(candidate,digest) VALUES (?,?)').run(key, digest).changes;
      if (!reserved) return 'Already attempted. Check the original receipt.';
      await page.getByRole('button', { name: 'Submit application' }).click();
      await page.getByText(/^Application received /).waitFor();
    } catch {
      if (!reserved) return 'Manual review required. Form unavailable.';
    } finally {
      await context.close();
      if (unexpected) throw Error('Unexpected sandbox request');
    }
    return reconcile(key);
  }
  return { submit, db };
}