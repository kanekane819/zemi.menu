# Supabase / Netlify 導入手順（注文MVP）

> 現在の注文受付は無効です。実DB・認証・再送・複数端末・Netlifyの確認が終わるまで `ORDERING_ENABLED=false` を維持してください。

## 1. Supabase Dashboard

1. 無料枠・販売用途・停止/復旧条件を確認し、大学祭の本番Projectを作成する。別Projectを検証用にする。
2. **SQL Editor**で `supabase/migrations/20261128000100_ordering_mvp.sql` 全体を実行する。`store_settings.accepting_orders` は初期値 `false`。
3. **Project Settings → API Keys**でProject URL、Publishable key、Secret keyを取得する。Secret keyはサーバー用で、ブラウザ・Git・チャットへ貼らない。
4. **Authentication → Users**でスタッフ用Authユーザーを1人作成し、スタッフ専用パスワードを設定する。一般ユーザーのサインアップを無効にし、Authメールはスタッフ画面に表示しない。
5. 作成したAuthユーザーのUUIDを確認し、SQL Editorで次を実行する。

```sql
insert into public.staff_members (user_id, is_active)
values ('AUTH_USER_UUID', true)
on conflict (user_id) do update set is_active = true;
```

6. Dashboardの**Database → Tables**で全5テーブルのRLSが有効で、`anon` / `authenticated` にテーブル権限がないことを確認する。SQL関数の実行権は `service_role` のみ。

## 2. 環境変数

`.env.example` と `.env.local` を参照し、ローカルとNetlifyの**サーバー実行環境**へ実値を設定する。.env.localはGitで無視される。

- `SUPABASE_URL`: Project URL
- `SUPABASE_PUBLISHABLE_KEY`: Auth APIログインに使う公開可能キー
- `SUPABASE_SECRET_KEY`: Secret key。サーバー専用、`NEXT_PUBLIC_` は付けない
- `STAFF_LOGIN_ID`: スタッフが画面に入力するログインID
- `STAFF_AUTH_EMAIL`: Dashboardで作成したAuthユーザーの内部メールアドレス
- `ORDERING_ENABLED`: 検証中は `false`。環境検証完了後も手動で `true` にするまで注文APIは拒否する

認証は公式 `@supabase/supabase-js` クライアントをサーバー側で使い、DB APIはサーバーからSupabase Data APIへ接続する。スタッフ認証以外のSupabase接続情報をブラウザへ送らない。

NetlifyはGitHubリポジトリを接続し、Next.jsを自動検出させる。Build commandは `npm run build`。Publish directoryはNext.jsアダプターの自動設定を使い、静的書き出しへ変更しない。環境変数設定後は検証用deploy contextへ先に反映する。

## 3. 本番受付を有効にする前の確認

- SQLをテストProjectで実行し、スタッフを1人登録する。
- 注文受付停止中・リース期限切れ・注文11点・改ざん価格・無効商品・HOT非対応ドリンクが拒否されることを確認する。
- 10点境界、価格と割引、同一冪等キーの連続/同時送信が同一受付番号になることを確認する。同一端末の未払い3件上限と注文間30秒制限（同じ冪等キーの再送は例外）も確認する。
- 非スタッフの全スタッフAPI拒否、`anon` / `authenticated` の全テーブル読み書き拒否、確認トークンなし/誤り/期限切れを確認する。
- 2スタッフ端末の制御権競合、30秒ハートビート、120秒通信断で受付拒否、明示取得後も手動開始が必要なことを確認する。
- Netlify上でログインCookie（HttpOnly / Secure / SameSite）、再読み込み、注文状況確認、支払い/調理/キャンセル状態を実機確認する。
- 障害時はNetlify環境変数 `ORDERING_ENABLED=false` とスタッフ受付停止を行い、店頭受付へ切り替える。

上記の検証記録と本番環境の確認後、Netlifyの本番環境だけ `ORDERING_ENABLED=true` に設定し、スタッフ画面で受付制御を取得してから受付開始する。

## 現時点で未実装・未検証

このMVPは商品・価格の再検算、10点上限、冪等キー、受付番号、受付制御リース、スタッフ認証、RLS閉鎖、注文状況、支払い/調理状態を実装する。Supabase本番Projectが未提供のため、SQL実行・Auth・RLS実効性・同時実行・Netlify Functions/Cookie挙動は未検証。本番注文は環境変数の既定値により無効。

未対応：売切管理、Realtime自動更新/Private Broadcast、スタッフ新着通知、CSV、営業日切替時の確認と売切リセット、部分返金、90日後の削除運用、DBバックアップ復元試験、端末履歴・注文確認の7日間複数注文管理。販売開始前に必要となる運用要件は手動確認と店頭対応を準備する。
