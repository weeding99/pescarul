import { ACTION_CATALOG } from '../config/settings.js';

/**
 * Visual gift-to-action editor in ADMIN MODE.
 * Lets admin edit team, action, duration, coin threshold, enabled status,
 * add new gifts, reset defaults, or test-fire any gift through the real EventRouter.
 */
export class GiftEditorUI {
  constructor({ containerEl, giftStore, onTestGift }) {
    this.containerEl = containerEl;
    this.giftStore = giftStore;
    this.onTestGift = onTestGift;
  }

  render() {
    const gifts = this.giftStore.getAll();
    this.containerEl.innerHTML = `
      <div class="gift-editor-toolbar">
        <button class="btn btn-primary" id="ge-add-btn">+ Adaugă Cadou</button>
        <button class="btn btn-secondary" id="ge-reset-btn">Resetează Implicit</button>
      </div>
      <div class="gift-editor-form hidden" id="ge-new-form">
        <input type="text" id="ge-new-name" placeholder="Nume cadou (ex: Lion)" />
        <input type="number" id="ge-new-coins" placeholder="Monede" value="50" min="1" />
        <select id="ge-new-team">
          <option value="PESCARII">PESCARII</option>
          <option value="HATERII">HATERII</option>
        </select>
        <select id="ge-new-action">
          ${ACTION_CATALOG.map((a) => `<option value="${a.id}">${a.label}</option>`).join('')}
        </select>
        <input type="number" id="ge-new-dur" placeholder="Durată (s)" value="20" min="0" />
        <button class="btn btn-success" id="ge-save-new">Salvează</button>
      </div>
      <div class="gift-table-wrap">
        <table class="gift-table">
          <thead>
            <tr>
              <th>Activ</th>
              <th>Cadou</th>
              <th>Coins</th>
              <th>Echipă</th>
              <th>Acțiune</th>
              <th>Durată (s)</th>
              <th>Test</th>
            </tr>
          </thead>
          <tbody id="ge-tbody"></tbody>
        </table>
      </div>
    `;

    const addBtn = this.containerEl.querySelector('#ge-add-btn');
    const newForm = this.containerEl.querySelector('#ge-new-form');
    addBtn.onclick = () => newForm.classList.toggle('hidden');

    this.containerEl.querySelector('#ge-reset-btn').onclick = async () => {
      await this.giftStore.resetToDefaults();
      this.render();
    };

    this.containerEl.querySelector('#ge-save-new').onclick = () => {
      const name = this.containerEl.querySelector('#ge-new-name').value.trim();
      if (!name) return;
      this.giftStore.upsertGift({
        id: name.toLowerCase().replace(/[^a-z0-9]+/g, '_') + '_' + Date.now().toString(36),
        giftName: name,
        coinValue: Number(this.containerEl.querySelector('#ge-new-coins').value || 1),
        team: this.containerEl.querySelector('#ge-new-team').value,
        action: this.containerEl.querySelector('#ge-new-action').value,
        duration: Number(this.containerEl.querySelector('#ge-new-dur').value || 15),
        enabled: true
      });
      this.render();
    };

    const tbody = this.containerEl.querySelector('#ge-tbody');
    for (const g of gifts) {
      const tr = document.createElement('tr');

      // Enabled
      const tdEn = document.createElement('td');
      const chk = document.createElement('input');
      chk.type = 'checkbox';
      chk.checked = g.enabled !== false;
      chk.onchange = () => {
        g.enabled = chk.checked;
        this.giftStore.save();
      };
      tdEn.appendChild(chk);

      // Name
      const tdName = document.createElement('td');
      const nameInp = document.createElement('input');
      nameInp.type = 'text';
      nameInp.className = 'inp-sm';
      nameInp.value = g.giftName;
      nameInp.onchange = () => {
        g.giftName = nameInp.value.trim() || g.giftName;
        this.giftStore.save();
      };
      tdName.appendChild(nameInp);

      // Coins
      const tdCoins = document.createElement('td');
      const coinInp = document.createElement('input');
      coinInp.type = 'number';
      coinInp.className = 'inp-xs';
      coinInp.min = '1';
      coinInp.value = g.coinValue;
      coinInp.onchange = () => {
        g.coinValue = Math.max(1, Number(coinInp.value || 1));
        this.giftStore.save();
      };
      tdCoins.appendChild(coinInp);

      // Team
      const tdTeam = document.createElement('td');
      const teamSel = document.createElement('select');
      teamSel.innerHTML = `
        <option value="PESCARII">PESCARII</option>
        <option value="HATERII">HATERII</option>
      `;
      teamSel.value = g.team;
      teamSel.onchange = () => {
        g.team = teamSel.value;
        this.giftStore.save();
      };
      tdTeam.appendChild(teamSel);

      // Action
      const tdAct = document.createElement('td');
      const actSel = document.createElement('select');
      actSel.innerHTML = ACTION_CATALOG.map((a) => `<option value="${a.id}">${a.label}</option>`).join('');
      actSel.value = g.action;
      actSel.onchange = () => {
        g.action = actSel.value;
        this.giftStore.save();
      };
      tdAct.appendChild(actSel);

      // Duration
      const tdDur = document.createElement('td');
      const durInp = document.createElement('input');
      durInp.type = 'number';
      durInp.className = 'inp-xs';
      durInp.min = '0';
      durInp.value = g.duration;
      durInp.onchange = () => {
        g.duration = Math.max(0, Number(durInp.value || 0));
        this.giftStore.save();
      };
      tdDur.appendChild(durInp);

      // Test button
      const tdTest = document.createElement('td');
      const testBtn = document.createElement('button');
      testBtn.className = 'btn btn-xs btn-primary';
      testBtn.textContent = 'Test';
      testBtn.onclick = () => this.onTestGift?.(g);
      tdTest.appendChild(testBtn);

      tr.append(tdEn, tdName, tdCoins, tdTeam, tdAct, tdDur, tdTest);
      tbody.appendChild(tr);
    }
  }
}
