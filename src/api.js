// API client for Bomberman backend
import { normalizeSaveState, serializeSaveState } from './game/SaveState.js';

const API_BASE = '/api';

class ApiClient {
  constructor() {
    this.token = localStorage.getItem('bomberman_token') || null;
    this.nick = localStorage.getItem('bomberman_nick') || null;
    this.playerId = null;
  }

  async _request(method, path, body = null) {
    const headers = { 'Content-Type': 'application/json' };
    if (this.token) headers['X-Token'] = this.token;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10_000);
    const opts = { method, headers, signal: controller.signal };
    if (body) opts.body = JSON.stringify(body);

    let res;
    try {
      res = await fetch(`${API_BASE}${path}`, opts);
    } catch (error) {
      if (error.name === 'AbortError') throw new Error('Сервер не отвечает');
      throw error;
    } finally {
      clearTimeout(timeout);
    }
    const data = await res.json().catch(() => ({}));

    if (!res.ok) {
      throw new Error(data.error || 'Ошибка запроса');
    }

    return data;
  }

  // ─── Auth ─────────────────────────────────────

  async register(nick, password) {
    const data = await this._request('POST', '/register', { nick, password });
    this.token = data.token;
    this.nick = data.player.nick;
    this.playerId = data.player.id;
    localStorage.setItem('bomberman_token', this.token);
    localStorage.setItem('bomberman_nick', this.nick);
    return data;
  }

  async login(nick, password) {
    const data = await this._request('POST', '/login', { nick, password });
    this.token = data.token;
    this.nick = data.player.nick;
    this.playerId = data.player.id;
    localStorage.setItem('bomberman_token', this.token);
    localStorage.setItem('bomberman_nick', this.nick);
    return data;
  }

  logout() {
    const request = this.token
      ? this._request('POST', '/logout').catch(() => {})
      : Promise.resolve();
    this.token = null;
    this.nick = null;
    this.playerId = null;
    localStorage.removeItem('bomberman_token');
    localStorage.removeItem('bomberman_nick');
    return request;
  }

  isLoggedIn() {
    return !!this.token;
  }

  // ─── Game State ───────────────────────────────

  async saveGame(state) {
    if (!this.token) return;
    return this._request('POST', '/state', serializeSaveState(state));
  }

  async loadGame() {
    if (!this.token) return null;
    const data = await this._request('GET', '/state');
    return normalizeSaveState(data.state);
  }

  async deleteSave() {
    if (!this.token) return;
    return this._request('DELETE', '/state');
  }

  // ─── Stats ────────────────────────────────────

  async getStats() {
    if (!this.token) return null;
    const data = await this._request('GET', '/stats');
    return data.stats;
  }

  async startRun(difficulty) {
    if (!this.token) return;
    const data = await this._request('POST', '/runs', { difficulty });
    return data.run;
  }

  async finishRun(runId, result) {
    if (!this.token) return;
    return this._request('POST', `/runs/${runId}/finish`, result);
  }

  async checkpointRun(runId, checkpoint) {
    if (!this.token) return;
    return this._request('POST', `/runs/${runId}/checkpoint`, checkpoint);
  }

  async getLeaderboard() {
    const data = await this._request('GET', '/leaderboard');
    return data.leaderboard;
  }
}

// Singleton
const api = new ApiClient();
export default api;
