import { PEOPLE, MAX_VALUE, nextMonth, total } from "./core.js";
import { GitHubstore } from "./github.js";

const $ = selector => document.querySelector(selector);
const settings = $("#settings");
const app = $("#app");
const status = $("#status");
const credentialsKey = "allowance-github-credentials-v1";
let store;
let data;
let selectedMonth;
let selectedPerson = PEOPLE[0];
let busy = false;
let refreshing = false;
let revision = 0;

const escape = value => String(value).replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
const money = value => `${value.toLocaleString("ja-JP")}円`;
const monthLabel = month => `${Number(month.slice(0, 4))}年 ${Number(month.slice(5))}月`;
const lastDoneLabel = timestamp => timestamp ? new Intl.DateTimeFormat("ja-JP", { dateStyle: "medium", timeStyle: "short" }).format(new Date(timestamp)) : "記録なし";

function message(text, isError = false) {
    status.textContent = text;
    status.classList.toggle("error", isError);
}

function setBusy(value) {
    busy = value;
    document.querySelectorAll("button, input").forEach(element => { element.disabled = value; });
}

function render() {
    if (!data) return;
    if (!data.months[selectedMonth]) selectedMonth = Object.keys(data.months).sort().at(-1);
    const person = data.months[selectedMonth][selectedPerson];
    $("#months").innerHTML = Object.keys(data.months).sort().map(month =>
        `<button class="month-tab ${month === selectedMonth ? "active" : ""}" data-month="${escape(month)}" aria-pressed="${month === selectedMonth}">${monthLabel(month)}</button>`
    ).join("");
    $("#people").innerHTML = PEOPLE.map((name, index) =>
        `<button class="person-tab ${name === selectedPerson ? "active" : ""}" data-person="${escape(name)}" aria-pressed="${name === selectedPerson}"><span class="avatar ${index ? "blue" : "pink"}">${index ? "拓" : "春"}</span>${escape(name)}</button>`
    ).join("");
    $("#dashboard").innerHTML = `
        <div class="summary card"><div><p class="summary-label">今月の合計金額</p><p class="summary-total">${money(total(person))}</p><p class="summary-note">${escape(selectedPerson)}さんの ${monthLabel(selectedMonth)} のおこづかい</p></div><div class="summary-icon" aria-hidden="true">\</div></div>
        <div class="amount-grid">
            <label class="amount-card card"><span class="amount-icon peach">✦</span><span class="amount-text"><strong>基本給</strong><small>毎月のおこづかい</small></span><span class="number-wrap"><input type="number" min="0" max="${MAX_VALUE}" step="1" data-person-field="base" value="${person.base}" aria-label="基本給"><span>円</span></span></label>
            <label class="amount-card card"><span class="amount-icon yellow">＋</span><span class="amount-text"><strong>臨時収入</strong><small>その他にもらった金額</small></span><span class="number-wrap"><input type="number" min="0" max="${MAX_VALUE}" step="1" data-person-field="extra" value="${person.extra}" aria-label="臨時収入"><span>円</span></span></label>
        </div>
        <section class="chores card"><div class="section-title"><div><p class="eyebrow">LITTLE HELPS</p><h3>お手伝い</h3><p>項目と金額を編集して、できた回数を記録しよう。</p></div><button id="add-chore" class="button secondary" type="button">＋ 項目を追加</button></div>
            <div class="chore-list">${person.chores.length ? person.chores.map(chore => `
                <div class="chore-row" data-id="${escape(chore.id)}">
                    <label class="chore-name"><span>お手伝いの内容</span><input type="text" maxlength="100" data-chore-field="name" value="${escape(chore.name)}" aria-label="お手伝いの内容"></label>
                    <label class="chore-price"><span>1回あたり</span><span class="inline-input"><input type="number" min="0" max="${MAX_VALUE}" step="1" data-chore-field="price" value="${chore.price}" aria-label="${escape(chore.name)}の1回あたりの金額"> 円</span></label>
                    <div class="chore-count"><span>今月の回数</span><div class="counter"><button type="button" data-delta="-1" aria-label="${escape(chore.name)}の回数を減らす" ${chore.count === 0 ? "disabled" : ""}>－</button><strong>${chore.count}</strong><button type="button" data-delta="1" aria-label="${escape(chore.name)}の回数を増やす" ${chore.count === MAX_VALUE ? "disabled" : ""}>＋</button></div><small class="chore-last-record">最終記録：${escape(lastDoneLabel(chore.lastDoneAt))}</small></div>
                </div><div class="chore-subtotal"><span>小計</span><strong>${money(chore.price * chore.count)}</strong></div>
                <button type="button" class="remove" data-remove aria-label="${escape(chore.name)}を削除">×</button>
            </div>`).join("") : `<div class="empty">まだお手伝い項目がありません。<br>「項目を追加」から登録できます。</div>`}</div>
        </section>`;
}

async function connect(repository, token, save = true) {
    revision++;
    setBusy(true);
    message("GitHubに接続しています...");
    try {
        const candidate = new GitHubstore(repository, token);
        await candidate.verifyPrivate();
        const result = await candidate.read();
        if (save) localStorage.setItem(credentialsKey, JSON.stringify({ repository, token }));
        store = candidate;
        data = result.data;
        selectedMonth = Object.keys(data.months).sort().at(-1);
        app.hidden = false;
        settings.hidden = true;
        $("#refresh").hidden = false;
        $("#disconnect").hidden = false;
        render();
        message(result.sha ? "最新のデータを読み込みました。" : "接続しました。最初の操作でデータファイルを作成します。");
    } catch (error) {
        message(error.message || "接続に失敗しました。", true);
    } finally {
        setBusy(false);
        render();
    }
}

async function update(operation, selectMonth) {
    if (busy || !store) return;
    revision++;
    setBusy(true);
    message("保存しています...");
    try {
        data = await store.update(operation);
        if (selectMonth) selectedMonth = selectMonth;
        render();
        message("GitHUbに保存しました。");
    } catch (error) {
        let detail = "";
        try {
            data = (await store.read()).data;
        } catch (readError) {
            detail = ` 最新データの読み込みにも失敗しました： ${readError.message}`;
        }
        render();
        message(`保存できませんでした： ${error.message}${detail}`, true);
    } finally {
        setBusy(false);
        render();
    }
}

$("#settings-toggle").addEventListener("click", () => { settings.hidden = !settings.hidden; });
$("#settings-form").addEventListener("submit", event => {
    event.preventDefault();
    connect($("#repository").value.trim(), $("#token").value.trim());
});
$("#disconnect").addEventListener("click", () => {
    revision++;
    localStorage.removeItem(credentialsKey);
    store = undefined;
    data = undefined;
    $("#token").value = "";
    app.hidden = true;
    $("#refresh").hidden = true;
    $("#disconnect").hidden = true;
    message("この端末の接続情報を削除しました。");
});
async function refresh(quiet = false) {
    if (!store || busy || refreshing || (quiet && (document.hidden || document.activeElement instanceof HTMLInputElement))) return;
    refreshing = true;
    if (!quiet) {
        setBusy(true);
        message("最新のデータを読み込んでいます...");
    }
    const activestore = store;
    const activeRevision = revision;
    try {
        const result = await activestore.read();
        if (store !== activestore || revision !== activeRevision || (quiet && (busy || document.activeElement instanceof HTMLInputElement))) return;
        const changed = JSON.stringify(data) !== JSON.stringify(result.data);
        data = result.data;
        if (quiet && !changed) return;
        render();
        message("最新のデータを読み込みました。");
    } catch (error) {
        if (store === activestore && revision === activeRevision) message(error.message || "読み込みに失敗しました。", true);
    } finally {
        refreshing = false;
        if (!quiet) {
            setBusy(false);
            render();
        }
    }
}
$("#refresh").addEventListener("click", () => refresh());
document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(true); });
setInterval(() => refresh(true), 15000);
$("#months").addEventListener("click", event => {
    const button = event.target.closest("[data-month]");
    if (button && !busy) { selectedMonth = button.dataset.month; render(); }
});
$("#people").addEventListener("click", event => {
    const button = event.target.closest("[data-person]");
    if (button && !busy) { selectedPerson = button.dataset.person; render(); }
});
$("#next-month").addEventListener("click", () => {
    const latest = Object.keys(data.months).sort().at(-1);
    try {
        const target = nextMonth(latest);
        update({ type: "createMonth", month: latest, target }, target);
    } catch (error) {
        message(error.message, true);
    }
});
$("#dashboard").addEventListener("click", event => {
    const button = event.target.closest("button");
    if (!button || busy) return;
    const common = { month: selectedMonth, person: selectedPerson };
    if (button.id === "add-chore") {
        update({ ...common, type: "add", chore: { id: crypto.randomUUID(), name: "新しいお手伝い", price: 0, count: 0, lastDoneAt: null } });
    } else {
        const id = button.closest("[data-id]")?.dataset.id;
        const chore = data.months[selectedMonth][selectedPerson].chores.find(item => item.id === id);
        if (!chore) return;
        if (button.hasAttribute("data-delta")) {
            const delta = Number(button.dataset.delta);
            update({ ...common, type: "count", id, delta, ...(delta > 0 ? { timestamp: new Date().toISOString() } : {}) });
        } else if (button.hasAttribute("data-remove") && confirm(`「${chore.name}」を削除しますか？`)) {
            update({ ...common, type: "remove", id, expected: { ...chore } });
        }
    }
});
$("#dashboard").addEventListener("change", event => {
    const input = event.target;
    if (!(input instanceof HTMLInputElement) || busy) return;
    const person = data.months[selectedMonth][selectedPerson];
    const field = input.dataset.personField || input.dataset.choreField;
    if (!field) return;
    const value = input.type === "number" ? Number(input.value) : input.value.trim();
    if ((input.type === "number" && (input.value.trim() === "" || !Number.isSafeInteger(value) || value < 0 || value > MAX_VALUE)) || (typeof value === "string" && !value)) {
        message(`値を確認してください。金額は0～${MAX_VALUE.toLocaleString()}の整数、項目名は空欄不可です。`, true);
        render();
        return;
    }
    const common = { month: selectedMonth, person: selectedPerson, field, value };
    if (input.dataset.personField) {
        if (person[field] !== value) update({ ...common, type: "personField", expected: person[field] });
    } else {
        const id = input.closest("[data-id]").dataset.id;
        const chore = person.chores.find(item => item.id === id);
        if (chore[field] !== value) update({ ...common, type: "choreField", id, expected: chore[field] });
    }
});

try {
    const saved = JSON.parse(localStorage.getItem(credentialsKey) || "null");
    if (saved?.repository && saved?.token) {
        $("#repository").value = saved.repository;
        $("#token").value = saved.token;
        $("#disconnect").hidden = false;
        connect(saved.repository, saved.token, false);
    }
} catch (error) {
    message(`接続情報を読み込めません： ${error.message}`, true);
}
