// The Games screen: folders, ordering, naming, moving and deleting.
import * as store from './store.js';

const $ = (id) => document.getElementById(id);
const SORTS = {
  manual: (a, b) => a.order - b.order,
  recent: (a, b) => b.updated - a.updated,
  date: (a, b) => b.date.localeCompare(a.date),
  name: (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }),
};

// app: { opt, saveOpt, currentId, openGame, updateGame, deleteGame, reordered }
export function createLibrary(app) {
  let view = null; // id of the open folder, or null for the main list
  let editing = null; // { kind, item }

  function row(item, sub, open) {
    const li = document.createElement('li');
    li.dataset.id = item.id;
    const handle = document.createElement('span');
    handle.className = 'handle'; handle.textContent = '≡';
    handle.hidden = app.opt.sort !== 'manual';
    const main = document.createElement('button'), b = document.createElement('b'), s = document.createElement('small');
    main.className = 'open'; b.textContent = item.name; s.textContent = sub;
    main.append(b, s); main.onclick = open;
    const more = document.createElement('button');
    more.className = 'more'; more.textContent = 'Edit';
    more.setAttribute('aria-label', `Edit ${item.name}`);
    li.append(handle, main, more);
    return li;
  }

  async function refresh() {
    const [games, folders] = await Promise.all([store.all(), store.folders()]);
    const ids = new Set(folders.map((f) => f.id));
    const placeOf = (g) => (ids.has(g.folder) ? g.folder : null);
    if (!ids.has(view)) view = null;
    if (app.opt.sort === 'name') folders.sort(SORTS.name);

    $('gamesTitle').textContent = folders.find((f) => f.id === view)?.name || 'Games';
    $('back').hidden = !view;
    $('newFolder').hidden = !!view;
    $('folders').replaceChildren(...(view ? [] : folders).map((f) => {
      const n = games.filter((g) => g.folder === f.id).length;
      const li = row(f, `${n} game${n === 1 ? '' : 's'}`, () => { view = f.id; refresh(); });
      li.classList.add('folder');
      li.querySelector('.more').onclick = () => edit('folder', f, folders);
      return li;
    }));
    const shown = games.filter((g) => placeOf(g) === view).sort(SORTS[app.opt.sort] || SORTS.manual);
    $('list').replaceChildren(...shown.map((g) => {
      const sub = [g.players, g.event, g.date, g.result || 'In progress'].filter(Boolean).join(' · ');
      const li = row(g, sub, () => { app.openGame(g); $('gamesDlg').close(); });
      li.classList.toggle('current', g.id === app.currentId());
      li.querySelector('.more').onclick = () => edit('game', g, folders);
      return li;
    }));
    $('empty').hidden = shown.length > 0;
    $('sort').value = app.opt.sort;
  }

  // ---------- drag to reorder ----------
  // Neighbours move around the dragged row, which itself never leaves the page:
  // moving it would end the touch.
  function sortable(ul, onDrop) {
    let li = null, id = null, changed = false;
    ul.addEventListener('pointerdown', (e) => {
      if (li || !e.target.classList.contains('handle')) return;
      li = e.target.closest('li'); id = e.pointerId; changed = false;
      e.target.setPointerCapture(id);
      li.classList.add('dragging');
    });
    ul.addEventListener('pointermove', (e) => {
      if (!li || e.pointerId !== id) return;
      const dlg = $('gamesDlg');
      if (e.clientY < 60) dlg.scrollBy(0, -10);
      if (e.clientY > innerHeight - 60) dlg.scrollBy(0, 10);
      const mid = (n) => { const r = n.getBoundingClientRect(); return r.top + r.height / 2; };
      for (let n; (n = li.nextElementSibling) && e.clientY > mid(n);) { ul.insertBefore(n, li); changed = true; }
      for (let n; (n = li.previousElementSibling) && e.clientY < mid(n);) { ul.insertBefore(n, li.nextElementSibling); changed = true; }
    });
    const end = async (e) => {
      if (!li || e.pointerId !== id) return;
      li.classList.remove('dragging'); li = null;
      if (changed) await onDrop([...ul.children].map((n, order) => [n.dataset.id, { order }]));
    };
    ul.addEventListener('pointerup', end);
    ul.addEventListener('pointercancel', end);
  }
  sortable($('list'), (list) => { app.reordered(list); return store.patchGames(list); });
  sortable($('folders'), store.patchFolders);

  // ---------- name / folder / delete ----------
  function edit(kind, item, folders) {
    editing = { kind, item };
    const f = $('itemDlg').querySelector('form').elements, isGame = kind === 'game';
    $('itemTitle').textContent = isGame ? 'Edit game' : item ? 'Edit folder' : 'New folder';
    f.name.value = isGame ? item.gameName : item?.name || '';
    f.name.placeholder = isGame ? item.name : 'Folder name';
    f.name.required = !isGame;
    $('itemFolder').hidden = !isGame;
    f.folder.replaceChildren(new Option('None', ''), ...folders.map((x) => new Option(x.name, x.id)));
    f.folder.value = isGame && folders.some((x) => x.id === item.folder) ? item.folder : '';
    $('itemDelete').hidden = !item;
    $('itemDelete').textContent = isGame ? 'Delete game' : 'Delete folder';
    $('itemDlg').showModal();
  }
  $('itemDlg').querySelector('form').onsubmit = async (e) => {
    const f = e.target.elements, name = f.name.value.trim(), { kind, item } = editing;
    if (kind === 'game') await app.updateGame(item, name, f.folder.value || null);
    else if (item) await store.patchFolders([[item.id, { name: name || item.name }]]);
    else await store.putFolder({ id: store.newId(), name: name || 'New folder', order: -Date.now() });
    refresh();
  };
  $('itemDelete').onclick = async () => {
    const { kind, item } = editing;
    if (kind === 'game') {
      if (!confirm(`Delete ${item.name}? This cannot be undone.`)) return;
      await app.deleteGame(item);
    } else {
      if (!confirm(`Delete the folder ${item.name}? Its games are kept and move to the main list.`)) return;
      const inside = (await store.all()).filter((g) => g.folder === item.id);
      for (const g of inside) await app.updateGame(g, g.gameName, null);
      await store.removeFolder(item.id);
    }
    $('itemDlg').close();
    refresh();
  };

  $('newFolder').onclick = () => edit('folder', null, []);
  $('back').onclick = () => { view = null; refresh(); };
  $('sort').onchange = (e) => { app.opt.sort = e.target.value; app.saveOpt(); refresh(); };

  return {
    folder: () => view,
    async show(folder) {
      view = folder;
      await refresh();
      if (!$('gamesDlg').open) $('gamesDlg').showModal();
    },
  };
}
