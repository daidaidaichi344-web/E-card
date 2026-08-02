# 皇帝ゲーム オンライン対戦（PWA）

「皇帝」「市民」「奴隷」の三すくみカードで対戦するオンライン対戦ゲームです。
Supabaseでリアルタイム同期し、スマホの「ホーム画面に追加」でアプリのように使えます（PWA）。

クレジットカード登録なしで無料で使えます。

---

## パソコンがある場合の手順

1. Node.js（18以上）をインストール: https://nodejs.org/
2. https://supabase.com/ でプロジェクトを作成（Region: Tokyo）
3. 左メニュー「SQL Editor」で `supabase-setup.sql` の中身を実行
4. 左メニュー「Project Settings」→「Data API」で Project URL と anon public キーを確認
5. `src/supabase.js` を開き、その値に書き換える
6. ターミナルでこのフォルダに移動し、以下を実行
