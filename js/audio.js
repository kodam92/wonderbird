// 소리는 파일 없이 그 자리에서 합성한다.
let ac, wind, windG, noiseBuf; export let muted = localStorage.getItem('wb-mute') === '1';
export function toggleMute() { muted = !muted; localStorage.setItem('wb-mute', muted ? '1' : '0'); if (ac) muted ? ac.suspend() : ac.resume(); return muted; }
export function unlock() {
  if (ac) { if (!muted) ac.resume(); return; } const A = window.AudioContext || window.webkitAudioContext; if (!A) return; ac = new A();
  noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const n = ac.createBufferSource(); n.buffer = noiseBuf; n.loop = true; wind = ac.createBiquadFilter(); wind.type = 'bandpass'; wind.Q.value = .6; windG = ac.createGain(); windG.gain.value = 0; n.connect(wind).connect(windG).connect(ac.destination); n.start(); if (muted) ac.suspend();
}
export function setWind(speed, on) { if (!ac) return; const t = ac.currentTime; wind.frequency.setTargetAtTime(200 + speed * 14, t, .2); windG.gain.setTargetAtTime(on ? Math.min(.16, speed * speed * .00004) : 0, t, .2); }
function tone(f0, f1, dur, vol, type = 'sine', at = 0) { if (!ac || muted) return; const t = ac.currentTime + at, o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(vol, t + .012); g.gain.exponentialRampToValueAtTime(.0001, t + dur); o.connect(g).connect(ac.destination); o.start(t); o.stop(t + dur + .05); }
function puff(freq, dur, vol) { if (!ac || muted) return; const t = ac.currentTime, n = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); n.buffer = noiseBuf; f.type = 'lowpass'; f.frequency.value = freq; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0001, t + dur); n.connect(f).connect(g).connect(ac.destination); n.start(t, Math.random()); n.stop(t + dur); }
export const sfx = {
  flap: () => puff(420, .22, .16), ring: n => { const b = 660 * Math.pow(1.0595, Math.min(n, 12)); tone(b, b, .3, .1); tone(b * 1.5, b * 1.5, .45, .08, 'sine', .08); },
  food: () => { tone(1500, 2600, .09, .07); tone(2100, 3200, .1, .07, 'sine', .09); }, near: () => puff(1600, .3, .12), hawk: () => { tone(2900, 1700, .75, .09, 'sawtooth'); tone(2950, 1750, .7, .05, 'square', .06); },
  crow: () => { tone(620, 430, .22, .08, 'sawtooth'); tone(600, 400, .24, .08, 'sawtooth', .32); }, crash: () => { puff(900, .5, .5); tone(170, 45, .4, .3, 'triangle'); }, splash: () => puff(2600, .7, .4), win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, f, .5, .1, 'triangle', i * .13))
};
