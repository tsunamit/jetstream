(function (root) {
  const themes = [
    ['deep-orbit', 'Deep Orbit', 'Electric blue · Black'],
    ['orbit', 'Orbit', 'Electric blue · Obsidian'],
    ['light-orbit', 'Light Orbit', 'Electric blue · Slate'],
    ['oled', 'OLED', 'Mint · True black'],
    ['tokyo-night', 'Tokyo Night', 'Blue · Midnight'],
    ['classic', 'Classic', 'Sage · Charcoal']
  ];
  const fonts = [
    ['jetbrains-mono', 'JetBrains Mono', 'Wide · Tall lowercase'],
    ['iosevka-term', 'Iosevka Term', 'Narrow · More text per line'],
    ['iosevka-roomy', 'Iosevka Roomy', 'Iosevka · More room per letter'],
    ['system', 'System', 'Default on this device']
  ];
  const chatLayouts = [
    ['compact', 'Compact', 'Dense rows with names in a side column'],
    ['bubbles', 'Bubbles', 'Yours on the right, replies on the left'],
    ['cards', 'Cards', 'A box for each message, work in between'],
    ['page', 'Page', 'Yours as headings, replies as body text']
  ];
  const letterSpacings = [
    ['narrow', 'Narrow', 'Closer together'],
    ['standard', 'Standard', 'As drawn'],
    ['wide', 'Wide', 'More room']
  ];
  const ids = options => options.map(([id]) => id);
  const appearance = {
    theme:{label:'Theme', values:ids(themes), fallback:'orbit'},
    font:{label:'Font', values:ids(fonts), fallback:'iosevka-roomy'},
    letterSpacing:{label:'Letter spacing', values:ids(letterSpacings), fallback:'standard'},
    lineHeight:{label:'Line height in percent', min:80, max:140, fallback:100},
    chatLayout:{label:'Chat layout', values:ids(chatLayouts), fallback:'bubbles'},
    dimHistory:{label:'Dim past messages', values:[true, false], fallback:false},
    limitReaderWidth:{label:'Center the chat and reply on wide windows', values:[true, false], fallback:true},
    readerWidth:{label:'Maximum reader width in characters', min:60, max:160, fallback:100},
    workingSpinner:{label:'Working spinner', values:['full-square', 'wingtip'], fallback:'full-square'}
  };
  const notifications = {
    banners:{label:'Show a banner when a chat finishes, fails or needs you', values:[true, false], fallback:true},
    crewBanners:{label:'Also show banners for threads that belong to a captain', values:[true, false], fallback:true}
  };
  const choices = field => field.values ? field.values.join(', ') : field.min + ' to ' + field.max;
  const accepts = (field, value) => field.values ? field.values.includes(value) : Number.isInteger(value) && value >= field.min && value <= field.max;
  function config(value, fields = appearance) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('expected an object.');
    for (const [key, item] of Object.entries(value)) {
      if (!Object.hasOwn(fields, key)) throw Error(key + ' is not a setting. Use ' + Object.keys(fields).join(', ') + '.');
      if (!accepts(fields[key], item)) throw Error(key + ' must be ' + (fields[key].values ? 'one of ' : '') + choices(fields[key]) + '.');
    }
    return {...value};
  }
  const valid = (value, fields = appearance) => Object.fromEntries(Object.entries(value && typeof value === 'object' ? value : {}).filter(([key, item]) => Object.hasOwn(fields, key) && accepts(fields[key], item)));
  const api = {themes, fonts, chatLayouts, letterSpacings, appearance, notifications, choices, config, valid};
  if (typeof module !== 'undefined') module.exports = api;
  else root.Preferences = api;
})(globalThis);
