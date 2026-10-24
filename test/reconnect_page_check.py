import asyncio
import os
from pathlib import Path
import time

from playwright.async_api import async_playwright


CHROME = '/opt/.devin/chrome/chrome/linux-137.0.7118.2/chrome-linux64/chrome'
BASE_URL = f"http://localhost:{os.environ.get('PORT', '3000')}"
SCREENSHOT = Path('/home/ubuntu/shots/reconnect_respond_selection_1280x800.png')
FAILURE_SCREENSHOT = Path('/home/ubuntu/shots/reconnect_offline_failure_1280x800.png')

TOAST_INIT = """
window.__reconnectToasts = [];
window.__reconnectNetworkEvents = [];
window.__reconnectSocketEvents = [];
window.__reconnectJoinEvents = [];
let reconnectIo;
Object.defineProperty(window, 'io', {
  configurable: true,
  get: () => reconnectIo,
  set: (factory) => {
    const wrapped = (...args) => {
      const socket = factory(...args);
      window.__reconnectTestSocket = socket;
      socket.on('connect', () => window.__reconnectSocketEvents.push({
        timestamp: new Date().toISOString(), type: 'connect'
      }));
      socket.on('disconnect', (reason) => window.__reconnectSocketEvents.push({
        timestamp: new Date().toISOString(), type: 'disconnect', reason
      }));
      socket.onAnyOutgoing((event, payload) => {
        if (event === 'join') window.__reconnectJoinEvents.push({
          timestamp: new Date().toISOString(),
          name: payload?.name || null,
          code: payload?.code || null,
        });
      });
      return socket;
    };
    Object.assign(wrapped, factory);
    reconnectIo = wrapped;
  },
});
window.addEventListener('offline', () => window.__reconnectNetworkEvents.push({
  timestamp: new Date().toISOString(), type: 'offline'
}));
window.addEventListener('online', () => window.__reconnectNetworkEvents.push({
  timestamp: new Date().toISOString(), type: 'online'
}));
const attachToastObserver = () => {
  const target = document.querySelector('#toast');
  if (!target || target.__observed) return;
  target.__observed = true;
  new MutationObserver((records) => {
    for (const record of records) {
      for (const node of record.addedNodes) {
        if (node.nodeType === 1 && node.matches('.toast-item')) {
          window.__reconnectToasts.push({
            timestamp: new Date().toISOString(),
            text: node.textContent.trim(),
          });
        }
      }
    }
  }).observe(target, { childList: true });
};
new MutationObserver(attachToastObserver).observe(document, {
  childList: true,
  subtree: true,
});
"""

async def wait_for_log_change(page, before):
    await page.wait_for_function(
        "(text) => document.querySelector('#gameLog').innerText !== text",
        arg=before,
        timeout=15000,
    )


async def play_open_turn(page):
    await page.wait_for_function(
        "document.querySelectorAll('#hand .tile').length > 0",
        timeout=15000,
    )
    tile_ids = await page.locator('#hand .tile').evaluate_all(
        "(tiles) => tiles.map((tile) => tile.dataset.tid)",
    )
    for tile_id in tile_ids:
        await page.locator(f'#hand .tile[data-tid="{tile_id}"]').click()
        await page.wait_for_timeout(80)
        attacks = page.locator('#hand .tile.legal')
        if await attacks.count():
            before = await page.locator('#gameLog').inner_text()
            await attacks.first.click()
            await page.locator('#actionButtons .btn-primary').click()
            await wait_for_log_change(page, before)
            return
        facedown = page.locator('#hand .tile.sel-down')
        if await facedown.count():
            await facedown.click()
    diagnostic = await page.evaluate(
        """() => ({
          tiles: [...document.querySelectorAll('#hand .tile')].map((tile) => ({
            id: tile.dataset.tid,
            classes: tile.className,
          })),
          actionbar: document.querySelector('#actionbar')?.innerText || '',
          toasts: window.__reconnectToasts,
        })""",
    )
    await page.screenshot(path=str(FAILURE_SCREENSHOT))
    raise AssertionError(f'no legal open pair was selectable: {diagnostic}')


async def wait_for_respond_turn(page):
    deadline = time.monotonic() + 240
    while time.monotonic() < deadline:
        continue_button = page.locator('#dcCont')
        if await continue_button.count() and await continue_button.is_visible():
            before = await page.locator('#gameLog').inner_text()
            await continue_button.click()
            await wait_for_log_change(page, before)
            continue

        next_button = page.locator('#btnNext')
        if await next_button.count() and await next_button.is_visible() and await next_button.is_enabled():
            before = await page.locator('#gameLog').inner_text()
            await next_button.click()
            await wait_for_log_change(page, before)
            continue

        pass_button = page.locator('#actionButtons .btn-ghost')
        if await pass_button.count() and await pass_button.is_enabled():
            if await page.locator('#hand .tile.legal').count():
                return
            before = await page.locator('#gameLog').inner_text()
            await pass_button.click()
            await wait_for_log_change(page, before)
            continue

        primary = page.locator('#actionButtons .btn-primary')
        if await primary.count() and not await pass_button.count():
            await play_open_turn(page)
            continue
        await page.wait_for_timeout(100)
    raise AssertionError('timed out waiting for a human respond turn with legal receives')


async def main():
    async with async_playwright() as playwright:
        browser = await playwright.chromium.launch(
            executable_path=CHROME,
            headless=True,
        )
        context = await browser.new_context(viewport={'width': 1280, 'height': 800})
        page = await context.new_page()
        page_errors = []
        console_errors = []
        websocket_closes = []
        page.on(
            'websocket',
            lambda ws: ws.on('close', lambda: websocket_closes.append({
                'timestamp': time.time(),
                'url': ws.url,
            })),
        )
        page.on('pageerror', lambda error: page_errors.append(str(error)))
        page.on(
            'console',
            lambda message: console_errors.append(message.text) if message.type == 'error' else None,
        )
        await page.add_init_script(TOAST_INIT)
        try:
            await page.goto(BASE_URL, wait_until='domcontentloaded')
            await page.locator('#nameInput').fill('Reconnect UI')
            await page.locator('#btnCreate').click()
            await page.locator('#screen-lobby:not(.hidden)').wait_for()
            for _ in range(3):
                await page.locator('#btnAddBot').click()
                await page.wait_for_timeout(100)
            await page.wait_for_function("!document.querySelector('#btnStart').disabled")
            await page.locator('#btnStart').click()
            await page.locator('#screen-game:not(.hidden)').wait_for()
            await wait_for_respond_turn(page)

            await page.locator('#btnChatToggle').click()
            await page.locator('#chatPanel:not(.hidden)').wait_for()
            await page.locator('#gameRenameInput').fill('Renamed User')
            await page.locator('#btnRenameGame').click()
            await page.wait_for_function(
                "JSON.parse(localStorage.getItem('pgoita')).name === 'Renamed User'",
            )
            await page.locator('#btnChatToggle').click()

            await context.set_offline(True)
            await page.evaluate(
                """() => {
                  const engine = window.__reconnectTestSocket?.io?.engine;
                  if (!engine) throw new Error('test could not access the Socket.IO transport');
                  engine.close();
                }""",
            )
            try:
                await page.wait_for_function(
                    """() => {
                      const pass = document.querySelector('#actionButtons .btn-ghost');
                      return pass && pass.disabled
                        && document.querySelector('.reconnecting-hint');
                    }""",
                    timeout=15000,
                )
            except Exception:
                diagnostic = await page.evaluate(
                    """() => ({
                      online: navigator.onLine,
                      actionButtons: [...document.querySelectorAll('#actionButtons button')]
                        .map((button) => ({text: button.textContent.trim(), disabled: button.disabled})),
                      hint: document.querySelector('.reconnecting-hint')?.textContent || null,
                      toasts: window.__reconnectToasts,
                      networkEvents: window.__reconnectNetworkEvents,
                      socketEvents: window.__reconnectSocketEvents,
                    })""",
                )
                print(f'OFFLINE DIAGNOSTIC: {diagnostic}')
                print(f'WebSocket closes: {websocket_closes}')
                await page.screenshot(path=str(FAILURE_SCREENSHOT))
                raise
            await page.wait_for_timeout(3000)
            await context.set_offline(False)
            await page.wait_for_function(
                    """() => {
                      const pass = document.querySelector('#actionButtons .btn-ghost');
                      return pass && !pass.disabled && !document.querySelector('.reconnecting-hint');
                }""",
                timeout=45000,
            )
            join_events = await page.evaluate('window.__reconnectJoinEvents')
            if not any(event['name'] == 'Renamed User' for event in join_events):
                raise AssertionError(f'rejoin did not send the saved renamed name: {join_events}')

            receive_ids = await page.locator('#hand .tile.legal').evaluate_all(
                "(tiles) => tiles.map((tile) => tile.dataset.tid)",
            )
            selected = False
            for tile_id in receive_ids:
                receive = page.locator(f'#hand .tile[data-tid="{tile_id}"]')
                await receive.click()
                await page.wait_for_timeout(100)
                attack = page.locator('#hand .tile.legal').first
                if await page.locator('#hand .tile.legal').count():
                    await attack.click()
                    if await page.locator('#hand .tile.selected').count() >= 2:
                        selected = True
                        break
                selected_receive = page.locator('#hand .tile.selected').first
                if await selected_receive.count():
                    await selected_receive.click()
            if not selected:
                raise AssertionError('could not select a respond receive/attack pair')

            selected_styles = await page.locator('#hand .tile.selected').evaluate_all(
                """(tiles) => tiles.map((tile) => ({
                  id: tile.dataset.tid,
                  transform: getComputedStyle(tile).transform,
                  raised: new DOMMatrixReadOnly(getComputedStyle(tile).transform).m42 < 0,
                  boxShadow: getComputedStyle(tile).boxShadow,
                  top: tile.getBoundingClientRect().top,
                }))""",
            )
            if len(selected_styles) < 2 or any(not item['raised'] for item in selected_styles):
                raise AssertionError(f'respond selection was not visibly raised: {selected_styles}')
            legal_styles = await page.locator('#hand .tile.legal').evaluate_all(
                """(tiles) => tiles.map((tile) => ({
                  id: tile.dataset.tid,
                  outline: getComputedStyle(tile).outlineColor,
                }))""",
            )
            await page.screenshot(path=str(SCREENSHOT))

            log_before = await page.locator('#gameLog').inner_text()
            await page.locator('#actionButtons .btn-primary').click()
            await wait_for_log_change(page, log_before)
            toasts = await page.evaluate('window.__reconnectToasts')
            invalid = ('不能這樣出', 'Invalid move', 'その手は無効です')
            invalid_toasts = [toast for toast in toasts if any(text in toast['text'] for text in invalid)]
            if invalid_toasts:
                raise AssertionError(f'invalid action toast after reconnect: {invalid_toasts}')
            if page_errors:
                raise AssertionError(f'page errors: {page_errors}')
            print('RECONNECT PAGE PASS')
            print(f'Selection styles: {selected_styles}')
            print(f'Legal styles: {legal_styles}')
            print(f'Screenshot: {SCREENSHOT}')
            print(f'Toasts: {toasts}')
            print(f'WebSocket closes: {websocket_closes}')
            print(f'Socket events: {await page.evaluate("window.__reconnectSocketEvents")}')
            print(f'Join events: {join_events}')
            print(f'Console errors: {console_errors}')
        finally:
            await context.set_offline(False)
            await browser.close()


asyncio.run(main())
