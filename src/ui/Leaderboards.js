/**
 * Renders TOP 5 PESCARI (biggest fish catch per fisherman) cleanly without rebuilding
 * DOM nodes unnecessarily.
 */
export class LeaderboardsUI {
  constructor({ fishermenListEl }) {
    this.fishermenListEl = fishermenListEl;
    this._lastHash = '';
  }

  render({ topFishermen }) {
    if (!this.fishermenListEl) return;
    const hash = JSON.stringify(topFishermen || []);
    if (hash === this._lastHash) return;
    this._lastHash = hash;
    this._renderFishermenList(topFishermen || []);
  }

  _renderFishermenList(list) {
    this.fishermenListEl.innerHTML = '';
    if (!list || list.length === 0) {
      const empty = document.createElement('li');
      empty.className = 'lb-empty';
      empty.textContent = 'Încă nu s-a prins niciun pește...';
      this.fishermenListEl.appendChild(empty);
      return;
    }

    for (const item of list) {
      const li = document.createElement('li');
      li.className = `lb-row rank-${item.rank}`;

      const rankSpan = document.createElement('span');
      rankSpan.className = 'lb-rank';
      rankSpan.textContent = `#${item.rank}`;

      const nameSpan = document.createElement('span');
      nameSpan.className = 'lb-name';
      nameSpan.textContent = item.username;

      const speciesSpan = document.createElement('span');
      speciesSpan.className = 'lb-species';
      speciesSpan.textContent = item.speciesName;

      const valSpan = document.createElement('span');
      valSpan.className = 'lb-val coins';
      valSpan.textContent = `${Number(item.weightKg).toFixed(2)} kg`;

      li.append(rankSpan, nameSpan, speciesSpan, valSpan);
      this.fishermenListEl.appendChild(li);
    }
  }
}
