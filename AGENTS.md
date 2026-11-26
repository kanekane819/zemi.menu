<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
# zemi.menu 開発ルール

## 作業前
- 既存プロジェクトを維持し、作り直さない。最新仕様は SPECIFICATION.md、進捗は PROGRESS.md を参照する。
- 今回の指示に必要な範囲だけ調査する。同じ調査を繰り返さず、既存の結果を活用する。
- 指示と仕様が矛盾する場合、未確定事項や大きな設計変更が必要な場合は実装前に確認する。

## 実装
- 指示された機能のみを小さな単位で実装する。既存の商品データ、デザイン、構成を可能な限り維持する。
- 未確定価格・画像・ホイップ対象・認証方式等を勝手に決めない。仕様外の機能や依存パッケージを無断で追加しない。
- 価格・注文・権限の最終検証はサーバー側で行う。秘密情報をコード、ログ、公開環境変数に含めない。
- 既存の未コミット変更を消さない。破壊的操作、DB変更、公開、push は明示的な許可を得る。
- スマホ操作性、エラー処理、通信障害、重複注文、複数端末の整合性を考慮する。

## 確認・報告
- 変更範囲に応じて既存の lint、型チェック、テスト、ビルドを実行する。存在しないコマンドは捏造しない。
- 実行できなかった確認は理由を報告する。未確認の動作を成功と断定しない。
- 日本語で簡潔に、初心者にも分かるように報告する。
- 報告項目：実施内容、変更ファイルと理由、確認結果、手動確認手順、残課題。
- 実装結果に応じて PROGRESS.md を更新する。仕様変更はユーザー承認後に SPECIFICATION.md に反映する。
- 調査のみの指示ではコード・設定・資料を変更しない。
