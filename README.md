# aws-vector-demo

Next.js 15 で動く `Amazon S3 Vectors + Amazon Bedrock` のデモです。

できること:

- 既存の vector bucket 内の index 一覧表示
- Titan Text Embeddings V2 と合わせた index 作成
- テキスト 1 件を embedding 化して S3 Vectors に投入
- S3 上の文章ファイルを Lambda で chunk 化して S3 Vectors に投入
- テキスト検索と category フィルタ
- S3 Vectors の検索結果を根拠にした Bedrock チャット

## 前提

- 既存の S3 vector bucket があること
- Bedrock で `amazon.titan-embed-text-v2:0` を呼べること
- Bedrock で会話モデルを呼べること
- 次のいずれかで AWS 認証情報が読めること
  - `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY`
  - `~/.aws/credentials`
  - `~/.aws/config` の `credential_process`

必要な代表権限:

- `s3vectors:ListIndexes`
- `s3vectors:GetIndex`
- `s3vectors:CreateIndex`
- `s3vectors:PutVectors`
- `s3vectors:QueryVectors`
- `s3vectors:GetVectors`
- `bedrock:InvokeModel`

## 起動

```bash
cd /Users/hiyori/aws-vector-demo
npm run dev
```

`.env.local` を作るなら、最低でも次を入れておくと楽です。

```bash
AWS_REGION=ap-northeast-1
AWS_VECTOR_BUCKET_NAME=your-existing-vector-bucket
```

Google Drive OAuth も試すなら、さらに次を入れてください。

```bash
GOOGLE_DRIVE_CLIENT_ID=your-google-oauth-client-id
GOOGLE_DRIVE_CLIENT_SECRET=your-google-oauth-client-secret
```

必要なら `GOOGLE_DRIVE_FOLDER_ID` を指定すると、その folder 配下だけを recent files 一覧に出します。
`GOOGLE_DRIVE_REDIRECT_URI` は production 用の固定 callback URL を使いたい場合だけ設定してください。local 開発では、アプリは現在の origin から `.../api/google-drive/callback` を自動で使います。

会話モデルを変えたい場合は、例えば次も指定できます。

```bash
AWS_BEDROCK_EMBED_REGION=ap-northeast-1
AWS_BEDROCK_CHAT_MODEL_ID=us.anthropic.claude-haiku-4-5-20251001-v1:0
AWS_BEDROCK_CHAT_REGION=us-east-1
```

Claude Haiku 4.5 も Bedrock の inference profile 経由で扱えます。このデモでは embedding と chat で Bedrock region を分けられるようにしているので、S3 Vectors は `ap-northeast-1` のまま、chat だけ `us-east-1` から `us.anthropic...` を呼べます。

## 注意

- このデモのテキスト投入と検索は `Titan Text Embeddings V2` 前提です
- そのため、UI 上で扱う index は `256 / 512 / 1024` 次元を推奨します
- それ以外の次元の index は一覧表示できますが、このデモからは投入・検索しません
- チャットは、S3 Vectors の上位検索結果だけを根拠にして Bedrock が回答します

## S3 Ingest Lambda

`lambda/s3-ingest` に、S3 の `ObjectCreated` / `ObjectRemoved` を受けて文書を取り込む Lambda を追加しています。

- 入力元: 通常の S3 bucket
- 対応ファイル: `.txt`, `.md`, `.markdown`, `.html`, `.htm`, `.csv`, `.json`
- 処理: テキスト抽出 -> chunk 分割 -> Bedrock embedding -> S3 Vectors `PutVectors`
- 更新時: manifest を使って古い chunk の vector key を追跡し、不要になった vector を `DeleteVectors`
- 削除時: manifest に記録した vector をまとめて削除

chunk 分割は「段落優先 + 長文のみ再分割 + overlap」の簡易実装です。デフォルトは `600` 文字前後、overlap `100` 文字です。

デプロイは Terraform 側の `enable_s3_ingest_lambda = true` で有効になります。既存 bucket の通知設定を Terraform で持たせたくない場合は、`manage_source_documents_notifications = false` のままにして、通知だけ別管理にできます。

## Google Drive OAuth

トップ画面から `Google Drive を接続` を押すと、Google OAuth 画面へリダイレクトします。承認後は callback で code を token に交換し、ローカル開発では `.local/google-drive-oauth.json` に refresh token を保存します。

この実装は「あなたの Google アカウント権限で Drive を読む」ための最小構成です。PoC 向けで、production では Secrets Manager や DB に保存先を置き換える前提です。
