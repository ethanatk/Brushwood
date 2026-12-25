// The menu Esc opens while playing: to Options, and back to the title screen, with the island's seed. In a game with friends it also has the
// join code, for the host to give out, and who is here. The world goes on meanwhile: friends are in it too.
import { h, button } from './ui.js';

/** net: net.js. seed: the island's. options: the Options menu. toTitle(): leave for the title screen, asking first if need be. */
export function pauseMenu(ui, { net, seed, options, toTitle }) {
  const code = h('strong', { class: 'ui-code' }), copied = h('p', { class: 'ui-dim ui-small', role: 'status' }), list = h('ul', { class: 'players', 'aria-label': 'Players' });
  const copy = () => navigator.clipboard.writeText(net.code).then(() => { copied.textContent = 'Copied.'; }, () => { copied.textContent = 'Couldn’t copy it. Read it out instead.'; });
  const codeLine = h('div', { class: 'ui-row' }, h('span', {}, 'Join code'), code, button('Copy', copy));
  const game = h('section', { class: 'pause-game' }, codeLine, copied, h('h3', { class: 'ui-sub' }, 'Players'), list);
  const first = button('Options', () => options.show({ back: menu }), { wide: true });
  const menu = ui.menu({
    id: 'pause', title: 'Menu',
    build: (body) => body.append(h('div', { class: 'ui-stack pause' }, first, button('Main menu', toTitle, { wide: true }), h('p', { class: 'ui-dim pause-island' }, `Island ${seed}`), game)),
    refresh: () => {
      game.hidden = net.role === 'solo';
      codeLine.hidden = copied.hidden = net.role !== 'host';
      code.textContent = net.code ?? '';
      list.replaceChildren(...[...net.players.values()].map((p) => h('li', {}, h('span', { class: 'dot', style: `background: ${p.color}` }), h('span', {}, `${p.name}${p.me ? ' (you)' : ''}${p.id === 'host' ? ' · host' : ''}`))));
    },
    focus: () => { copied.textContent = ''; return first; },
  });
  return menu;
}
