# イカギア最安ナビ (`ika-gear-navi`)

Nintendo Switch用ゲーム『スプラトゥーン3』の初心者向け非公式Webツールです。  
**「かけら最小コストの分散配置＋複数ブキ兼用ギア設計図の自動生成」** と **「ゲソタウン買い時判定」** を、スマホ片手操作のモバイルファーストPWAとして提供します。

---

## 主な特徴

- **かけら最小コストの分散配置:** 同一ギアに同じサブパワーを固める（60個）のではなく、3部位へ均等分散（10個×3＝30個）する厳密最適解を自動算出します。
- **最大3ブキの兼用ギア自動探索:** メインが一致する部位の共有パーツを厳密探索し、作成する物理ギア数とかけら消費を大幅に圧縮します（例：2ブキで6個→4個、3ブキで9個→6個）。
- **手持ちかけら・Ver.12配布対応:** 「Ver.12配布かけら（全14種×各100個）」のワンタップ反映に対応し、不足かけら総数を最優先で最小化します。
- **ゲソタウン買い時判定（SS / S / A ランク）:** 自分の設計図と現在販売中のゲソタウン商品を自動照合し、メイン＆おすすめブランド一致（SS）やメイン一致・かけら45個節約（S）を一目で確認できます。
- **URLシェア＆テキストコピー:** 作成した構成を `?plan=...` のURLやSNS向けサマリーテキストで簡単に共有できます（個人の手持ちかけら・作成済みチェックは含みません）。
- **PWA対応（オフライン起動＋最新ゲソタウン優先）:** スマホの「ホーム画面に追加」に対応。`data/gesotown.json` は Network-First で常に最新を優先取得します。
- **クリーン設計（公式著作物ゼロ・個人情報非収集）:** ゲーム画面・公式画像・任天堂CDN URLは一切使用せず、すべて独自制作のオリジナルSVGアイコン＋テキストで表現。ユーザーデータはすべてブラウザの `LocalStorage` 完結です。

---

## ローカル開発手順

要件：Node.js 20 以上（推奨 22 LTS）

```bash
# 1. 依存パッケージのインストール
npm install

# 2. 最新のゲソタウン情報を取得・浄化して public/data/gesotown.json へ保存
npm run fetch:gesotown

# 3. 開発サーバー起動
npm run dev

# 4. テスト実行（マスターデータ・最適化ソルバー・浄化パイプライン・買い時判定・UI統合）
npm test

# 5. 型チェック＋本番ビルド
npm run build

# 6. ローカル一括CI検証（型チェック・テスト・ビルド・クリーン構成監査）
npm run ci
```

---

## GitHub Pages への公開手順

1. 本リポジトリを GitHub へプッシュします（デフォルトブランチ：`main`）。
2. GitHub リポジトリの **Settings → Pages** を開き、Build and deployment の **Source** を **`GitHub Actions`** に変更します。
3. （任意）**Settings → Secrets and variables → Actions → Variables** に以下を設定できます：
   - `SPLATOON3_INK_USER_AGENT`: 連絡先を含むカスタム User-Agent（未設定時は `ika-gear-navi/1.0 (+https://github.com/<owner>/<repo>)` が自動設定されます）
   - `VITE_BASE_PATH`: カスタムドメインでルート配信する場合のみ `/` を設定（未設定時は `/<repo>/` が自動設定されます）
4. `main` ブランチへプッシュ（または Actions タブから **Deploy to GitHub Pages** を手動実行）すると自動でビルド＆公開されます。以降は **2時間ごと（毎奇数/偶数時の07分）** に最新のゲソタウンJSONを取得して自動更新されます。

---

## 今後の拡張予定（Phase 2）

- **「今この2時間の3行ブリーフィング」**（`src/features/briefing/` に予約領域を確保済み）：`scripts/lib/splatoon3InkClient.mjs` を流用して `schedules.json` を浄化配信し、現在のルール・ステージに対する初心者向け3行アドバイスを表示予定。

---

## ローカル一括CI・運用ルール

PR 作成前や変更後の確認は、以下の単一コマンドで型チェック・テスト・ビルド・クリーン構成監査を一括実行できます。

```bash
npm run ci
```

ブランチ運用・PR 作成・承認ゲートの詳細は [docs/GIT_WORKFLOW.md](./docs/GIT_WORKFLOW.md) を参照してください。

---

## 規約・設計ドキュメント

- [docs/RULES.md](./docs/RULES.md) — プロジェクト全体の絶対厳守規約とロードマップ
- [docs/DEV_GUIDELINES.md](./docs/DEV_GUIDELINES.md) — 開発・テスト・モバイルUI基準
- [docs/GIT_WORKFLOW.md](./docs/GIT_WORKFLOW.md) — Git / PR 運用ルールと CI 方針

---

## 免責事項・クレジット

- 本ツールは個人による非公式ファンツールであり、任天堂株式会社とは一切関係ありません。
- 画面内の図解・オリジナルSVGアイコン・テキスト・プログラムはすべて独自制作です。
- ゲソタウン情報: [Data provided by Splatoon3.ink](https://splatoon3.ink/)
