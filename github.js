import { applyOperation, newData, validateData } from "./core.js";

const FILE = "allowance-data.json";

export class GitHubstore {
    constructor(repository, token, fetcher = fetch) {
        if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repository)) throw new Error("リポジトリは owner/repositoryの形式で入力してください。");
        this.repoUrl = `https://api.github.com/repos/${repository}`;
        this.fileUrl = `${this.repoUrl}/contents/${FILE}`;
        this.headers = { Accept: "application/vnd.github+json", Authorization: `Bearer ${token}`, "X-GitHub-Api-Version": "2022-11-28" };
        this.fetcher = fetcher;
    }

    async request(url, options = {}) {
        const fetcher = this.fetcher;
        const response = await fetcher(url, { ...options, headers: { ...this.headers, ...options.headers }, cache: "no-store" });
        if (!response.ok) {
            const error = new Error(`GitHubへのアクセスに失敗しました（HTTP ${response.status}）。権限、接続先、通信状態を確認してください。`);
            error.status = response.status;
            throw error;
        }
        return response.json();
    }

    async verifyPrivate() {
        const repo = await this.request(this.repoUrl);
        if (repo.private !== true) throw new Error("データ保護のため、非公開リポジトリを指定してください。");
    }

    async read() {
        let file;
        try {
            file = await this.request(this.fileUrl);
        } catch (error) {
            if (error.status === 404) return { data: newData(), sha: null };
            throw error;
        }
        if (file.type !== "file" || file.encoding !== "base64" || typeof  file.content !== "string" || typeof file.sha !== "string") throw new Error("GitHub上のデータファイルを読み込めません");
        try {
            const bytes = Uint8Array.from(atob(file.content.replace(/\s/g, "")), char => char.charCodeAt(0));
            return { data: validateData(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes))), sha: file.sha };
        } catch (error) {
            throw new Error(`保存データを読み込めません： ${error.message}`);
        }
    }

    async write(data, sha) {
        const bytes = new TextEncoder().encode(JSON.stringify(validateData(data), null, 2) + "\n");
        let binary = "";
        for (const byte of bytes) binary += String.fromCharCode(byte);
        const body = { message: "Update allowance data", content: btoa(binary), ...(sha ? { sha } : {}) };
        return this.request(this.fileUrl, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    }

    async update(operation) {
        for (let attempt = 0; attempt < 3; attempt++) {
            const { data, sha } = await this.read();
            applyOperation(data, operation);
            try {
                await this.write(data, sha);
                return data;
            } catch (error) {
                if (![409, 422].includes(error.status) || attempt === 2) throw error;
            }
        }
        throw new Error("同時更新のため保存できませんでした。");
    }
}
