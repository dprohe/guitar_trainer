/** Stands in for YouTube, so the tests need no internet: a 6 second video. */
export const FAKE_YOUTUBE = `
window.YT = { Player: class {
  constructor(element, { videoId, events }) {
    this.events = events; this.base = 0; this.since = null; this.rate = 1; this.log = (window.fakeLog ??= [])
    this.title = 'Video ' + videoId[0]
    window.fakePlayer = this
    setTimeout(() => events.onReady({}), 20)
    this.timer = setInterval(() => { if (this.since !== null && this.getCurrentTime() >= 6) this.stop(0, 6) }, 10)
  }
  getCurrentTime() { return this.since === null ? this.base : Math.min(6, this.base + (performance.now() - this.since) / 1000 * this.rate) }
  stop(state, at) { this.base = at ?? this.getCurrentTime(); this.since = null; this.events.onStateChange({ data: state }) }
  playVideo() { if (this.since !== null) return; if (this.base >= 6) this.base = 0; this.since = performance.now(); this.events.onStateChange({ data: 1 }) }
  pauseVideo() { if (this.since !== null) this.stop(2) }
  // Like the real one, a jump takes a moment, during which the old time is reported.
  seekTo(t) { this.log.push('seek ' + t); setTimeout(() => { this.base = t; if (this.since !== null) this.since = performance.now() }, 60) }
  setPlaybackRate(r) { this.base = this.getCurrentTime(); if (this.since !== null) this.since = performance.now(); this.rate = r; this.events.onPlaybackRateChange({ data: r }) }
  getDuration() { return 6 }
  getVideoData() { return { title: this.title } }
  destroy() { clearInterval(this.timer) }
} }
window.onYouTubeIframeAPIReady()`
