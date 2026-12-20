// Run from the project root with make test-integration.
const assert = require('node:assert/strict');
const {execFileSync, spawn} = require('node:child_process');
const {once} = require('node:events');
const {readFileSync} = require('node:fs');
const net = require('node:net');
const {test} = require('node:test');
const {setTimeout: delay} = require('node:timers/promises');
const {chromium} = require('playwright-core');

async function start(t) {
  const db = 'enfist_http_' + process.pid + '_' + Date.now();
  const env = {...process.env, PGDATABASE: db};
  execFileSync('createdb', ['--maintenance-db=postgres', db]);
  let server;
  t.after(async () => {
    if (server?.pid && server.exitCode === null && !server.signalCode) {
      const done = once(server, 'exit');
      server.kill();
      await done;
    }
    execFileSync('dropdb', ['--maintenance-db=postgres', db]);
  });
  execFileSync('make', ['db-init', 'PGDATABASE=' + db], {env});

  const socket = net.createServer().listen(0, '127.0.0.1');
  await once(socket, 'listening');
  const address = '127.0.0.1:' + socket.address().port;
  await new Promise(resolve => socket.close(resolve));
  server = spawn(env.APISITE || 'apisite', [
    '--http.listen=' + address, '--api.dsn=postgres://', '--rpc.prefix=/rpc', '--http.max_body_bytes=4096'
  ], {env, stdio: 'inherit'});
  await once(server, 'spawn');
  const base = 'http://' + address;
  for (let i = 0; i < 100; i++) {
    if (server.exitCode !== null) throw new Error('apisite exited during startup');
    const response = await fetch(base + '/rpc/tag_count').catch(() => null);
    if (response?.ok && await response.json() === 0) return {base, env};
    await delay(50);
  }
  throw new Error('apisite did not start on an empty database');
}

test('EnFiSt on PostgreSQL', async t => {
  const {base, env} = await start(t);
  async function rpc(path, data) {
    const response = await fetch(base + '/rpc/' + path, data === undefined ? {} : {
      method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(data)
    });
    assert.equal(response.status, 200, path);
    return response.json();
  }

  await t.test('standalone server serves the pinned Narra assets locally', async () => {
    for (const [path, source] of [
      ['css/dcape.css', 'css/dcape.css'],
      ['js/own/theme.js', 'js/theme.js'],
      ['images/github.svg', 'images/github.svg']
    ]) {
      const response = await fetch(base + '/' + path, {redirect: 'error'});
      assert.equal(response.status, 200, path);
      assert.deepEqual(Buffer.from(await response.arrayBuffer()), readFileSync('narra/html/' + source), path);
    }
  });

  await t.test('RPC writes, dcape requests, HTTP errors and request isolation', async () => {
    const files = Array.from({length: 26}, (_, i) => ({
      code: 'file' + String(i).padStart(2, '0'), data: 'TOKEN=secret-' + i + ';'
    }));
    for (const file of files) assert.equal(await rpc('tag_set', file), true);
    const response = await fetch(base + '/rpc/tag_set', {
      method: 'POST', headers: {'Content-Type': 'application/x-www-form-urlencoded'},
      body: JSON.stringify(files[0])
    });
    assert.equal(await response.json(), false);
    assert.equal(await rpc('tag_vars?code=file00'), files[0].data);
    assert.equal(await rpc('tag_append', {code: 'file00', data: 'MORE=1'}), true);
    assert.equal(await rpc('tag_count?mask=^file'), 26);
    assert.equal((await rpc('tag?lim=1'))[0].data, null);
    await Promise.all(files.map(async file => {
      const html = await (await fetch(base + '/env?code=' + file.code)).text();
      assert.ok(html.includes(file.data));
      assert.equal(html.match(/TOKEN=/g).length, 1);
    }));
    for (const [path, status] of [
      ['/env', 400], ['/env?code=', 400], ['/?sort=bad', 400], ['/?off=-1', 400],
      ['/?lim=0', 400], ['/rpc/tag_set', 405], ['/api/func_args/?code=tag', 404],
      ['/missing', 404], ['/?mask=&sort=&lim=25', 200]
    ]) assert.equal((await fetch(base + path)).status, status, path);
  });

  const browser = await chromium.launch({executablePath: process.env.CHROMIUM_PATH});
  t.after(() => browser.close());
  const context = await browser.newContext();
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  // Simulate dcape StripPrefix. A link escaping /conf/ must fail in this browser.
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== base || !url.pathname.startsWith('/conf/')) return route.abort();
    url.pathname = url.pathname.slice('/conf'.length);
    return route.continue({url: url.href});
  });
  const home = base + '/conf/';
  const button = name => page.getByRole('button', {name, exact: true});
  const status = text => page.getByRole('status').filter({hasText: text}).waitFor();

  await t.test('theme follows the system until a manual choice, shared with narra', async () => {
    const background = selector => page.locator(selector).evaluate(el => getComputedStyle(el).backgroundColor);
    await page.emulateMedia({colorScheme: 'light'});
    await page.goto(home);
    const light = await background('html');
    const lightTable = await background('table');
    const lightHeader = await background('header');
    assert.equal(await background('footer'), lightHeader);
    assert.notEqual(lightHeader, light);
    assert.notEqual(lightHeader, lightTable);
    await page.emulateMedia({colorScheme: 'dark'});
    await button('Switch to light theme').waitFor();
    const dark = await background('html');
    assert.notEqual(dark, light);
    assert.notEqual(await background('table'), lightTable);
    assert.equal(await page.evaluate(() => localStorage.getItem('narra-theme')), null);

    await button('Switch to light theme').click();
    assert.equal(await background('html'), light);
    assert.equal(await page.evaluate(() => localStorage.getItem('narra-theme')), 'light');
    await page.goto(home + 'api/?nsp=enfist');
    assert.equal(await background('html'), light);
    await page.goto(home + 'env?code=file00');
    const editor = page.getByLabel('Contents');
    await editor.fill('unsaved edit');
    const lightEditor = await background('textarea');
    await button('Switch to dark theme').press('Enter');
    assert.notEqual(await background('textarea'), lightEditor);
    assert.equal(await editor.inputValue(), 'unsaved edit');
    await page.emulateMedia({colorScheme: 'light'});
    await page.reload();
    assert.equal(await background('html'), dark);

    const other = await context.newPage();
    try {
      await other.goto(base + '/');
      await other.evaluate(() => localStorage.removeItem('narra-theme'));
      await button('Switch to dark theme').waitFor();
      assert.equal(await background('html'), light);
    } finally {
      await other.close();
    }
  });

  await t.test('theme toggle works without access to local storage', async () => {
    const isolated = await browser.newPage({colorScheme: 'light'});
    try {
      await isolated.addInitScript(() => {
        Object.defineProperty(window, 'localStorage', {get() { throw new Error('Blocked'); }});
      });
      await isolated.goto(base + '/');
      const toggle = isolated.locator('#theme-toggle');
      await toggle.click();
      assert.equal(await isolated.locator('html').getAttribute('data-theme'), 'dark');
      await toggle.click();
      assert.equal(await isolated.locator('html').getAttribute('data-theme'), 'light');
    } finally {
      await isolated.close();
    }
  });

  await t.test('responsive layout and API method cards', async () => {
    const original = page.viewportSize();
    const height = 800;
    try {
      for (const width of [1440, 768, 360, 320]) {
        await page.setViewportSize({width, height});
        await page.goto(home + '?mask=^missing$');
        const header = page.locator('header');
        const footer = page.locator('footer');
        assert.deepEqual(await header.locator('a').allTextContents(), ['DCAPE', 'EnFiSt', 'API']);
        const github = footer.getByRole('link', {name: 'EnFiSt on GitHub'});
        assert.equal(await github.getAttribute('href'), 'https://github.com/apisite/app-enfist');
        assert.match(await footer.textContent(), /apisite \S+/);
        for (const bar of [header, footer]) {
          const box = await bar.boundingBox();
          assert.equal(box.x, 0);
          assert.equal(box.width, width);
        }
        const brand = await header.locator('.brand').boundingBox();
        const api = await header.getByRole('link', {name: 'API'}).boundingBox();
        const toggle = await header.getByRole('button').boundingBox();
        const repo = await github.boundingBox();
        assert.ok(brand.x < width / 4 && api.x > width / 2 && toggle.x > api.x);
        assert.ok(brand.x + brand.width < api.x && brand.y < api.y + api.height && api.y < brand.y + brand.height);
        assert.ok(repo.x + repo.width > width / 2);
        const bottom = await footer.boundingBox();
        assert.equal(bottom.y + bottom.height, height);
        assert.ok((await page.getByLabel('Mask').boundingBox()).width >= 160);

        await header.getByRole('link', {name: 'API'}).click();
        await page.getByRole('heading', {name: 'API methods'}).waitFor();
        assert.deepEqual(await header.locator('.brand a').evaluateAll(links => links.map(a => a.href)),
          [base + '/', home]);
        await github.locator('img').evaluate(img => img.decode());
        const columns = await page.locator('.methods tbody tr').first().locator('td').evaluateAll(
          cells => cells.map(cell => getComputedStyle(cell).whiteSpace));
        assert.equal(columns.pop(), 'normal', 'Description can wrap');
        assert.deepEqual(columns, Array(8).fill('nowrap'));
        const methods = page.locator('.methods tbody tr');
        const first = await methods.nth(0).boundingBox();
        const second = await methods.nth(1).boundingBox();
        assert.ok(await page.locator('.scroll').evaluate(el => el.scrollWidth === el.clientWidth));
        if (width === 1440) {
          assert.ok(await page.locator('.methods thead').isVisible());
          assert.equal(first.x, second.x);
          assert.ok(second.y > first.y);
        } else {
          assert.equal(first.y === second.y, width === 768);
          assert.ok(await methods.evaluateAll(rows => rows.every(row =>
            getComputedStyle(row).display === 'grid' &&
            [...row.cells].every(cell => cell.scrollWidth <= cell.clientWidth))));
          const labels = await methods.first().locator('[data-label]').evaluateAll(cells =>
            cells.map(cell => getComputedStyle(cell, '::before').content));
          const headings = await page.locator('.methods th').allTextContents();
          assert.deepEqual(labels, headings.slice(1, -1).map(text => JSON.stringify(text)));
          for (const method of ['func_args', 'func_result']) {
            const link = page.locator('a[href="rpc/' + method + '?code=tag"]');
            assert.ok(await link.isVisible());
            assert.equal(await link.evaluate(a => a.href), home + 'rpc/' + method + '?code=tag');
          }
        }
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      }
    } finally {
      await page.setViewportSize(original);
    }
  });

  await t.test('editor keeps Delete and Reset on the left and Save on the right', async () => {
    const original = page.viewportSize();
    try {
      for (const width of [320, 1440]) {
        await page.setViewportSize({width, height: 800});
        for (const existing of [false, true]) {
          await page.goto(home + 'env?code=' + (existing ? 'file00' : 'new-file'));
          const bar = page.locator('#editForm .toolbar');
          const actions = bar.getByRole('button');
          assert.deepEqual(await actions.allTextContents(), existing ? ['Delete', 'Reset', 'Save'] : ['Reset', 'Save']);
          const bounds = await bar.boundingBox();
          const reset = await button('Reset').boundingBox();
          const save = await button('Save').boundingBox();
          assert.equal(reset.y, save.y);
          assert.ok(reset.x + reset.width < save.x);
          assert.equal(save.x + save.width, bounds.x + bounds.width);
          if (existing) {
            const remove = await button('Delete').boundingBox();
            assert.equal(remove.x, bounds.x);
            assert.equal(remove.y, save.y);
            const gap = await bar.evaluate(el => parseFloat(getComputedStyle(el).columnGap));
            assert.equal(reset.x, remove.x + remove.width + gap);
          } else {
            assert.equal(reset.x, bounds.x);
          }
        }
      }
    } finally {
      await page.setViewportSize(original);
    }
  });

  await t.test('list, sort, count, pager and API links under /conf/', async () => {
    await page.goto(home);
    assert.equal(await page.locator('tbody tr').count(), 25);
    assert.ok(!(await page.content()).includes('TOKEN='));
    await page.getByLabel('Mask').fill('^file');
    await page.getByLabel('Sort').selectOption('1');
    await button('Show').click();
    await page.getByText('Rows 1–25 of 26').waitFor();
    assert.equal(await page.locator('tbody a').first().textContent(), 'file25');
    await page.getByRole('link', {name: 'Next'}).click();
    await page.getByText('Rows 26–26 of 26').waitFor();
    assert.equal(await page.locator('tbody a').textContent(), 'file00');
    await page.getByLabel('Rows').selectOption('500');
    await button('Show').click();
    await page.getByText('Rows 1–26 of 26').waitFor();
    assert.equal(await page.getByLabel('Rows').inputValue(), '500');
    await page.goto(home + 'api/?nsp=enfist');
    assert.equal(await page.locator('tbody tr').count(), 6);
    for (const method of ['func_args', 'func_result']) {
      const link = page.locator('a[href="rpc/' + method + '?code=tag"]');
      const url = await link.evaluate(a => a.href);
      assert.equal(url, home + 'rpc/' + method + '?code=tag');
      const rows = await page.evaluate(async url => (await fetch(url)).json(), url);
      assert.ok(rows.length > 0);
    }
    await page.locator('header').getByRole('link', {name: 'EnFiSt'}).click();
    assert.equal(page.url(), home);
  });

  await t.test('editor preserves text and saved state across success and failure', async () => {
    const tag = 'name + & "тест"';
    const file = '\nA=</textarea><b>literal</b>\nB=&<>\n';
    await page.getByLabel('Tag', {exact: true}).fill(tag);
    await button('Create').click();
    const src = page.getByLabel('Contents');
    const remove = page.locator('#delete');
    assert.ok(await remove.isHidden());
    await src.fill('x'.repeat(4200));
    await button('Save').click();
    await status('File too large.');
    assert.ok(await remove.isHidden());
    await button('Reset').click();
    assert.equal(await src.inputValue(), '');
    assert.ok(await button('Reset').isDisabled());
    await src.fill(file);
    await button('Save').click();
    await status('Saved.');
    assert.ok(await remove.isVisible());
    assert.ok(await remove.isEnabled());
    assert.ok(await button('Reset').isDisabled());
    await page.reload();
    assert.equal(await src.inputValue(), file);
    assert.equal(await page.locator('b').count(), 0);
    await src.fill('SAVED=2');
    await button('Save').click();
    await status('Saved.');
    await src.fill('x'.repeat(4200));
    await button('Save').click();
    await status('File too large.');
    assert.equal((await src.inputValue()).length, 4200);
    assert.ok(await button('Save').isEnabled());
    await button('Reset').click();
    assert.equal(await src.inputValue(), 'SAVED=2');
    assert.ok(await button('Reset').isDisabled());
    assert.ok(await button('Save').isDisabled());
    assert.equal(await page.getByRole('status').textContent(), '');
    assert.equal(await rpc('tag_vars?code=' + encodeURIComponent(tag)), 'SAVED=2');
    const name = page.getByLabel('Tag', {exact: true});
    await name.fill('file00');
    assert.ok(await button('Delete').isDisabled());
    await button('Reset').click();
    assert.equal(await name.inputValue(), tag);
    page.once('dialog', dialog => dialog.accept());
    await button('Delete').click();
    await page.waitForURL(home);
    assert.equal(await rpc('tag_vars?code=' + encodeURIComponent(tag)), null);
    await page.goto(home + 'env?code=file01');
    await rpc('tag_del', {code: 'file01'});
    page.once('dialog', dialog => dialog.accept());
    await button('Delete').click();
    await status('File was not found.');
    assert.equal(page.url(), home + 'env?code=file01');
  });

  await t.test('new files require a nonblank tag and nonblank contents', async () => {
    await page.goto(home + 'env?code=blank-draft');
    const name = page.getByLabel('Tag', {exact: true});
    const src = page.getByLabel('Contents');
    const save = button('Save');
    assert.ok(await save.isDisabled());
    await src.fill(' \t\n');
    assert.ok(await save.isDisabled());
    await name.press('Enter');
    assert.equal(await rpc('tag_vars?code=blank-draft'), null);
    await src.fill('KEY=');
    assert.ok(await save.isEnabled());
    for (const tag of ['', '   ']) {
      await name.fill(tag);
      assert.ok(await save.isDisabled());
    }
    await button('Reset').click();
    assert.equal(await name.inputValue(), 'blank-draft');
    assert.equal(await src.inputValue(), '');
    assert.ok(await save.isDisabled());
  });

  await t.test('clearing a saved file requires confirmation and keeps the file', async t => {
    const tag = 'clear-test';
    const original = '  KEY=value  \n';
    await page.goto(home + 'env?code=' + tag);
    const src = page.getByLabel('Contents');
    const name = page.getByLabel('Tag', {exact: true});
    const save = button('Save');
    await src.fill(original);
    await save.click();
    await status('Saved.');
    assert.ok(await save.isDisabled());

    let accept = false;
    const prompts = [];
    const handleDialog = dialog => {
      prompts.push(dialog.message());
      return accept ? dialog.accept() : dialog.dismiss();
    };
    page.on('dialog', handleDialog);
    t.after(() => page.off('dialog', handleDialog));

    for (const blank of ['', ' \t\n']) {
      await src.fill(blank);
      assert.ok(await save.isEnabled());
      await save.click();
      assert.match(prompts.shift(), /Clear.*clear-test/);
      assert.equal(await src.inputValue(), blank);
      assert.ok(await save.isEnabled());
      assert.equal(await rpc('tag_vars?code=' + tag), original);
      await button('Reset').click();
      assert.equal(await src.inputValue(), original);
      assert.ok(await save.isDisabled());
    }

    await src.fill('');
    await name.fill('another-file');
    assert.ok(await save.isDisabled());
    await name.fill(tag);
    accept = true;
    await name.press('Enter');
    assert.match(prompts.shift(), /Clear.*clear-test/);
    await status('Saved.');
    assert.equal(await rpc('tag_vars?code=' + tag), '');
    assert.ok(await save.isDisabled());
    assert.ok(await button('Reset').isDisabled());
    await page.reload();
    assert.equal(await src.inputValue(), '');
    assert.ok(await button('Delete').isEnabled());
    assert.ok(await save.isDisabled());
    await src.fill('NEW=1');
    assert.ok(await save.isEnabled());
    await button('Reset').click();
    assert.equal(await src.inputValue(), '');
  });

  await t.test('an unsuccessful delete keeps the original file and unsaved edits', async () => {
    execFileSync('psql', ['-Xq', '-v', 'ON_ERROR_STOP=1', '-c',
      "INSERT INTO pers.enfist_tag(code, alias_for) VALUES ('alias', 'file00')"], {env});
    await page.goto(home + 'env?code=file00');
    const src = page.getByLabel('Contents');
    const original = await src.inputValue();
    assert.ok(original.includes('MORE=1'));
    await src.fill('unsaved');
    page.once('dialog', dialog => dialog.accept());
    await button('Delete').click();
    await status('Request failed');
    assert.equal(page.url(), home + 'env?code=file00');
    assert.equal(await src.inputValue(), 'unsaved');
    assert.ok(await button('Save').isEnabled());
    assert.equal(await rpc('tag_vars?code=alias'), original);
  });
});
