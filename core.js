export const PEOPLE=["春佳", "拓海"];
export const MAX_VALUE = 1000000;

export function currentMonth(date = new Date()) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

export function nextMonth(month) {
    const [year, value] = month.split("-").map(Number);
    if (year === 9999 && value === 12) throw new Error("これ以上次月を生成できません。");
    return value === 12 ? `${String(year + 1).padStart(4, "0")}-01` : `${String(year).padStart(4, "0")}-${String(value + 1).padStart(2, "0")}`;
}

function blankPerson() {
    return { base: 0, extra: 0, chores: [] };
}

export function newData(month = currentMonth()) {
    return { version: 1, months: { [month]: Object.fromEntries(PEOPLE.map(name => [name, blankPerson()])) } };
}

export function validateData(data) {
    const validNumber = value => Number.isSafeInteger(value) && value >= 0 && value <= MAX_VALUE;
    const validMonth = month => /^\d{4}-(0[1-9]|1[0-2])$/.test(month) && !month.startsWith("0000");
    if (!data || data.version !== 1 || !data.months || typeof data.months !== "object" || Array.isArray(data.months) || !Object.keys(data.months).length) throw new Error("データの形式が不正です。");
    for (const [month, people] of Object.entries(data.months)) {
        if (!validMonth(month) || !people || typeof people !== "object") throw new Error("月のデータが不正です。");
        for (const name of PEOPLE) {
            const person = people[name];
            if (!person || !validNumber(person.base) || !validNumber(person.extra) || !Array.isArray(person.chores)) throw new Error("個人のデータが不正です。");
            const ids = new Set();
            for (const chore of person.chores) {
                if (!chore || typeof chore.id !== "string" || !chore.id || ids.has(chore.id) || typeof chore.name !== "string" || !chore.name.trim() || chore.name.length > 100 || !validNumber(chore.price) || !validNumber(chore.count)) throw new Error("お手伝いのデータが不正です。");
                if (chore.lastDoneAt !== undefined && chore.lastDoneAt !== null && (typeof chore.lastDoneAt !== "string" || !Number.isFinite(Date.parse(chore.lastDoneAt)))) throw new Error("お手伝いの記録日時が不正です。");
                ids.add(chore.id);
            }
            if (!Number.isSafeInteger(total(person))) throw new Error("合計金額が大きすぎます。");
        }
    }
    return data;
}

export function total(person) {
    return person.base + person.extra + person.chores.reduce((sum, chore) => sum + chore.price * chore.count, 0);
}

// Each operation is reapplied to the latest file after a concurrent update.
export function applyOperation(data, operation) {
    const { type, month, person: name } = operation;
    if (type === "createMonth") {
        if (data.months[operation.target]) return data;
        const latest = Object.keys(data.months).sort().at(-1);
        if (latest !== month || nextMonth(latest) !== operation.target) throw new Error("月が他の端末で変更されました。再読み込みしてください。");
        data.months[operation.target] = Object.fromEntries(PEOPLE.map(person => {
            const previous = data.months[latest][person];
            return [person, { base: previous.base, extra: 0, chores: previous.chores.map(chore => ({ ...chore, count: 0, lastDoneAt: null })) }];
        }));
    } else {
        const person = data.months[month]?.[name];
        if (!person) throw new Error("対象の月または子どもが見つかりません。");
        if (type === "add") {
            if (!person.chores.some(chore => chore.id === operation.chore.id)) person.chores.push(operation.chore);
        } else if (type === "personField") {
            if (person[operation.field] !== operation.expected) throw new Error("他の端末で値が変更されました。最新の値を確認してください。");
            if (!["base", "extra"].includes(operation.field)) throw new Error("不正な操作です。");
            person[operation.field] = operation.value;
        } else {
            const index = person.chores.findIndex(chore => chore.id === operation.id);
            if (index < 0) throw new Error("この項目は他の端末で削除されました。");
            const chore = person.chores[index];
            if (type === "count") {
                chore.count = Math.max(0, chore.count + operation.delta);
                if (operation.delta > 0) chore.lastDoneAt = operation.timestamp;
            } else if (type === "choreField") {
                if (!["name", "price"].includes(operation.field)) throw new Error("不正な操作です。");
                if (chore[operation.field] !== operation.expected) throw new Error("他の端末で項目が変更されました。最新の値を確認してください。");
                chore[operation.field] = operation.value;
            } else if (type === "remove") {
                if (JSON.stringify(chore) !== JSON.stringify(operation.expected)) throw new Error("他の端末で項目が変更されました。最新の値を確認してください。");
                person.chores.splice(index, 1);
            } else {
                throw new Error("不正な操作です。");
            }
        }
    }
    return validateData(data);
}
