Object.assign(Keymaps.actions, {
  spaces:['Switch space', 'navigation', ['<leader>s']],
  newThreadAs:['New thread: pick the agent first', 'navigation', ['<leader>ta']],
  createEnvironment:['New draft: environment', 'createNormal', ['<leader>oe']],
  prototypeReset:['Prototype: start over', 'navigation', []],
  prototypeFirst:['Prototype: first launch, before any local agent', 'navigation', []]
});
Keymaps.actions.createProject[0] = 'New draft: space';
Keymaps.actions.needs[0] = 'Needs you, in every space';
