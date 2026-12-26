# Git / PR 運用ルール (`docs/GIT_WORKFLOW.md`)

本ドキュメントは、今後の機能改善および Phase 2 開発を安全かつ高速に進めるための、人間と Antigravity の Git / PR 運用ルールを定めます。プロジェクト全体の規約は [RULES.md](./RULES.md) を参照してください。

---

## 1. 役割分担

| 担当 | 役割 |
| :--- | :--- |
| **人間** | 要件指示・PR内容のレビュー・マージ承認 |
| **Antigravity** | 作業ブランチ作成・実装・`npm run ci` 検証・`gh` によるPR作成・承認後のマージ実行 |
| **Mac ターミナル** | 手元での高速な一括検証（`npm run ci`） |
| **GitHub Actions** | PR時の自動CI（`.github/workflows/ci.yml`）および `main` マージ後の自動デプロイ（`.github/workflows/deploy-pages.yml`） |

---

## 2. Antigravity が絶対厳守する 5 ルール

1. **`main` への直接コミット・直接 push 禁止:**
   - 必ず最新の `main` から作業ブランチを作成して作業する。
   - ブランチ命名規則：`feat/<short-name>`, `fix/<short-name>`, `docs/<short-name>`, `chore/<short-name>`
2. **PR 作成前の `npm run ci` 必須:**
   - PR を作成する前に必ず `npm run ci`（型チェック・テスト・ビルド・クリーン構成監査）を実行し、終了コード `0` を確認する。
   - 1件でも失敗した場合は PR を作らず修正してから再実行する。
3. **`gh pr create` による PR 作成:**
   - PR 作成には `gh pr create` を使用し、本文に「変更概要」「テスト・`npm run ci` の実行結果」「確認してほしいポイント」を明記する。
4. **承認ゲート（自動マージ禁止）:**
   - PR 作成後は自動でマージせず、PR の URL と要約をユーザーへ報告して待機する。
   - ユーザーから明示的なマージ承認を得てから `gh pr merge --squash --delete-branch` を実行する。
5. **マージ後のローカル最新化:**
   - マージ完了後は必ず `git checkout main && git pull --ff-only` を実行し、ローカルの `main` を最新状態に保つ。

---

## 3. Public リポジトリでのセキュリティ方針

- 本リポジトリは GitHub Pages 公開用の **Public リポジトリ** であるため、セキュリティ上の理由から **Self-Hosted Runner は使用しない**。
- 手元での高速検証は Mac ターミナルで `npm run ci` を直接実行し、クラウド上の PR CI（`ci.yml`）および本番デプロイ（`deploy-pages.yml`）はすべて GitHub ホストランナー（`ubuntu-latest`）で実行する。
