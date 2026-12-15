type Format = 'single' | 'sekt';
type Tournament = {
  id: string; title: string; starts_on: string; status: string; format: Format; entrants: number;
  participating: number; published?: number; deleted_at?: string | null; current_round?: number | null;
};
const formats = {
  single: { api: '/api/meisterschaften', page: '/meisterschaften/', label: 'Einzel', plural: 'Einzelmeisterschaften' },
  sekt: { api: '/api/sekturniere', page: '/meisterschaften/sekturnier/', label: 'Doppel', plural: 'Sekturniere' },
};
const phases: Record<string, string> = { groups_active: 'Vorrunde', groups_closed: 'Vorrunde abgeschlossen',
  phase_prepared: 'Folgephase vorbereitet', phase_active: 'Folgephase' };
const dateFormat = new Intl.DateTimeFormat('de-AT', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

function state(event: Tournament) {
  if (event.deleted_at) return 'Gelöscht';
  if (event.status === 'draft') return 'Entwurf';
  if (event.published === 0) return 'Nicht freigegeben';
  return ['finished', 'archived'].includes(event.status) ? 'Beendet' : 'Laufend';
}

function renderItem(template: HTMLTemplateElement, event: Tournament, publicView: boolean) {
  const item = template.content.firstElementChild!.cloneNode(true) as HTMLLIElement;
  const find = (selector: string) => item.querySelector<HTMLElement>(selector)!;
  const format = formats[event.format];
  const status = state(event);
  const active = status === 'Laufend';
  const date = find('time') as HTMLTimeElement;
  date.dateTime = event.starts_on;
  date.textContent = dateFormat.format(new Date(event.starts_on));
  find('[data-format]').textContent = format.label;
  find('[data-name]').textContent = event.title;
  find('[data-status] span:last-child').textContent = status;
  find('[data-status]').toggleAttribute('data-active', active);
  find('[data-action]').toggleAttribute('data-active', active);
  find('[data-mine]').hidden = !event.participating;
  find('[data-entrants]').hidden = event.entrants == null;
  find('[data-entrants] span').textContent = event.entrants + (event.entrants === 1 ? ' Person' : ' Personen');
  find('[data-phase]').textContent = event.current_round ? 'Runde ' + event.current_round : phases[event.status] ?? '';
  find(event.format === 'sekt' ? '[data-single]' : '[data-sekt]').remove();
  const draft = event.format === 'single' && event.status === 'draft';
  find('[data-action] span').textContent = status === 'Beendet' ? 'Ergebnisse' :
    !active ? 'Verwalten' : event.format === 'sekt' ? 'Zur Rangliste' : 'Zum Spielplan';
  const path = draft ? '/meisterschaften/admin/' : format.page;
  item.querySelector('a')!.href = path + '?id=' + encodeURIComponent(event.id) + (publicView ? '&ansicht=oeffentlich' : '');
  return item;
}

export function initializeTournaments() {
  const root = document.querySelector<HTMLElement>('[data-tournaments]');
  if (!root || root.dataset.ready) return;
  const format = root.dataset.tournaments as Format | 'all';
  if (format !== 'all' && new URLSearchParams(location.search).get('id')) {
    root.hidden = true;
    return;
  }
  root.dataset.ready = 'true';
  const publicView = format === 'sekt' && new URLSearchParams(location.search).has('ansicht');
  const sources: Format[] = format === 'all' ? ['single', 'sekt'] : [format];
  const template = root.querySelector('template')!;
  const list = root.querySelector('ul')!;
  const filters = root.querySelectorAll<HTMLButtonElement>('[data-filter]');
  const message = root.querySelector<HTMLElement>('[data-load]')!;
  const failure = root.querySelector<HTMLElement>('[data-failure]')!;
  const count = root.querySelector<HTMLElement>('[data-count]')!;
  let selected = 'all';
  let events: Tournament[] = [];
  let loading = true;
  const controller = new AbortController();
  document.addEventListener('astro:before-swap', () => controller.abort(), { once: true });

  function show() {
    if (loading) return;
    const visible = events.filter(event => selected === 'all' || state(event) === (selected === 'active' ? 'Laufend' : 'Beendet'));
    list.replaceChildren(...visible.map(event => renderItem(template, event, publicView)));
    message.hidden = visible.length > 0 || !failure.hidden;
    message.textContent = selected === 'active' ? 'Derzeit läuft kein Turnier in dieser Auswahl.' :
      selected === 'finished' ? 'Hier gibt es noch keine abgeschlossenen Turniere.' :
      'Derzeit sind keine ' + (format === 'all' ? 'Turniere' : formats[format].plural) + ' veröffentlicht.';
    count.textContent = visible.length === 1 ? '1 Turnier' : visible.length + ' Turniere';
  }
  for (const button of filters) button.onclick = () => {
    selected = button.dataset.filter!;
    for (const filter of filters) filter.setAttribute('aria-pressed', String(filter === button));
    show();
  };
  async function load() {
    loading = true;
    failure.hidden = true;
    message.hidden = false;
    message.textContent = 'Turniere werden geladen …';
    const results = await Promise.allSettled(sources.map(async source => {
      const response = await fetch(formats[source].api + (publicView ? '?oeffentlich=1' : ''),
        { cache: 'no-store', signal: controller.signal });
      if (!response.ok) throw new Error();
      const items: Tournament[] = await response.json();
      return items.map(item => ({ ...item, format: source }));
    }));
    if (controller.signal.aborted) return;
    loading = false;
    const errors = sources.filter((_, i) => results[i].status === 'rejected');
    if (errors.length) {
      failure.hidden = false;
      failure.querySelector('span')!.textContent = errors.map(key => formats[key].plural).join(' und ') + ' konnten nicht geladen werden.';
    }
    const priority = (event: Tournament) => ['Laufend', 'Entwurf', 'Nicht freigegeben', 'Beendet', 'Gelöscht'].indexOf(state(event));
    events = results.flatMap(result => result.status === 'fulfilled' ? result.value : [])
      .filter(event => format !== 'all' || ['Laufend', 'Beendet'].includes(state(event)))
      .sort((a, b) => priority(a) - priority(b) || b.starts_on.localeCompare(a.starts_on));
    show();
  }
  failure.querySelector('button')!.onclick = load;
  void load();
}
