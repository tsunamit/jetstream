(function(root){
  const settings = typeof module === 'object' ? require('./conversation-settings.js') : root.ConversationSettings;
  const finite = Number.isFinite;
  const count = value => value >= 1e9 ? (value / 1e9).toFixed(1) + 'B' : value >= 1e6 ? (value / 1e6).toFixed(1) + 'M' : value >= 1e4 ? Math.round(value / 1e3) + 'K' : Math.round(value).toLocaleString('en-US');
  const dollars = value => (value < 0 ? '-$' : '$') + Math.abs(value).toFixed(2);
  const bytes = value => value >= 1e12 ? (value / 1e12).toFixed(1) + ' TB' : (value / 1e9).toFixed(value >= 1e11 ? 0 : 1) + ' GB';
  const binary = value => (value / 2 ** 30).toFixed(1) + ' GB';
  const date = value => { const day = new Date(value || NaN); return Number.isNaN(day.getTime()) ? '' : day.toLocaleDateString(undefined, {month:'short', day:'numeric'}); };
  const unknown = (label, note = '') => ({label, percent:null, value:'unknown', note, low:false});
  const gauge = (label, left, total, value, note = '') => {
    const percent = Math.max(0, Math.min(100, left / total * 100));
    return {label, percent, value, note, low:percent <= 10};
  };
  function subscriptions(models, limits) {
    const seats = new Map();
    for (const model of models) if (model.route === 'member_seat' && !seats.has(model.billing)) seats.set(model.billing, settings.service(model));
    return [...seats].map(([name, service]) => {
      const result = limits[service], tool = service === 'claude' ? 'Claude Code' : 'Codex CLI';
      if (!service) return {name, rows:[unknown('limit', 'No way to read this one yet')]};
      if (!result) return {name, rows:[{...unknown('limit'), value:'loading…'}]};
      if (!result.windows.length) return {name, rows:[unknown('limit', (result.error === 'missing' ? 'Install ' + tool + ' and sign in' : 'Check that ' + tool + ' is up to date and signed in') + ' on the computer running Jetstream')]};
      return {name, rows:result.windows.map(window => {
        const label = (window.scope ? window.scope + ' ' : '') + window.label;
        const resets = /^\d{4}-/.test(window.resets || '') ? new Date(window.resets).toLocaleString(undefined, {month:'short', day:'numeric', hour:'numeric', minute:'2-digit'}) : window.resets;
        return window.left === null ? unknown(label) : gauge(label, window.left, 100, window.left + '% left', resets ? 'resets ' + resets : '');
      })};
    });
  }
  function cloud(usage) {
    const credits = usage?.credits, rows = [];
    const denied = usage?.error === 'forbidden' ? 'This API key needs whole-organization access' : '';
    if (credits?.unlimited) rows.push({label:'credits', percent:100, value:'unlimited', note:'', low:false});
    else if (!finite(credits?.remaining)) rows.push(unknown('credits', denied));
    else {
      const resets = date(credits.resetsAt), note = resets ? 'resets ' + resets : '';
      const value = credits.remaining < 0 ? dollars(-credits.remaining) + ' over' : dollars(credits.remaining) + (credits.granted > 0 ? ' of ' + dollars(credits.granted) : '') + ' left';
      rows.push(credits.granted > 0 ? gauge('credits', credits.remaining, credits.granted, value, note) : {label:'credits', percent:null, value, note, low:credits.remaining <= 0});
    }
    for (const [feature, label] of [['machine_minutes','machine minutes'], ['review_credits','review credits']]) {
      const item = usage?.included?.find(entry => entry.feature === feature), resets = date(item?.resetsAt);
      if (item && finite(item.remaining) && item.granted > 0) rows.push(gauge(label, item.remaining, item.granted, count(Math.max(0, item.remaining)) + ' of ' + count(item.granted) + ' left', resets ? 'resets ' + resets : ''));
      else rows.push(usage?.included ? {label, percent:null, value:'none included', note:'', low:false} : unknown(label, denied));
    }
    return rows;
  }
  function spend(report) {
    if (!report) return 'Spend this period: unknown';
    const part = (label, value) => label + ' ' + (finite(value) ? dollars(value) : 'unknown');
    return [part('Spent ' + [date(report.from), date(report.to)].filter(Boolean).join(' – ') + ':', report.total), part('models', report.models), part('machines', report.machines), part('images', report.images)].join(' · ');
  }
  function models(report) {
    const items = (report?.items || []).filter(item => item.tokens > 0).sort((a, b) => b.tokens - a.tokens), total = items.reduce((sum, item) => sum + item.tokens, 0);
    return items.slice(0, 5).map(item => ({label:item.label, percent:item.tokens / total * 100, value:Math.round(item.tokens / total * 100) + '% · ' + count(item.tokens) + ' tokens', note:'', low:false, share:true}));
  }
  function machine(stats) {
    const {memory, disk} = stats || {};
    const used = (label, {total, free}, size) => {
      const percent = Math.max(0, Math.min(100, (total - free) / total * 100));
      return {label, percent, value:Math.round(percent) + '% used', note:size(total - free) + ' of ' + size(total) + ' · ' + size(free) + ' free', low:percent >= 90, share:true};
    };
    return [
      memory ? used('RAM', memory, binary) : unknown('RAM'),
      disk ? used('disk', disk, bytes) : unknown('disk')
    ];
  }
  function devices(host, docks) {
    const blank = () => [unknown('RAM'), unknown('disk')];
    return [
      {name:(host?.name || 'This computer') + ' · running Jetstream', rows:machine(host)},
      ...docks.map(dock => ({name:'dock ' + (dock.name || dock.id) + (dock.online === true ? ' · online' : dock.online === false ? ' · offline' : ''), rows:blank()})),
      {name:'Cloud machines and paired devices', rows:blank(), note:'The Capy API does not list these or report their RAM and disk.'}
    ];
  }
  const api = {subscriptions, cloud, spend, models, devices};
  if (typeof module === 'object') module.exports = api; else root.UsageState = api;
})(globalThis);
