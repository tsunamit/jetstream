(function(root) {
  const STALE_AFTER = 25000, JOIN_WINDOW = 2000;
  const names = {thinking:'Thinking',tool:'Running tool',writing:'Writing reply',working:'Working'};
  const resting = {idle:'Idle',waiting:'Waiting',failed:'Failed',archived:'Archived'};
  const disconnected = {reconnecting:'Reconnecting',offline:'Offline',polling:'Live updates paused',limited:'Live updates unavailable',unavailable:'Live updates unavailable',access:'Access lost',complete:'Stream ended'};
  function duration(ms) {
    const seconds = Math.max(0,Math.floor(ms / 1000)), minutes = Math.floor(seconds / 60);
    if (minutes < 1) return seconds + 's';
    if (minutes < 60) return minutes + 'm ' + String(seconds % 60).padStart(2,'0') + 's';
    return Math.floor(minutes / 60) + 'h ' + String(minutes % 60).padStart(2,'0') + 'm';
  }
  class AgentPhase {
    constructor() { this.status = null; this.phase = null; this.start = null; this.tool = ''; this.heard = 0; this.starts = new Map(); this.prior = null; this.joinUntil = 0; }
    enter(phase,now) {
      if (this.phase === phase) return;
      const joining = now <= this.joinUntil;
      this.phase = phase;
      this.start = joining && this.prior?.get(phase) || {at:now,atLeast:joining};
      this.starts.set(phase,this.start);
    }
    rest(status) { this.status = status; this.phase = null; this.start = null; this.tool = ''; this.starts = new Map(); this.prior = null; }
    accept({event,data:d},now = Date.now()) {
      if (event === 'connection') {
        if (d.state !== 'streaming') return;
        const prior = this.starts.size ? this.starts : this.prior;
        this.rest(null); this.prior = prior; this.joinUntil = now + JOIN_WINDOW; this.heard = now;
        return;
      }
      if (event === 'boundary' || event === 'reset') return;
      this.heard = now;
      if (event === 'status') {
        if (d.status !== 'working') this.rest(d.status);
        else { this.status = 'working'; if (!this.phase) this.enter('working',now); }
      } else if (event === 'run') {
        if (d.phase === 'end') this.rest('idle');
        else { this.status = 'working'; if (!this.phase) this.enter('working',now); }
      } else if (event === 'turn') {
        this.status = 'working';
        if (d.phase === 'start') { this.phase = null; this.tool = ''; this.starts = new Map(); this.enter('thinking',now); }
        else if (d.outcome !== 'settled' || this.phase !== 'tool') this.enter('working',now);
      } else if (event === 'assistant') { this.status = 'working'; this.enter('writing',now); }
      else if (event === 'tool_call') { this.status = 'working'; this.tool = d.text || d.name || ''; this.enter('tool',now); }
      else if (event === 'transcript') {
        this.prior = null;
        if (now <= this.joinUntil) this.joinUntil = now + JOIN_WINDOW;
        if (d.source === 'assistant' && this.phase === 'writing') this.enter('working',now);
      }
    }
    describe(now) {
      if (this.status !== 'working') return {tone:'rest',label:resting[this.status] || 'Status unknown',elapsed:'',detail:''};
      return {tone:'active',label:names[this.phase] || names.working,elapsed:this.start ? duration(now - this.start.at) + (this.start.atLeast ? '+' : '') : '',detail:this.phase === 'tool' ? this.tool : ''};
    }
    view(state,now = Date.now()) {
      if (state === 'mock') return null;
      if (state === 'connecting' || state === 'streaming' && this.status === null && now - this.heard <= STALE_AFTER) return {tone:'connecting',label:'Connecting',elapsed:'',detail:'',note:''};
      const silent = duration(now - this.heard);
      if (state === 'streaming' && now - this.heard <= STALE_AFTER) return {...this.describe(now),note:'Live · last signal ' + silent + ' ago'};
      const last = this.status === null ? null : this.describe(this.heard);
      return {
        tone:'stale', label:state === 'streaming' ? 'No signal' : disconnected[state] || 'Disconnected', elapsed:'',
        detail:last ? 'Last seen: ' + last.label.toLowerCase() + (last.elapsed ? ' for ' + last.elapsed : '') : '',
        note:this.heard ? 'No update for ' + silent : 'No live updates yet'
      };
    }
  }
  const api = {AgentPhase,duration,STALE_AFTER};
  if (typeof module !== 'undefined') module.exports = api; else root.AgentPhase = AgentPhase;
})(globalThis);
