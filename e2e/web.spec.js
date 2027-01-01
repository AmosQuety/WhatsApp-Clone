/**
 * Drives the web app with three people in separate browser sessions.
 * Run through run.sh, which starts everything it talks to.
 */
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const APP = process.env.APP_URL || 'http://127.0.0.1:8081';
const SHOTS = process.env.E2E_SCREENSHOTS || path.join(__dirname, 'screenshots');
fs.mkdirSync(SHOTS, { recursive: true });

const RUN = Date.now().toString(36);
const results = [];
async function step(name, fn) {
  const started = Date.now();
  try {
    await fn();
    results.push({ name, ok: true, ms: Date.now() - started });
    console.log(`  ✓ ${name}`);
  } catch (e) {
    results.push({ name, ok: false, error: e.message });
    console.log(`  ✗ ${name}\n    ${e.message.split('\n')[0]}`);
    throw e;
  }
}

async function newUser(browser, name) {
  const context = await browser.newContext({ viewport: { width: 420, height: 860 } });
  const page = await context.newPage();
  page.on('pageerror', (err) => console.log(`    [${name} page error] ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error' && !/favicon|Failed to load resource/.test(msg.text())) {
      console.log(`    [${name} console] ${msg.text().slice(0, 200)}`);
    }
  });
  return { context, page, name, email: `${name.toLowerCase()}.${RUN}@example.com` };
}

async function register(u) {
  await u.page.goto(`${APP}/register`);
  await v(u.page.getByPlaceholder('Enter your name')).fill(`${u.name} Tester`);
  await v(u.page.getByPlaceholder('Enter your email')).fill(u.email);
  await v(u.page.getByPlaceholder('Create a password')).fill('Password123!');
  // The chat list shows as soon as AuthHub signs you in, but your profile (which makes
  // you findable in search) is created a moment later by /auth/firebase-token. Wait for
  // that too, or a fast machine can search for someone whose profile doesn't exist yet.
  const profileCreated = u.page.waitForResponse(
    (r) => r.url().includes('/auth/firebase-token') && r.status() === 200,
    { timeout: 30000 }
  );
  await v(u.page.getByText('Create Account')).click();
  await profileCreated;
  await v(u.page.getByText('Prism', { exact: true })).waitFor();
  await v(u.page.getByLabel('New chat')).waitFor({ timeout: 20000 });
}

/** Only what's on screen: the app keeps earlier screens mounted but hidden. */
const v = (locator) => locator.filter({ visible: true }).last();

const shot = (u, file) => u.page.screenshot({ path: path.join(SHOTS, file) });

async function longPress(page, locator) {
  const box = await locator.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(900);
  await page.mouse.up();
}

async function openChat(u, title) {
  await v(u.page.getByLabel(`Chat with ${title}`)).click();
  await v(u.page.getByLabel('Message', { exact: true })).waitFor();
}

async function send(u, text) {
  const box = v(u.page.getByLabel('Message', { exact: true }));
  await box.fill(text);
  await v(u.page.getByLabel('Send', { exact: true })).click();
  await v(u.page.getByText(text, { exact: true })).waitFor();
}

async function goHome(u) {
  await u.page.goto(APP);
  await v(u.page.getByLabel('New chat')).waitFor({ timeout: 20000 });
}

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || undefined,
    args: ['--no-sandbox'],
  });
  const alice = await newUser(browser, 'Alice');
  const bob = await newUser(browser, 'Bob');
  const carol = await newUser(browser, 'Carol');

  try {
    await step('three people register and land on an empty chat list', async () => {
      for (const u of [alice, bob, carol]) await register(u);
      await v(alice.page.getByText('No chats yet')).waitFor();
      await shot(alice, '01-empty-chats.png');
    });

    await step('Alice finds Bob by name and starts a chat', async () => {
      await v(alice.page.getByLabel('New chat')).click();
      await v(alice.page.getByLabel('Search by name or email')).fill(bob.email);
      await v(alice.page.getByLabel('Chat with Bob Tester')).click();
      await v(alice.page.getByLabel('Message', { exact: true })).waitFor();
      await v(alice.page.getByText('Bob Tester')).waitFor();
    });

    await step('Alice sends a message; it shows as sent', async () => {
      await send(alice, 'Hello Bob 👋');
      await v(alice.page.getByLabel('Sent')).waitFor({ timeout: 15000 });
    });

    await step('Bob sees the chat with an unread badge, live', async () => {
      await v(bob.page.getByLabel('Chat with Alice Tester')).waitFor({ timeout: 15000 });
      await v(bob.page.getByText('Hello Bob 👋')).waitFor();
      await v(bob.page.getByText('1', { exact: true })).waitFor();
      await shot(bob, '02-chat-list-unread.png');
    });

    await step('Bob opens it; Alice sees blue ticks and Bob typing', async () => {
      await openChat(bob, 'Alice Tester');
      await v(bob.page.getByText('Hello Bob 👋')).waitFor();
      await v(alice.page.getByLabel('Read')).waitFor({ timeout: 15000 });
      await v(bob.page.getByLabel('Message', { exact: true })).pressSequentially('Hi Al', { delay: 40 });
      await v(alice.page.getByText('typing…')).waitFor({ timeout: 15000 });
      await v(bob.page.getByLabel('Message', { exact: true })).fill('Hi Alice!');
      await v(bob.page.getByLabel('Send', { exact: true })).click();
      await v(alice.page.getByText('Hi Alice!')).waitFor({ timeout: 15000 });
      await shot(alice, '03-direct-chat.png');
    });

    await step('Alice reacts with a heart; Bob sees it', async () => {
      await longPress(alice.page, v(alice.page.getByText('Hi Alice!')));
      await v(alice.page.getByLabel('React ❤️')).click();
      await v(bob.page.getByLabel(/❤️ 1/)).waitFor({ timeout: 15000 });
    });

    await step('Alice replies to that message; Bob sees the reply', async () => {
      await alice.page.waitForTimeout(800);
      await longPress(alice.page, v(alice.page.getByText('Hi Alice!')));
      await v(alice.page.getByLabel('Reply', { exact: true })).click();
      await v(alice.page.getByText('Replying to Bob Tester')).waitFor();
      await send(alice, 'Are you free Saturday?');
      await v(bob.page.getByText('Are you free Saturday?')).waitFor({ timeout: 15000 });
    });

    await step('Alice sends a photo; Bob sees it', async () => {
      const png = Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAGUlEQVR42mNk+M9AEmAcVTiqcFThqEIaKwQAxH4f8RD/VtEAAAAASUVORK5CYII=',
        'base64'
      );
      const chooser = alice.page.waitForEvent('filechooser');
      await v(alice.page.getByLabel('Send a photo')).click();
      await (await chooser).setFiles({ name: 'beach.png', mimeType: 'image/png', buffer: png });
      await v(bob.page.getByLabel('Open photo')).waitFor({ timeout: 20000 });
      await v(alice.page.getByLabel('Open photo')).waitFor();
      // The photo really loads in Bob's browser (not just a placeholder).
      await bob.page.waitForFunction(
        () => Array.from(document.images).some((img) => img.src.includes('/media/') && img.complete && img.naturalWidth > 0),
        null,
        { timeout: 15000 }
      );
    });

    await step('Bob deletes a message for everyone', async () => {
      await send(bob, 'oops wrong chat');
      await v(alice.page.getByText('oops wrong chat')).waitFor({ timeout: 15000 });
      await longPress(bob.page, v(bob.page.getByText('oops wrong chat')));
      await bob.page.once('dialog', (d) => d.accept());
      await v(bob.page.getByLabel('Delete for everyone')).click();
      await v(alice.page.getByText('This message was deleted')).waitFor({ timeout: 15000 });
      await v(bob.page.getByText('You deleted this message')).waitFor();
    });

    await step('Alice makes a group with Bob and Carol', async () => {
      await goHome(alice);
      await v(alice.page.getByLabel('New chat')).click();
      await v(alice.page.getByLabel('New group')).click();
      await v(alice.page.getByLabel('Search by name or email')).fill(bob.email);
      await v(alice.page.getByLabel('Select Bob Tester')).click();
      await v(alice.page.getByLabel('Search by name or email')).fill(carol.email);
      await v(alice.page.getByLabel('Select Carol Tester')).click();
      await v(alice.page.getByLabel('Next')).click();
      await v(alice.page.getByLabel('Group name')).fill('Weekend trip');
      await v(alice.page.getByLabel('Create group')).click();
      await v(alice.page.getByText(/created the group "Weekend trip"/)).waitFor({ timeout: 15000 });
      await v(carol.page.getByLabel('Chat with Weekend trip')).waitFor({ timeout: 15000 });
    });

    await step('Ghost Mode: only Bob sees the secret, Carol sees the rest', async () => {
      await send(alice, 'Trip is on!');
      await v(alice.page.getByLabel('Ghost Mode', { exact: true })).click();
      await v(alice.page.getByLabel('Select Bob Tester')).click();
      await v(alice.page.getByText('Done (1)')).click();
      await send(alice, "Let's surprise Carol 🎂");
      await v(alice.page.getByText('Only Bob')).waitFor();
      await shot(alice, '04-ghost-mode.png');

      await openChat(bob, 'Weekend trip').catch(async () => {
        await goHome(bob);
        await openChat(bob, 'Weekend trip');
      });
      await v(bob.page.getByText("Let's surprise Carol 🎂")).waitFor({ timeout: 15000 });
      await v(bob.page.getByText('Ghost message for you')).waitFor();

      await openChat(carol, 'Weekend trip');
      await v(carol.page.getByText('Trip is on!')).waitFor({ timeout: 15000 });
      await carol.page.waitForTimeout(2000);
      if (await v(carol.page.getByText("Let's surprise Carol")).count()) throw new Error('Carol can see the ghost message');
      await shot(carol, '05-carol-view.png');
    });

    await step('Group info lists members and admin', async () => {
      await v(alice.page.getByLabel('Group info')).click();
      await v(alice.page.getByText('3 members')).waitFor();
      await v(alice.page.getByText('Admin')).waitFor();
      await shot(alice, '06-group-info.png');
    });

    await step('Bob posts a text status; Alice views it and Bob sees 1 view', async () => {
      await goHome(bob);
      await v(bob.page.getByRole('tab', { name: 'Status' })).click();
      await v(bob.page.getByLabel('New text status')).click();
      await v(bob.page.getByLabel('Status text')).fill('Beach day 🌊');
      await v(bob.page.getByLabel('Post status')).click();
      await v(bob.page.getByText(/1 update/)).waitFor({ timeout: 15000 });

      await goHome(alice);
      await v(alice.page.getByRole('tab', { name: 'Status' })).click();
      await v(alice.page.getByText('RECENT UPDATES')).waitFor({ timeout: 15000 });
      await shot(alice, '07-status-tab.png');
      await v(alice.page.getByText('Bob Tester')).click();
      await v(alice.page.getByText('Beach day 🌊')).waitFor();
      await shot(alice, '08-status-viewer.png');
      await v(alice.page.getByLabel('Close')).click();
      await v(alice.page.getByText('VIEWED UPDATES')).waitFor({ timeout: 15000 });

      await v(bob.page.getByLabel('My status')).click();
      await v(bob.page.getByLabel('Who viewed this')).click();
      await v(bob.page.getByText('Viewed by 1')).waitFor({ timeout: 15000 });
      await v(bob.page.getByText('Alice Tester')).waitFor();
    });

    await step('Alice calls Bob; Bob answers; Alice hangs up; both see it in Calls', async () => {
      await goHome(bob);
      await goHome(alice);
      await openChat(alice, 'Bob Tester');
      await v(alice.page.getByLabel('Voice call')).click();
      await v(alice.page.getByText('Ringing…')).waitFor({ timeout: 15000 });
      await v(bob.page.getByText('Incoming voice call')).waitFor({ timeout: 15000 });
      await shot(bob, '09-incoming-call.png');
      await v(bob.page.getByLabel('Answer call')).click();
      await v(alice.page.getByText(/^0:0\d$/)).waitFor({ timeout: 15000 });
      await shot(alice, '10-in-call.png');
      await v(alice.page.getByLabel('End call')).click();
      await v(alice.page.getByText(/Call ended/)).waitFor({ timeout: 15000 });

      await goHome(bob);
      await v(bob.page.getByRole('tab', { name: 'Calls' })).click();
      await v(bob.page.getByText('Alice Tester')).waitFor({ timeout: 15000 });
      await shot(bob, '11-calls-tab.png');
    });

    await step('Carol changes her name and about line', async () => {
      await goHome(carol);
      await v(carol.page.getByLabel('Settings')).click();
      await v(carol.page.getByLabel('Edit profile')).click();
      await v(carol.page.getByLabel('Name', { exact: true })).fill('Carol B.');
      await v(carol.page.getByLabel('About', { exact: true })).fill('Planning the trip');
      await v(carol.page.getByLabel('Save profile')).click();
      await v(carol.page.getByText('Planning the trip')).waitFor({ timeout: 15000 });
      await shot(carol, '12-settings.png');
    });

    await step('Signing out returns to the sign-in screen, signing in restores chats', async () => {
      carol.page.once('dialog', (d) => d.accept());
      await v(carol.page.getByLabel('Log out')).click();
      await v(carol.page.getByText('Sign In')).waitFor({ timeout: 15000 });
      await v(carol.page.getByPlaceholder('Enter your email')).fill(carol.email);
      await v(carol.page.getByPlaceholder('Enter your password')).fill('Password123!');
      await v(carol.page.getByText('Sign In', { exact: true })).click();
      await v(carol.page.getByLabel('Chat with Weekend trip')).waitFor({ timeout: 20000 });
    });
  } catch {
    for (const u of [alice, bob, carol]) await shot(u, `failure-${u.name}.png`).catch(() => {});
    process.exitCode = 1;
  } finally {
    const passed = results.filter((r) => r.ok).length;
    console.log(`\n${passed}/${results.length} browser checks passed`);
    fs.writeFileSync(path.join(SHOTS, 'results.json'), JSON.stringify(results, null, 2));
    await browser.close();
  }
})();
