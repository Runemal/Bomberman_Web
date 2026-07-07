// API client for Bomberman backend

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

    const opts = { method, headers };
    if (body) opts.body = JSON.stringify(body);

    const res = await fetch(`${API_BASE}${path}`, opts);
    const data = await res.json();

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
    this.token = null;
    this.nick = null;
    this.playerId = null;
    localStorage.removeItem('bomberman_token');
    localStorage.removeItem('bomberman_nick');
  }

  isLoggedIn() {
    return !!this.token;
  }

  // ─── Game State ───────────────────────────────

  async saveGame(state) {
    if (!this.token) return;
    return this._request('POST', '/state', state);
  }

  async loadGame() {
    if (!this.token) return null;
    const data = await this._request('GET', '/state');
    return data.state;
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

  async updateStats(level, score, bombs = 0, timeMs = 0) {
    if (!this.token) return;
    return this._request('POST', '/stats/update', { level, score, bombs, timeMs });
  }

  async getLeaderboard() {
    const data = await this._request('GET', '/leaderboard');
    return data.leaderboard;
  }
}

// Singleton
const api = new ApiClient();
export default api;
