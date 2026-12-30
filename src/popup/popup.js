/**
 * POPUP: builds one control per entry in Settings.DEFINITIONS and saves changes at once.
 * Open pages pick changes up through Settings.onChange, so there is no Save button.
 *
 * You only need to edit this file to support a new *type* of control: add it to CONTROLS.
 */

/**
 * Each builder returns the control element plus `show(value)`, which updates it.
 * @type {Record<string, (d: SettingDefinition) => {input: HTMLElement, extra?: HTMLElement, show: (value: any) => void}>}
 */
const CONTROLS = {
  toggle(d) {
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.setAttribute('role', 'switch');
    input.addEventListener('change', () => Settings.save(d.key, input.checked));
    return { input, show: (value) => { input.checked = value; } };
  },

  range(d) {
    const input = document.createElement('input');
    const output = document.createElement('output');
    input.type = 'range';
    Object.assign(input, { min: d.min, max: d.max, step: d.step });
    const show = (value) => {
      input.value = value;
      output.textContent = value + (d.unit || '');
    };
    input.addEventListener('input', () => {
      show(input.value);
      Settings.save(d.key, Number(input.value));
    });
    return { input, extra: output, show };
  },

  select(d) {
    const input = document.createElement('select');
    for (const o of d.options) input.add(new Option(o.label, o.value));
    input.addEventListener('change', () => Settings.save(d.key, input.value));
    return { input, show: (value) => { input.value = value; } };
  },
};

/** @param {SettingDefinition} d */
function buildSetting(d) {
  const row = document.createElement('div');
  row.className = 'setting';
  const { input, extra, show } = CONTROLS[d.type](d);
  input.id = d.key;

  const label = document.createElement('label');
  label.htmlFor = d.key;
  label.textContent = d.label;
  row.append(label);

  // The value of a slider goes beside its label; other controls go there themselves.
  row.append(extra || input);

  if (d.help) {
    const help = document.createElement('p');
    help.className = 'help';
    help.id = `${d.key}-help`;
    help.textContent = d.help;
    input.setAttribute('aria-describedby', help.id);
    row.append(help);
  }
  if (extra) row.append(input);

  const note = document.createElement('p');
  note.className = 'note';
  note.setAttribute('role', 'status');
  row.append(note);

  const update = (value) => {
    show(value);
    note.textContent = d.options?.find((o) => o.value === value)?.note || '';
  };
  return { row, update };
}

/** The switch for the site in the current tab. It stays hidden on pages where Scrollmap cannot run. */
async function startSite() {
  const row = /** @type {HTMLElement} */ (document.querySelector('#site')), input = row.querySelector('input');
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const site = await chrome.tabs.sendMessage(tab.id, 'site').catch(() => '');
  if (!site) return;
  row.querySelector('span').textContent = row.title = site;
  const show = () => {
    input.checked = !Settings.isOffFor(site);
    input.disabled = !Settings.values.enabled;
  };
  input.addEventListener('change', () => Settings.setOffFor(site, !input.checked));
  Settings.onChange(show);
  show();
  row.hidden = false;
}

async function start() {
  const master = document.querySelector('#master');
  const settings = /** @type {HTMLFieldSetElement} */ (document.querySelector('#settings'));
  const updates = {};
  // A change of looks shows on the page behind the popup for a moment.
  const preview = async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    chrome.tabs.sendMessage(tab.id, 'preview').catch(() => {});     // not every page has Scrollmap
  };
  for (const id of ['appearance', 'style']) document.getElementById(id).addEventListener('input', preview);

  for (const d of Settings.DEFINITIONS) {
    const { row, update } = buildSetting(d);
    updates[d.key] = update;
    (d.group ? document.getElementById(d.group) : master).append(row);
  }

  const showAll = () => {
    for (const d of Settings.DEFINITIONS) updates[d.key](Settings.values[d.key]);
    settings.disabled = !Settings.values.enabled;
  };

  await Settings.load();
  showAll();
  Settings.onChange(showAll);
  document.querySelector('#reset').addEventListener('click', Settings.reset);
  startSite();
}

start();
